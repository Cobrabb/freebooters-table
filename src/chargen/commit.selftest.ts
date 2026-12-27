import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { hashPin } from "../auth/pin.js";
import { openDatabase } from "../db/client.js";
import { createCharacter, getCharacter, listCharacters, markCharacterDead, updateCharacter } from "../characters/store.js";
import { createChargenSession, getChargenSession } from "./store.js";
import { buildCharacterDocument, emptyChargenState, type ChargenState } from "./engine.js";

function ready(sourceId: string): ChargenState {
  return {
    ...emptyChargenState(), current: "done", name: "Rowan", class: "Fighter",
    abilities: { strength: 12, constitution: 11, dexterity: 10, intelligence: 9, wisdom: 8, charisma: 7, luck: 6 },
    inheritance: { characterId: sourceId, name: "Old Boots", stash: 3, xp: 1, silverCircles: 2 },
  };
}

test("building an heir adds the chosen split exactly once", () => {
  const state = ready("old");
  for (let i = 0; i < 2; i++) {
    const doc = buildCharacterDocument(state);
    assert.equal(doc.xp, 1);
    assert.equal(doc.silver_on_hand, 20);
  }
});

for (const scenario of ["success", "failed session write", "competing claim"]) {
  test("commit: " + scenario, async t => {
    const dataDir = mkdtempSync(join(tmpdir(), "ft-commit-"));
    const config = { ...env, dataDir, databasePath: join(dataDir, "test.db"),
      sitePinHash: hashPin("123456"), judgePinHash: hashPin("987654"), secureCookies: false };
    const db = openDatabase(config);
    const events: unknown[] = [];
    const server = createApp(config, db, { broadcastCharacter: e => events.push(e) }).listen(0, "127.0.0.1");
    t.after(() => {
      server.close();
      db.close();
      rmSync(dataDir, { recursive: true, force: true });
    });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = "http://127.0.0.1:" + address.port;
    const login = await fetch(url + "/auth/pin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "123456" }),
    });
    assert.equal(login.status, 200);
    const { playerId } = await login.json() as { playerId: string };
    const cookie = login.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
    const old = createCharacter(db, playerId, "Old Boots", "Ada");
    assert.ok(updateCharacter(db, old.id, playerId, { silver_in_stash: 3 }, {
      expectedRevision: old.revision,
    }).ok);
    assert.ok(markCharacterDead(db, old.id, playerId).ok);
    const session = () => createChargenSession(db, playerId, ready(old.id)).id;
    const commit = (id: string) => fetch(url + "/api/chargen/" + id + "/commit", {
      method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: "{}",
    });
    const id = session();
    const other = session();
    const history = () => db.prepare("SELECT count(*) FROM edit_log").pluck().get();

    if (scenario === "failed session write") {
      const before = history();
      db.exec(`CREATE TEMP TRIGGER fail_save BEFORE UPDATE ON chargen_sessions
               BEGIN SELECT RAISE(ABORT, 'forced failure'); END`);
      const failed = await commit(id);
      assert.equal(failed.status, 500);
      assert.deepEqual(await failed.json(), { ok: false, error: "commit_failed" });
      assert.equal(listCharacters(db).length, 1);
      assert.equal(history(), before);
      assert.equal(getCharacter(db, old.id)?.inheritanceClaimed, false);
      assert.equal(getChargenSession(db, id)?.characterId, null);
      assert.equal(events.length, 0);
      db.exec("DROP TRIGGER fail_save");
    }

    const result = await commit(id);
    assert.equal(result.status, 201);
    const heir = getChargenSession(db, id)?.characterId;
    assert.ok(heir);
    assert.equal(getCharacter(db, heir)?.document.silver_on_hand, 20);
    assert.equal(getCharacter(db, old.id)?.inheritanceClaimed, true);
    assert.equal((await commit(id)).status, 409);
    if (scenario === "competing claim") {
      const conflict = await commit(other);
      assert.equal(conflict.status, 409);
      assert.deepEqual(await conflict.json(), { ok: false, error: "inheritance_unavailable" });
      assert.equal(getChargenSession(db, other)?.characterId, null);
    }
    assert.equal(listCharacters(db).length, 2);
    assert.equal(events.length, 1);
  });
}
