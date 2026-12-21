/**
 * Treasure markdown download. Remembers the last save folder in the browser.
 */

const PICKER_ID = "freebooters-treasure-md";
const DB_NAME = "freebooters-treasure-md";
const STORE_NAME = "file-handles";
const DIR_KEY = "treasure-md-dir";

/** @type {FileSystemDirectoryHandle | null} */
let cachedDirectory = null;

export function treasureLineText(line) {
  const spells = Array.isArray(line?.spells) ? line.spells.filter(Boolean) : [];
  const spellText = spells.length ? ` (${spells.join("; ")})` : "";
  const amount = Number(line?.value);
  const value = Number.isFinite(amount) ? amount : 0;
  return `${line?.item ?? ""}${spellText} — ${value} sp`;
}

export function formatTreasureMarkdown(batches) {
  const parts = ["# Treasure", ""];
  const list = Array.isArray(batches) ? batches : [];
  for (const batch of list) {
    const damage = String(batch?.damage ?? "").trim();
    const amount = Number(batch?.amount);
    const column = batch?.column === "owned" ? "owned" : "inherent";
    const bits = [];
    if (damage) bits.push(damage);
    if (Number.isFinite(amount)) bits.push(`amount ${amount}`);
    bits.push(column);
    if (batch?.wealthy) bits.push("wealthy");
    parts.push(bits.join(", "));
    parts.push("");
    const lines = Array.isArray(batch?.lines) ? batch.lines : [];
    if (!lines.length) {
      parts.push("- (none)");
    } else {
      for (const line of lines) {
        parts.push(`- ${treasureLineText(line)}`);
      }
    }
    parts.push("");
  }
  return `${parts.join("\n").trimEnd()}\n`;
}

function markdownStamp(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");
}

export function treasureMarkdownFilename(now = new Date()) {
  return `treasure-${markdownStamp(now)}.md`;
}

export function dungeonMarkdownFilename(now = new Date()) {
  return `dungeon-${markdownStamp(now)}.md`;
}

export function creatureMarkdownFilename(now = new Date()) {
  return `monster-${markdownStamp(now)}.md`;
}

export function formatCreatureMarkdown(result) {
  const creature = result?.creature || result || {};
  const name = String(creature.name || "").trim() || "Monster";
  const notation = String(creature.notation || "").trim();
  const parts = [`# ${name}`, ""];
  if (notation) parts.push(notation, "");
  const facts = [];
  pushFact(facts, "Type", creature.kind || creature.category);
  pushFact(facts, "HP", creature.hp);
  pushFact(facts, "Armor", creature.armor);
  pushFact(facts, "Damage", creature.damage);
  pushFact(facts, "Appearing", creature.appearing);
  pushFact(facts, "Booty", creature.booty);
  pushFact(facts, "Wants", creature.wants);
  if (facts.length) parts.push("## Facts", "", ...facts, "");
  const moves = Array.isArray(creature.moves) ? creature.moves.filter(Boolean) : [];
  if (moves.length) {
    parts.push("## Moves", "");
    for (const move of moves) parts.push(`- ${move}`);
    parts.push("");
  }
  return `${parts.join("\n").trimEnd()}\n`;
}

function uniqueAreasText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${value ?? ""} unique areas`;
  return n === 1 ? "1 unique area" : `${n} unique areas`;
}

function pushFact(lines, label, value) {
  if (value == null || value === "") return;
  lines.push(`- ${label}: ${value}`);
}

export function formatDungeonMarkdown(result) {
  const dungeon = result?.dungeon || result || {};
  const name = String(dungeon.name || "").trim() || "Dungeon";
  const origin = String(dungeon.originLabel || result?.origin || "").trim();
  const unique = dungeon.uniqueAreas ?? result?.uniqueAreas;
  const parts = [`# ${name}`, ""];
  if (origin) parts.push(`${origin}, ${uniqueAreasText(unique)}`);
  else parts.push(uniqueAreasText(unique));
  parts.push("");

  const facts = [];
  pushFact(facts, "Situation", dungeon.situation);
  pushFact(facts, "Entrance", dungeon.entrance);
  pushFact(facts, "Cause of ruin", dungeon.causeOfRuin);
  pushFact(
    facts,
    "Themes",
    Array.isArray(dungeon.themes) ? dungeon.themes.filter(Boolean).join("; ") : "",
  );
  for (const row of Array.isArray(dungeon.overview) ? dungeon.overview : []) {
    pushFact(facts, row?.label, row?.value);
  }
  if (facts.length) {
    parts.push("## Facts", "", ...facts, "");
  }

  const rooms = Array.isArray(dungeon.rooms) ? dungeon.rooms : [];
  for (const room of rooms) {
    const kind = String(room?.kind || "").trim();
    const area = String(room?.area || "").trim();
    const heading = [room?.index, kind].filter((bit) => bit != null && bit !== "").join(". ");
    parts.push(`## ${heading}${area ? ` — ${area}` : ""}`, "");
    const roomLines = [];
    if (Array.isArray(room?.dangers) && room.dangers.length) {
      roomLines.push(`- Dangers: ${room.dangers.join("; ")}`);
    }
    if (Array.isArray(room?.discoveries) && room.discoveries.length) {
      roomLines.push(`- Discoveries: ${room.discoveries.join("; ")}`);
    }
    pushFact(roomLines, "Dressing", room?.dressing);
    const exits = Array.isArray(room?.exits) ? room.exits : [];
    roomLines.push(`- Exits: ${exits.length}`);
    if (exits.length) {
      roomLines.push(
        `- Exit connections: ${exits.map((exit, i) => `${i + 1}. ${exit?.connection ?? ""}`).join("; ")}`,
      );
    }
    parts.push(...roomLines, "");
  }

  return `${parts.join("\n").trimEnd()}\n`;
}

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readStoredDirectory() {
  const db = await openHandleDb();
  const handle = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(DIR_KEY);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return handle;
}

async function writeStoredDirectory(handle) {
  const db = await openHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(handle, DIR_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function grantedDirectory(handle) {
  if (!handle || typeof handle.queryPermission !== "function") return null;
  const opts = { mode: "readwrite" };
  try {
    if ((await handle.queryPermission(opts)) === "granted") return handle;
  } catch {
    return null;
  }
  return null;
}

function preloadDirectoryHandle() {
  if (typeof indexedDB === "undefined") return;
  void (async () => {
    try {
      cachedDirectory = await grantedDirectory(await readStoredDirectory());
    } catch {
      cachedDirectory = null;
    }
  })();
}

async function saveDirectoryHandle(handle) {
  if (!handle) return;
  cachedDirectory = handle;
  try {
    await writeStoredDirectory(handle);
  } catch {
    // Directory memory is optional; the picker id still remembers the last folder.
  }
}

function downloadFallback(filename, markdown) {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadTreasureMarkdown(
  markdown,
  filename = treasureMarkdownFilename(),
) {
  const picker = window.showSaveFilePicker;
  if (typeof picker === "function") {
    try {
      const options = {
        id: PICKER_ID,
        suggestedName: filename,
        types: [
          {
            description: "Markdown",
            accept: { "text/markdown": [".md"] },
          },
        ],
      };
      if (cachedDirectory) options.startIn = cachedDirectory;
      const fileHandle = await picker.call(window, options);
      const writable = await fileHandle.createWritable();
      await writable.write(markdown);
      await writable.close();
      if (typeof fileHandle.getParent === "function") {
        try {
          await saveDirectoryHandle(await fileHandle.getParent());
        } catch {
          // Keep the file even if the folder handle cannot be stored.
        }
      }
      return { ok: true, method: "picker" };
    } catch (err) {
      if (err && err.name === "AbortError") return { ok: false, cancelled: true };
    }
  }
  downloadFallback(filename, markdown);
  return { ok: true, method: "download" };
}

preloadDirectoryHandle();
