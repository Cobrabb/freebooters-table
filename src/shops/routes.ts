import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import { parseExpectedRevision, REVISION_CONFLICT } from "../db/revision.js";
import {
  buyShopItem,
  createShop,
  deleteShop,
  getShop,
  listVisibleShops,
  toShopSummary,
  updateShop,
  type BuyResult,
  type ShopRow,
  type ShopWriteResult,
} from "./store.js";

export type ShopEventSink = {
  broadcastShop?: (payload: unknown) => void;
  broadcastCharacter?: (payload: unknown) => void;
};

function writeStatus(result: ShopWriteResult | BuyResult): number {
  if (result.ok) return 200;
  if (
    result.error === "not_found" ||
    result.error === "shop_not_found" ||
    result.error === "item_not_found" ||
    result.error === "character_not_found"
  ) {
    return 404;
  }
  if (result.error === "forbidden" || result.error === "judge_required") {
    return 403;
  }
  if (result.error === REVISION_CONFLICT) return 409;
  return 400;
}

function readExpectedRevision(body: Record<string, unknown>): number | undefined {
  return (
    parseExpectedRevision(body.expectedRevision) ??
    parseExpectedRevision(body.revision)
  );
}

function shopPayload(shop: ShopRow, asJudge: boolean) {
  if (asJudge || shop.active) {
    return {
      ...shop,
      listedCount: shop.document.items.filter((i) => i.silver != null).length,
      itemCount: shop.document.items.length,
    };
  }
  return toShopSummary(shop);
}

function characterPayload(character: {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  document: { class: string; level: number; silver_in_stash?: number };
  archived: boolean;
  dead?: boolean;
  inheritanceClaimed?: boolean;
  revision?: number;
  updatedAt: string;
}) {
  const dead = !!character.dead;
  return {
    id: character.id,
    ownerId: character.ownerId,
    ownerName: character.ownerName,
    name: character.name,
    class: character.document.class,
    level: character.document.level,
    archived: !!character.archived || dead,
    dead,
    inheritanceClaimed: !!character.inheritanceClaimed,
    stash: Math.max(
      0,
      Math.min(
        100,
        Math.floor(Number(character.document.silver_in_stash) || 0),
      ),
    ),
    revision: character.revision ?? 1,
    updatedAt: character.updatedAt,
    document: character.document,
  };
}

export function createShopsRouter(
  env: AppEnv,
  db: AppDatabase,
  events: ShopEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const asJudge = isJudgeSession(req.session);
    const shops = listVisibleShops(db, asJudge);
    res.json({ ok: true, isJudge: asJudge, shops });
  });

  router.post("/", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const body = (req.body ?? {}) as {
      name?: unknown;
      items?: unknown;
      active?: unknown;
    };
    const name = typeof body.name === "string" ? body.name : undefined;
    const active = typeof body.active === "boolean" ? body.active : false;
    const shop = createShop(db, name, body.items, active);
    events.broadcastShop?.({
      type: "shop.created",
      shop: toShopSummary(shop),
    });
    res.status(201).json({ ok: true, shop: shopPayload(shop, true) });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const asJudge = isJudgeSession(req.session);
    const shop = getShop(db, String(req.params.id));
    if (!shop) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (!asJudge && !shop.active) {
      res.status(403).json({ ok: false, error: "shop_inactive" });
      return;
    }
    res.json({ ok: true, shop: shopPayload(shop, asJudge) });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedRevision = readExpectedRevision(body);
    const result = updateShop(db, id, body, {
      expectedRevision,
      requireRevision: true,
    });
    if (!result.ok) {
      res.status(writeStatus(result)).json(
        result.error === REVISION_CONFLICT
          ? {
              ok: false,
              error: result.error,
              revision: result.revision,
              shop: result.shop ? shopPayload(result.shop, true) : undefined,
            }
          : { ok: false, error: result.error },
      );
      return;
    }
    events.broadcastShop?.({
      type: "shop.updated",
      shop: {
        ...toShopSummary(result.shop),
        document: result.shop.active ? result.shop.document : undefined,
      },
    });
    res.json({ ok: true, shop: shopPayload(result.shop, true) });
  });

  router.delete("/:id", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const result = deleteShop(db, id);
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastShop?.({ type: "shop.deleted", shopId: id });
    res.json({ ok: true, id });
  });

  /**
   * Buy a listed item for an owned (or judge-edited) living character.
   * Body: { characterId, itemId, expectedRevision }
   */
  router.post("/:id/buy", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const shopId = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const characterId =
      typeof body.characterId === "string" ? body.characterId.trim() : "";
    const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
    if (!characterId || !itemId) {
      res.status(400).json({ ok: false, error: "bad_request" });
      return;
    }
    const expectedRevision = readExpectedRevision(body);
    const result = buyShopItem(db, shopId, itemId, characterId, playerId, {
      asJudge,
      expectedRevision,
    });
    if (!result.ok) {
      const payload: Record<string, unknown> = {
        ok: false,
        error: result.error,
      };
      if (result.revision != null) payload.revision = result.revision;
      if (result.character) {
        payload.character = {
          ...characterPayload(result.character),
          ownedByMe: result.character.ownerId === playerId,
          canEdit: result.character.ownerId === playerId || asJudge,
        };
      }
      if (result.shop) payload.shop = shopPayload(result.shop, asJudge);
      res.status(writeStatus(result)).json(payload);
      return;
    }

    const character = {
      ...characterPayload(result.character),
      ownedByMe: result.character.ownerId === playerId,
      canEdit: result.character.ownerId === playerId || asJudge,
    };
    events.broadcastCharacter?.({
      type: "character.updated",
      character,
    });
    res.json({
      ok: true,
      item: result.item,
      character,
      shop: shopPayload(result.shop, asJudge),
    });
  });

  return router;
}
