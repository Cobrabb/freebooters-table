import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  assertExpectedRevision,
  nextRevision,
  REVISION_CONFLICT,
} from "../db/revision.js";
import {
  getCharacter,
  updateCharacter,
  type CharacterRow,
  type CharacterWriteResult,
} from "../characters/store.js";
import {
  emptyShopDocument,
  mergeShopDocument,
  normalizeShopItems,
  shopItemToGear,
  SHOP_NAME_MAX,
  type ShopDocument,
  type ShopItem,
} from "./document.js";
import { DEFAULT_SHOPS } from "./seed.js";
import { tracked, trackedCreate, type Args } from "../history/log.js";

export type ShopRow = {
  id: string;
  name: string;
  active: boolean;
  document: ShopDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type ShopSummary = {
  id: string;
  name: string;
  active: boolean;
  listedCount: number;
  itemCount: number;
  revision: number;
  updatedAt: string;
};

export type ShopWriteOpts = {
  expectedRevision?: number;
  requireRevision?: boolean;
};

export type ShopWriteResult =
  | { ok: true; shop: ShopRow }
  | { ok: false; error: string; revision?: number; shop?: ShopRow };

export type BuyResult =
  | { ok: true; character: CharacterRow; item: ShopItem; shop: ShopRow }
  | {
      ok: false;
      error: string;
      revision?: number;
      character?: CharacterRow;
      shop?: ShopRow;
    };

type ShopDbRow = {
  id: string;
  name: string;
  active?: number | null;
  document_json: string;
  revision?: number | null;
  created_at: string;
  updated_at: string;
};

function parseRow(row: ShopDbRow): ShopRow {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.document_json) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const document = mergeShopDocument(emptyShopDocument(), parsed);
  return {
    id: row.id,
    name: (row.name || "Shop").trim() || "Shop",
    active: Number(row.active) === 1,
    document,
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toShopSummary(shop: ShopRow): ShopSummary {
  const listedCount = shop.document.items.filter((i) => i.silver != null).length;
  return {
    id: shop.id,
    name: shop.name,
    active: shop.active,
    listedCount,
    itemCount: shop.document.items.length,
    revision: shop.revision,
    updatedAt: shop.updatedAt,
  };
}

function conflictResult(existing: ShopRow): ShopWriteResult {
  return {
    ok: false,
    error: REVISION_CONFLICT,
    revision: existing.revision,
    shop: existing,
  };
}

const SHOP_SELECT = `SELECT id, name, active, document_json, revision, created_at, updated_at
       FROM shops`;

export function listShops(db: AppDatabase): ShopRow[] {
  const rows = db
    .prepare(`${SHOP_SELECT} ORDER BY name COLLATE NOCASE ASC, created_at ASC`)
    .all() as ShopDbRow[];
  return rows.map(parseRow);
}

export function listVisibleShops(
  db: AppDatabase,
  asJudge: boolean,
): ShopSummary[] {
  return listShops(db)
    .filter((s) => asJudge || s.active)
    .map(toShopSummary);
}

export function getShop(db: AppDatabase, id: string): ShopRow | null {
  const row = db
    .prepare(`${SHOP_SELECT} WHERE id = ?`)
    .get(id) as ShopDbRow | undefined;
  return row ? parseRow(row) : null;
}

export function countShops(db: AppDatabase): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM shops`).get() as
    | { n: number }
    | undefined;
  return Math.floor(Number(row?.n) || 0);
}

function insertShopRow(
  db: AppDatabase,
  id: string,
  name: string,
  active: boolean,
  document: ShopDocument,
  now: string,
): void {
  db.prepare(
    `INSERT INTO shops (id, name, active, document_json, revision, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
  ).run(
    id,
    name.slice(0, SHOP_NAME_MAX),
    active ? 1 : 0,
    JSON.stringify(document),
    now,
    now,
  );
}

function createShopUntracked(
  db: AppDatabase,
  name?: string,
  items?: unknown,
  active = false,
): ShopRow {
  const id = randomUUID();
  const now = new Date().toISOString();
  const title = (name?.trim() || "Shop").slice(0, SHOP_NAME_MAX);
  const document: ShopDocument = {
    items: items !== undefined ? normalizeShopItems(items) : [],
  };
  insertShopRow(db, id, title, active, document, now);
  return getShop(db, id)!;
}

/** Seed FotF marketplace shops when the table is empty. Returns inserted count. */
export function seedDefaultShops(db: AppDatabase): number {
  if (countShops(db) > 0) return 0;
  const now = new Date().toISOString();
  const insert = db.transaction(() => {
    let n = 0;
    for (const seed of DEFAULT_SHOPS) {
      const items: ShopItem[] = seed.items.map((row, index) => ({
        id: `${seed.id}-item-${String(index + 1).padStart(2, "0")}`,
        description: row.description,
        equipment: row.equipment,
        weight: row.weight,
        tags: row.tags,
        uses: row.uses,
        silver: row.silver,
      }));
      insertShopRow(
        db,
        seed.id,
        seed.name,
        seed.active,
        { items },
        now,
      );
      n += 1;
    }
    return n;
  });
  return insert();
}

function updateShopUntracked(
  db: AppDatabase,
  id: string,
  patch: Record<string, unknown>,
  opts: ShopWriteOpts = {},
): ShopWriteResult {
  const existing = getShop(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision !== false },
  );
  if (!check.ok) return conflictResult(existing);

  let name = existing.name;
  if (typeof patch.name === "string") {
    const next = patch.name.trim().slice(0, SHOP_NAME_MAX);
    if (!next) return { ok: false, error: "bad_name" };
    name = next;
  }

  let active = existing.active;
  if (typeof patch.active === "boolean") active = patch.active;

  const document = mergeShopDocument(
    existing.document,
    "document" in patch && patch.document && typeof patch.document === "object"
      ? (patch.document as Record<string, unknown>)
      : "items" in patch
        ? { items: patch.items }
        : {},
  );

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE shops
       SET name = ?, active = ?, document_json = ?, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(
      name,
      active ? 1 : 0,
      JSON.stringify(document),
      now,
      revision,
      id,
      existing.revision,
    ).changes;

  if (changes === 0) {
    const latest = getShop(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
  }
  return { ok: true, shop: getShop(db, id)! };
}

export function setShopActive(
  db: AppDatabase,
  id: string,
  active: boolean,
  opts: ShopWriteOpts = {},
): ShopWriteResult {
  return updateShop(
    db,
    id,
    { active },
    { ...opts, requireRevision: opts.requireRevision === true },
  );
}

function deleteShopUntracked(
  db: AppDatabase,
  id: string,
): { ok: true; id: string } | { ok: false; error: string } {
  const existing = getShop(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  db.prepare(`DELETE FROM shops WHERE id = ?`).run(id);
  return { ok: true, id };
}

/**
 * Buy a listed item: deduct silver_on_hand, append gear on the character.
 * Requires shop.active and a listed (non-null) silver price.
 */
export function buyShopItem(
  db: AppDatabase,
  shopId: string,
  itemId: string,
  characterId: string,
  buyerId: string,
  opts: {
    asJudge?: boolean;
    expectedRevision?: number;
  } = {},
): BuyResult {
  const shop = getShop(db, shopId);
  if (!shop) return { ok: false, error: "shop_not_found" };
  if (!shop.active) return { ok: false, error: "shop_inactive", shop };

  const item = shop.document.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "item_not_found", shop };
  if (item.silver == null) {
    return { ok: false, error: "not_listed", shop };
  }

  const character = getCharacter(db, characterId);
  if (!character) return { ok: false, error: "character_not_found" };
  if (character.archived || character.dead) {
    return { ok: false, error: "character_unavailable", character };
  }
  if (!opts.asJudge && character.ownerId !== buyerId) {
    return { ok: false, error: "forbidden", character };
  }

  const price = item.silver;
  const onHand = Math.max(
    0,
    Math.floor(Number(character.document.silver_on_hand) || 0),
  );
  if (onHand < price) {
    return { ok: false, error: "insufficient_silver", character, shop };
  }

  const gear = [
    ...(character.document.gear || []).map((g) => ({ ...g })),
    shopItemToGear(item),
  ];

  const write: CharacterWriteResult = updateCharacter(
    db,
    characterId,
    buyerId,
    {
      silver_on_hand: onHand - price,
      gear,
    },
    {
      asJudge: opts.asJudge,
      serverCreatedGear: true,
      expectedRevision: opts.expectedRevision,
      requireRevision: true,
    },
  );

  if (!write.ok) {
    return {
      ok: false,
      error: write.error,
      revision: write.revision,
      character: write.character,
      shop,
    };
  }

  return { ok: true, character: write.character, item, shop };
}

export function createShop(...args: Args<typeof createShopUntracked>): ShopRow {
  return trackedCreate(args[0], "shop", () => createShopUntracked(...args));
}

export function updateShop(...args: Args<typeof updateShopUntracked>): ShopWriteResult {
  return tracked(args[0], "shop", args[1], "update", () => updateShopUntracked(...args));
}

/** Permanently remove a shop (judge power). History keeps the full catalog. */
export function deleteShop(
  ...args: Args<typeof deleteShopUntracked>
): ReturnType<typeof deleteShopUntracked> {
  return tracked(args[0], "shop", args[1], "delete", () => deleteShopUntracked(...args));
}
