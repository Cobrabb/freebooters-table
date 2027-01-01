import { createTableShell } from "./table.js";
import { connectTableSocket } from "./realtime.js";
import { createChargenWizard } from "./chargen.js";
import { createTablesPane } from "./tables.js";
import { createDeathLog } from "./death-log.js";

const gate = document.getElementById("gate");
const tableApp = document.getElementById("table-app");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const displayNameInput = document.getElementById("display-name");
const logoutBtn = document.getElementById("logout");
const tablesBtn = document.getElementById("open-tables");
const deathLogBtn = document.getElementById("open-death-log");
const deathLog = createDeathLog();
const wsStatus = document.getElementById("ws-status");

const NAME_COOKIE = "ft_display_name";
const NAME_LEGACY_KEY = "ft_display_name";
const NAME_TTL_SEC = 60 * 60 * 24 * 365; // 1 year

/** @type {ReturnType<typeof connectTableSocket> | null} */
let socketClient = null;
/** @type {boolean} */
let isJudge = false;
/** @type {ReturnType<typeof createTablesPane> | null} */
let tablesPane = null;
/** @type {number} */
let tablePollTimer = 0;

function readNameCookie() {
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${NAME_COOKIE}=([^;]*)`),
  );
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]).trim().slice(0, 32);
  } catch {
    return "";
  }
}

function writeNameCookie(name) {
  document.cookie = [
    `${NAME_COOKIE}=${encodeURIComponent(name)}`,
    "Path=/",
    `Max-Age=${NAME_TTL_SEC}`,
    "SameSite=Lax",
  ].join("; ");
}

/** Non-empty trimmed name. "Judge" is allowed if chosen — only the HTML default was banned. */
function isUsableDisplayName(name) {
  return Boolean(String(name ?? "").trim().slice(0, 32));
}

function readStoredDisplayName() {
  const fromCookie = readNameCookie();
  if (isUsableDisplayName(fromCookie)) return fromCookie.trim().slice(0, 32);
  try {
    const legacy = localStorage.getItem(NAME_LEGACY_KEY) || "";
    if (isUsableDisplayName(legacy)) return legacy.trim().slice(0, 32);
  } catch {
    // Ignore storage access failures.
  }
  return "";
}

function getDisplayName() {
  const fromInput =
    displayNameInput instanceof HTMLInputElement
      ? displayNameInput.value.trim()
      : "";
  if (isUsableDisplayName(fromInput)) return fromInput.slice(0, 32);
  const stored = readStoredDisplayName();
  if (stored) return stored;
  // Judge sessions skip the name prompt; presence still needs a label.
  if (isJudge) return "Judge";
  return "";
}

function setDisplayName(name) {
  const cleaned = String(name ?? "").trim().slice(0, 32);
  if (!isUsableDisplayName(cleaned)) return getDisplayName();
  writeNameCookie(cleaned);
  try {
    localStorage.removeItem(NAME_LEGACY_KEY);
  } catch {
    // Ignore storage access failures.
  }
  if (displayNameInput instanceof HTMLInputElement) {
    displayNameInput.value = cleaned;
  }
  return cleaned;
}

/**
 * Ask once for a display name when none is stored.
 * Judge sessions skip the prompt entirely (Slice M).
 * Never block the UI: cancel / empty leaves the topbar input focused.
 * Does not invent a "Judge" default for players (Slice J); intentional "Judge" is fine.
 */
function ensureDisplayName() {
  if (isJudge) {
    const name = getDisplayName();
    if (
      displayNameInput instanceof HTMLInputElement &&
      !displayNameInput.value.trim()
    ) {
      // Show label in the topbar without writing the name cookie.
      displayNameInput.value = name;
    }
    return name;
  }
  let name = getDisplayName();
  if (isUsableDisplayName(name)) {
    return setDisplayName(name);
  }
  if (displayNameInput instanceof HTMLInputElement) {
    displayNameInput.value = "";
  }
  const entered = window.prompt("Choose a display name for the table", "");
  if (entered !== null && isUsableDisplayName(entered)) {
    return setDisplayName(entered);
  }
  displayNameInput?.focus?.();
  return getDisplayName();
}

async function refreshCharacters() {
  const res = await fetch("/api/characters", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`characters HTTP ${res.status}`);
  const data = await res.json();
  if (typeof data.isJudge === "boolean") {
    isJudge = data.isJudge;
    table.setJudgeMode?.(isJudge);
  }
  if (typeof data.playerId === "string" && data.playerId) {
    table.setSelfPlayerId?.(data.playerId);
  }
  table.setCharacters(data.characters ?? []);
  return data;
}

async function refreshNotes() {
  const res = await fetch("/api/notes", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`notes HTTP ${res.status}`);
  const data = await res.json();
  if (typeof data.isJudge === "boolean") {
    isJudge = data.isJudge;
    table.setJudgeMode?.(isJudge);
  }
  if (typeof data.playerId === "string" && data.playerId) {
    table.setSelfPlayerId?.(data.playerId);
  }
  table.setNotes?.(data.notes ?? []);
  return data;
}

async function refreshShops() {
  const res = await fetch("/api/shops", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`shops HTTP ${res.status}`);
  const data = await res.json();
  table.setShops?.(data.shops ?? []);
}

async function peepShop(id) {
  const res = await fetch(`/api/shops/${id}`, {
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Shop is inactive", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Could not open shop (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await table.openShopTab?.(data.shop);
}

async function createShop() {
  const res = await fetch("/api/shops", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Shop", active: false }),
  });
  if (!res.ok) {
    setWsStatus(`Shop create failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await refreshShops();
  await table.openShopTab?.(data.shop);
}

async function deleteShop(id, name) {
  const res = await fetch(`/api/shops/${id}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!res.ok) {
    setWsStatus(`Delete failed (${res.status})`, "err");
    return;
  }
  table.removeShop?.(id);
  await refreshShops();
  setWsStatus(`Deleted ${name || "shop"}`, "ok");
}

async function patchShop(id, payload, expectedRevision) {
  const body = { ...payload, expectedRevision };
  const res = await fetch(`/api/shops/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — judge only", "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 409) {
    setWsStatus("Shop edit conflict — refreshed", "err");
    if (data.shop) {
      table.applyShopUpdate?.(data.shop, { soft: true });
    } else {
      await peepShop(id);
    }
    await refreshShops();
    return;
  }
  if (!res.ok) {
    setWsStatus(`Shop save failed (${res.status})`, "err");
    return;
  }
  table.applyShopUpdate?.(data.shop, { soft: true });
  await refreshShops();
}

async function buyShopItem(shopId, itemId, characterId, expectedRevision) {
  const open = table.getOpenCharacter?.(characterId);
  let revision = expectedRevision ?? open?.revision;
  if (revision == null) {
    const res = await fetch(`/api/characters/${characterId}`, {
      credentials: "same-origin",
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      revision = data.character?.revision;
    }
  }
  const body = {
    characterId,
    itemId,
    expectedRevision: revision,
  };
  const res = await fetch(`/api/shops/${shopId}/buy`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409) {
    setWsStatus("Buy conflict — refreshed sheet", "err");
    if (data.character) {
      table.applyCharacterUpdate?.(data.character, { soft: true });
    }
    await refreshCharacters();
    return;
  }
  if (!res.ok) {
    const msg =
      data.error === "insufficient_silver"
        ? "Not enough silver"
        : data.error === "not_listed"
          ? "Item not listed"
          : data.error === "shop_inactive"
            ? "Shop inactive"
            : data.error === "character_unavailable"
              ? "Character unavailable"
              : `Buy failed (${res.status})`;
    setWsStatus(msg, "err");
    if (data.character) {
      table.applyCharacterUpdate?.(data.character, { soft: true });
    }
    return;
  }
  if (data.character) {
    table.applyCharacterUpdate?.(data.character, { soft: true });
  }
  await refreshCharacters();
  const label = data.item?.description || "item";
  setWsStatus(`Bought ${label}`, "ok");
}

async function refreshWhiteboards() {
  const res = await fetch("/api/whiteboards", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`whiteboards HTTP ${res.status}`);
  const data = await res.json();
  if (typeof data.isJudge === "boolean") {
    isJudge = data.isJudge;
    table.setJudgeMode?.(isJudge);
  }
  if (typeof data.playerId === "string" && data.playerId) {
    table.setSelfPlayerId?.(data.playerId);
  }
  table.setWhiteboards?.(data.whiteboards ?? []);
  return data;
}

async function peepCharacter(id) {
  const res = await fetch(`/api/characters/${id}`, {
    credentials: "same-origin",
  });
  if (!res.ok) {
    setWsStatus(`Could not open character (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await table.openCharacterTab(data.character);
}

async function peepNote(id) {
  const res = await fetch(`/api/notes/${id}`, {
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Note is private", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Could not open note (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await table.openNoteTab?.(data.note);
}

async function createNote() {
  const ownerName = getDisplayName();
  const res = await fetch("/api/notes", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Note", ownerName, visibility: "private" }),
  });
  if (!res.ok) {
    setWsStatus(`Note create failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await refreshNotes();
  await table.openNoteTab?.(data.note);
}

async function archiveNote(id, archived) {
  const open = table.getOpenNote?.(id);
  const expectedRevision = open?.revision;
  const res = await fetch(`/api/notes/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      archived,
      ...(expectedRevision != null ? { expectedRevision } : {}),
    }),
  });
  if (res.status === 403) {
    const data = await res.json().catch(() => ({}));
    setWsStatus(
      data.error === "judge_required"
        ? "Unarchive requires judge"
        : "Archive rejected — not your note",
      "err",
    );
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.note) table.applyNoteUpdate?.(data.note, { soft: true });
    setWsStatus("Archive conflict — refreshed", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Archive failed (${res.status})`, "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (data.note) table.applyNoteUpdate?.(data.note, { soft: true });
  await refreshNotes();
}

async function deleteNote(id, name) {
  if (!window.confirm("Are you sure?")) return;
  const res = await fetch(`/api/notes/${id}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Delete rejected — judge PIN required", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Delete failed (${res.status})`, "err");
    return;
  }
  table.removeNote?.(id);
  await refreshNotes();
  setWsStatus(`Deleted ${name || "note"}`, "ok");
}

async function patchNote(id, payload, expectedRevision) {
  const body = {
    ...(payload || {}),
    expectedRevision,
  };
  const res = await fetch(`/api/notes/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — not allowed on this note", "err");
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.note) {
      table.applyNoteUpdate?.(data.note, {
        soft: true,
        preserveFocus: true,
      });
    }
    setWsStatus("Save conflict — refreshed from table", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Save failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  table.applyNoteUpdate?.(data.note, { soft: true });
}

async function peepWhiteboard(id) {
  const res = await fetch(`/api/whiteboards/${id}`, {
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Whiteboard is private", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Could not open whiteboard (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await table.openWhiteboardTab?.(data.board);
}

async function createWhiteboard() {
  const ownerName = getDisplayName();
  const res = await fetch("/api/whiteboards", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Whiteboard",
      ownerName,
      visibility: "private",
    }),
  });
  if (!res.ok) {
    setWsStatus(`Whiteboard create failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await refreshWhiteboards();
  await table.openWhiteboardTab?.(data.board);
}

async function archiveWhiteboard(id, archived) {
  const open = table.getOpenWhiteboard?.(id);
  const expectedRevision = open?.revision;
  const res = await fetch(`/api/whiteboards/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      archived,
      ...(expectedRevision != null ? { expectedRevision } : {}),
    }),
  });
  if (res.status === 403) {
    const data = await res.json().catch(() => ({}));
    setWsStatus(
      data.error === "judge_required"
        ? "Unarchive requires judge"
        : "Archive rejected — not your whiteboard",
      "err",
    );
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.board) table.applyWhiteboardUpdate?.(data.board, { soft: true });
    setWsStatus("Archive conflict — refreshed", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Archive failed (${res.status})`, "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (data.board) table.applyWhiteboardUpdate?.(data.board, { soft: true });
  await refreshWhiteboards();
}

async function deleteWhiteboard(id, name) {
  if (!window.confirm("Are you sure?")) return;
  const res = await fetch(`/api/whiteboards/${id}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Delete rejected — judge PIN required", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Delete failed (${res.status})`, "err");
    return;
  }
  table.removeWhiteboard?.(id);
  await refreshWhiteboards();
  setWsStatus(`Deleted ${name || "whiteboard"}`, "ok");
}

async function patchWhiteboard(id, payload, expectedRevision) {
  const body = {
    ...(payload || {}),
    expectedRevision,
  };
  const res = await fetch(`/api/whiteboards/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — not allowed on this whiteboard", "err");
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.board) {
      table.applyWhiteboardUpdate?.(data.board, {
        soft: true,
        preserveFocus: true,
      });
    }
    setWsStatus("Save conflict — refreshed from table", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Save failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  table.applyWhiteboardUpdate?.(data.board, { soft: true });
}

async function createCharacter() {
  tablesPane?.clearAndClose();
  try {
    await chargen.start();
  } catch (err) {
    setWsStatus(
      `Chargen failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
}

async function createBlankCharacter() {
  const ownerName = getDisplayName();
  const name = `${ownerName}'s Freebooter`;
  const res = await fetch("/api/characters", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, ownerName }),
  });
  if (!res.ok) {
    setWsStatus(`Create failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  await refreshCharacters();
  await table.openCharacterTab(data.character);
}

async function archiveCharacter(id, archived) {
  const open = table.getOpenCharacter?.(id);
  const expectedRevision = open?.revision;
  const res = await fetch(`/api/characters/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      archived,
      ...(expectedRevision != null ? { expectedRevision } : {}),
    }),
  });
  if (res.status === 403) {
    const data = await res.json().catch(() => ({}));
    setWsStatus(
      data.error === "judge_required"
        ? "Unarchive requires judge"
        : "Archive rejected — not your character",
      "err",
    );
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.character) {
      table.applyCharacterUpdate(data.character, { soft: true });
    }
    setWsStatus("Archive conflict — refreshed", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Archive failed (${res.status})`, "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  // Soft roster update — do not remount an open sheet.
  if (data.character) {
    table.applyCharacterUpdate(data.character, { soft: true });
  }
  await refreshCharacters();
}

async function restoreCharacter(id) {
  const open = table.getOpenCharacter?.(id);
  const expectedRevision = open?.revision;
  const res = await fetch(`/api/characters/${id}/restore`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(expectedRevision != null ? { expectedRevision } : {}),
    }),
  });
  if (res.status === 403) {
    setWsStatus("Restore requires judge", "err");
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    if (data.character) {
      table.applyCharacterUpdate(data.character, { soft: true });
    }
    setWsStatus("Restore conflict — refreshed", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Restore failed (${res.status})`, "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (data.character) {
    table.applyCharacterUpdate(data.character, { soft: true });
  }
  await refreshCharacters();
}

async function editPlayer(payload) {
  const res = await fetch("/api/judge/player", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.status === 403) {
    setWsStatus("Player edit requires judge", "err");
    throw new Error("judge_required");
  }
  if (!res.ok) {
    setWsStatus(`Player edit failed (${res.status})`, "err");
    throw new Error("player_edit_failed");
  }
  const data = await res.json().catch(() => ({}));
  if (Array.isArray(data.characters)) {
    for (const character of data.characters) {
      table.applyCharacterUpdate(character, { soft: true });
    }
  }
  await refreshCharacters();
}

async function takeoverSeat(fromOwnerId, toOwnerId, toOwnerName) {
  const res = await fetch("/api/judge/takeover-seat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fromOwnerId, toOwnerId, toOwnerName }),
  });
  if (res.status === 403) {
    setWsStatus("Seat transfer rejected — judge PIN required", "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason =
      data.error === "cannot_transfer_own_seat"
        ? "Can’t transfer your own judge seat"
        : `Seat transfer failed (${res.status})`;
    setWsStatus(reason, "err");
    return;
  }
  await refreshCharacters();
  setWsStatus(
    `Transferred ${data.moved ?? 0} sheet(s) to ${toOwnerName || "player"}`,
    "ok",
  );
}

async function setOfferable(id, offerable) {
  const res = await fetch(`/api/characters/${id}/offerable`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ offerable }),
  });
  if (!res.ok) {
    setWsStatus(`Offer mark failed (${res.status})`, "err");
    await refreshCharacters();
    return;
  }
  await refreshCharacters();
  tablesPane?.refreshOffer?.();
}

async function takeControl(id) {
  const res = await fetch(`/api/characters/${id}/take`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ownerName: getDisplayName() }),
  });
  if (!res.ok) {
    setWsStatus(`Take control failed (${res.status})`, "err");
    await refreshCharacters();
    return;
  }
  const data = await res.json().catch(() => ({}));
  await refreshCharacters();
  if (data.character) await table.openCharacterTab(data.character);
}

async function seizeDocument(kind, id) {
  const res = await fetch("/api/judge/seize", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, id, ownerName: getDisplayName() }),
  });
  if (!res.ok) {
    setWsStatus(`Seize failed (${res.status})`, "err");
    return;
  }
  await refreshCharacters();
  await refreshNotes();
  await refreshWhiteboards();
}

async function grantDocument(kind, id, playerId, ownerName) {
  const res = await fetch("/api/judge/grant", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, id, playerId, ownerName }),
  });
  if (!res.ok) {
    setWsStatus(`Grant failed (${res.status})`, "err");
    return;
  }
  await refreshCharacters();
  await refreshNotes();
  await refreshWhiteboards();
}

async function deleteCharacter(id, name) {
  if (!window.confirm("Are you sure?")) {
    return;
  }
  const res = await fetch(`/api/characters/${id}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Delete rejected — judge PIN required", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Delete failed (${res.status})`, "err");
    return;
  }
  table.removeCharacter?.(id);
  await refreshCharacters();
  setWsStatus(`Deleted ${label}`, "ok");
}

async function clearSuggestions() {
  if (
    !window.confirm(
      "Clear all suggestions for the table? This cannot be undone.",
    )
  ) {
    return;
  }
  const res = await fetch("/api/suggestions", {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Clear rejected — judge PIN required", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Clear failed (${res.status})`, "err");
    return;
  }
  const data = await res.json().catch(() => ({}));
  table.applySuggestionEvent?.({ type: "suggestion.cleared", cleared: data.cleared ?? 0 });
  setWsStatus(`Cleared ${data.cleared ?? 0} suggestion(s)`, "ok");
}

async function removeSuggestion(id) {
  if (!window.confirm("Delete this suggestion?")) return;
  const res = await fetch(`/api/suggestions/${id}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (res.status === 403) {
    setWsStatus("Delete rejected — judge PIN required", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Delete failed (${res.status})`, "err");
    return;
  }
  table.applySuggestionEvent?.({ type: "suggestion.deleted", suggestionId: id });
  setWsStatus("Suggestion deleted", "ok");
}

async function editSuggestion(id, body) {
  const res = await fetch(`/api/suggestions/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — not your suggestion", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Edit failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  if (data.suggestion) {
    table.applySuggestionEvent({
      type: "suggestion.updated",
      suggestion: data.suggestion,
    });
  }
  setWsStatus("Suggestion saved", "ok");
}

let characterPatchQueue = Promise.resolve();

function revisionAtLeast(openRevision, expectedRevision) {
  const openRev = Math.floor(Number(openRevision));
  const expected = Math.floor(Number(expectedRevision));
  const openOk = Number.isFinite(openRev) && openRev >= 1;
  const expectedOk = Number.isFinite(expected) && expected >= 1;
  if (openOk && expectedOk) return Math.max(openRev, expected);
  if (expectedOk) return expected;
  if (openOk) return openRev;
  return 1;
}

function patchCharacter(id, document, expectedRevision) {
  const run = characterPatchQueue.then(() =>
    sendCharacterPatch(id, document, expectedRevision),
  );
  characterPatchQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function sendCharacterPatch(id, document, expectedRevision) {
  const open = table.getOpenCharacter?.(id);
  const revision = revisionAtLeast(open?.revision, expectedRevision);
  const res = await fetch(`/api/characters/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document, expectedRevision: revision }),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — not your character", "err");
    return;
  }
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    // Soft-apply server truth + new revision — no full remount.
    if (data.character) {
      table.applyCharacterUpdate(data.character, {
        soft: true,
        preserveFocus: true,
      });
    }
    setWsStatus("Save conflict — refreshed from table", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Save failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  // Soft apply success (revision bump) — keep judge/player sheet mounted.
  table.applyCharacterUpdate(data.character, { soft: true });
}

async function refreshSuggestions() {
  const res = await fetch("/api/suggestions", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`suggestions HTTP ${res.status}`);
  const data = await res.json();
  table.setSuggestionItems(data.suggestions ?? []);
  return data;
}

async function createSuggestion(body) {
  const res = await fetch("/api/suggestions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body, authorName: getDisplayName() }),
  });
  if (!res.ok) {
    setWsStatus(`Suggestion failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  if (data.suggestion) {
    table.applySuggestionEvent({
      type: "suggestion.created",
      suggestion: data.suggestion,
    });
  }
  try {
    await refreshSuggestions();
  } catch {
    // Keep optimistic card if list refresh blips.
  }
}

async function upvoteSuggestion(id) {
  const res = await fetch(`/api/suggestions/${id}/upvote`, {
    method: "POST",
    credentials: "same-origin",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const reason =
      data.error === "own_card"
        ? "Can’t +1 your own card"
        : `+1 failed (${res.status})`;
    setWsStatus(reason, "err");
    return;
  }
  const data = await res.json();
  if (data.suggestion) {
    table.applySuggestionEvent({
      type: "suggestion.updated",
      suggestion: data.suggestion,
    });
  }
}

const table = createTableShell({
  root: tableApp,
  getDisplayName,
  onDisplayNameChange: setDisplayName,
  onRollRequest(formula) {
    socketClient?.roll(formula);
  },
  onCreateCharacter: createCharacter,
  onPeepCharacter: peepCharacter,
  onPatchCharacter: patchCharacter,
  onArchiveCharacter: archiveCharacter,
  onRestoreCharacter: restoreCharacter,
  onDeleteCharacter: deleteCharacter,
  onCreateNote: createNote,
  onPeepNote: peepNote,
  onPatchNote: patchNote,
  onArchiveNote: archiveNote,
  onDeleteNote: deleteNote,
  onCreateWhiteboard: createWhiteboard,
  onPeepWhiteboard: peepWhiteboard,
  onPatchWhiteboard: patchWhiteboard,
  onArchiveWhiteboard: archiveWhiteboard,
  onDeleteWhiteboard: deleteWhiteboard,
  onTakeoverSeat: takeoverSeat,
  onEditPlayer: editPlayer,
  onSetOfferable: setOfferable,
  onTakeControl: takeControl,
  onSeizeDocument: seizeDocument,
  onGrantDocument: grantDocument,
  onClearSuggestions: clearSuggestions,
  onRemoveSuggestion: removeSuggestion,
  getIsJudge: () => isJudge,
  onOpenSuggestions: () => {
    refreshSuggestions().catch((err) => {
      setWsStatus(
        `Suggestions failed: ${err instanceof Error ? err.message : String(err)}`,
        "err",
      );
    });
  },
  onCreateSuggestion: createSuggestion,
  onEditSuggestion: editSuggestion,
  onUpvoteSuggestion: upvoteSuggestion,
  onJudgeMode(next) {
    if (tablesBtn) tablesBtn.hidden = !next;
    document.getElementById("invite-player").hidden = !next;
    if (!next) document.getElementById("invite-dialog").close();
    if (!next) tablesPane?.clearAndClose();
  },
  onCreateShop: createShop,
  onPeepShop: peepShop,
  onPatchShop: patchShop,
  onDeleteShop: deleteShop,
  onBuyShopItem: buyShopItem,
});

const chargen = createChargenWizard({
  root: tableApp,
  getDisplayName,
  onStatus: setWsStatus,
  async onCommitted(character) {
    await refreshCharacters();
    await table.openCharacterTab(character);
  },
});

tablesPane = createTablesPane({
  root: tableApp,
  getDisplayName,
  getIsJudge: () => isJudge,
  onStatus(text, kind) {
    if (text) setWsStatus(text, kind);
    else setWsStatus("Connected to table", "ok");
  },
});

const inviteDialog = document.getElementById("invite-dialog");
const inviteForm = document.getElementById("invite-form");
const inviteEmail = document.getElementById("invite-email");
const inviteStatus = document.getElementById("invite-status");
const inviteMessage = document.getElementById("invite-message");
const inviteCopy = document.getElementById("invite-copy");

function resetInvitation() {
  inviteStatus.textContent = inviteMessage.value = "";
  inviteCopy.hidden = inviteMessage.hidden = true;
}

const guestEmails = document.getElementById("guest-emails");
const guestStatus = document.getElementById("guest-status");
let listVersion = 0;

async function loadGuests(message = "") {
  const version = ++listVersion;
  guestStatus.textContent = "Loading guests…";
  guestEmails.replaceChildren();
  try {
    const response = await fetch("/auth/invites");
    if (!response.ok) throw new Error(String(response.status));
    const { emails } = await response.json();
    if (version !== listVersion) return;
    guestStatus.textContent = message || (emails.length ? "" : "No Google guests yet.");
    for (const email of emails) {
      const row = document.createElement("li");
      const address = document.createElement("span");
      address.textContent = email;
      const revoke = document.createElement("button");
      revoke.textContent = "Revoke";
      revoke.setAttribute("aria-label", "Revoke access for " + email);
      revoke.onclick = async () => {
        if (!confirm(`Revoke Google access for ${email} and end their Google sessions? Older Google sessions without an email will also be signed out.`)) return;
        revoke.disabled = true;
        try {
          const result = await fetch("/auth/invites", {
            method: "DELETE",
            headers: { "Content-Type": "application/json", "X-Table-Invite": "player" },
            body: JSON.stringify({ email }),
          });
          if (!result.ok && result.status !== 404) throw new Error();
          if (!inviteDialog.open) return;
          resetInvitation();
          loadGuests(`Google access removed for ${email}.`);
        } catch {
          revoke.disabled = false;
          guestStatus.textContent = "Could not confirm removal. Reopen the list to check access.";
        }
      };
      row.append(address, revoke);
      guestEmails.append(row);
    }
  } catch (error) {
    if (version !== listVersion) return;
    guestStatus.textContent = error.message === "503" ? "Google sign-in isn't configured on this server."
      : "Could not load guests. Check your Judge session and reopen the list.";
  }
}

inviteDialog.onclose = () => {
  ++listVersion;
  guestEmails.replaceChildren();
  guestStatus.textContent = "";
  inviteForm.reset();
  resetInvitation();
};
document.getElementById("invite-player").onclick = () => {
  document.getElementById("invite-panel").open = false;
  inviteForm.reset();
  resetInvitation();
  inviteDialog.showModal();
  loadGuests();
};
document.getElementById("invite-close").onclick = () => inviteDialog.close();
inviteEmail.oninput = resetInvitation;
inviteForm.onsubmit = async (event) => {
  event.preventDefault();
  const email = inviteEmail.value;
  resetInvitation();
  inviteStatus.textContent = "Saving…";
  try {
    const response = await fetch("/auth/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Table-Invite": "player" },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const saved = await response.json();
    if (inviteDialog.open) loadGuests();
    if (!inviteDialog.open || inviteEmail.value !== email) return;
    inviteStatus.textContent = "Access saved. Send this message to the player.";
    inviteMessage.value = `Join my Freebooters table at ${location.origin}/ and sign in with Google using ${saved.email}.`;
    inviteCopy.hidden = inviteMessage.hidden = false;
  } catch (error) {
    if (inviteEmail.value !== email) return;
    inviteStatus.textContent = error.message === "503" ? "Google sign-in isn't configured on this server."
      : error.message === "400" ? "Enter a valid player address different from the Judge account."
      : "Could not save access. Check your Judge session and try again.";
  }
};
inviteCopy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(inviteMessage.value);
    inviteStatus.textContent = "Invitation copied.";
  } catch {
    inviteMessage.select();
    inviteStatus.textContent = "Copy the selected invitation manually.";
  }
};

tablesBtn?.addEventListener("click", () => {
  if (!isJudge) return;
  if (chargen.isInProgress()) {
    setWsStatus("Character creation is in progress", "err");
    return;
  }
  tablesPane?.open();
});

// Expose blank create for debugging via console if needed
void createBlankCharacter;

function showGate(message = "", kind = "") {
  socketClient?.close();
  socketClient = null;
  gate.hidden = false;
  tableApp.hidden = true;
  if (gateStatus) {
    gateStatus.textContent = message;
    gateStatus.classList.toggle("ok", kind === "ok");
    gateStatus.classList.toggle("err", kind === "err");
  }
}

function setWsStatus(text, kind = "") {
  if (!wsStatus) return;
  wsStatus.textContent = text;
  wsStatus.classList.toggle("ok", kind === "ok");
  wsStatus.classList.toggle("err", kind === "err");
}

function startRealtime() {
  socketClient?.close();
  socketClient = connectTableSocket({
    displayName: getDisplayName,
    onPresence(people, selfId) {
      table.setPresence(people, selfId);
    },
    onRoll(roll, meta) {
      table.handleRoll(roll, meta);
      if (isJudge) tablesPane?.addDiceRoll?.(roll);
    },
    onDeathLog() {
      deathLog.refresh();
    },
    onCharacter(msg) {
      if (msg.type === "offer.updated") {
        refreshCharacters().catch(() => {});
        refreshNotes().catch(() => {});
        refreshWhiteboards().catch(() => {});
        tablesPane?.refreshOffer?.();
        return;
      }
      if (msg.type === "character.created") {
        refreshCharacters().catch(() => {});
        return;
      }
      if (msg.type === "character.updated" && msg.character) {
        table.applyCharacterUpdate(msg.character);
        refreshCharacters().catch(() => {});
        return;
      }
      if (msg.type === "character.deleted" && msg.characterId) {
        table.removeCharacter?.(msg.characterId);
        refreshCharacters().catch(() => {});
      }
    },
    onShop(msg) {
      if (msg.type === "shop.created") {
        refreshShops().catch(() => {});
        return;
      }
      if (msg.type === "shop.updated" && msg.shop) {
        table.applyShopUpdate?.(msg.shop);
        refreshShops().catch(() => {});
        return;
      }
      if (msg.type === "shop.deleted" && msg.shopId) {
        table.removeShop?.(msg.shopId);
        refreshShops().catch(() => {});
      }
    },
    onNote(msg) {
      if (msg.type === "note.created") {
        refreshNotes().catch(() => {});
        return;
      }
      if (msg.type === "note.updated" && msg.note) {
        // Apply in place — do not re-fetch the whole list (that thrash-reloads
        // the sidebar / open sheet while someone is typing).
        table.applyNoteUpdate?.(msg.note, {
          soft: true,
          preserveFocus: true,
        });
        return;
      }
      if (msg.type === "note.deleted" && msg.noteId) {
        table.removeNote?.(msg.noteId);
        refreshNotes().catch(() => {});
      }
    },
    onWhiteboard(msg) {
      if (msg.type === "whiteboard.created") {
        refreshWhiteboards().catch(() => {});
        return;
      }
      if (msg.type === "whiteboard.updated" && msg.board) {
        table.applyWhiteboardUpdate?.(msg.board);
        refreshWhiteboards().catch(() => {});
        return;
      }
      if (msg.type === "whiteboard.deleted" && msg.boardId) {
        table.removeWhiteboard?.(msg.boardId);
        refreshWhiteboards().catch(() => {});
      }
    },
    onSuggestion(msg) {
      table.applySuggestionEvent(msg);
      // Re-fetch so votedByMe / ownedByMe stay accurate for this player.
      refreshSuggestions().catch(() => {});
    },
    onWelcome() {},
    onStatus: setWsStatus,
  });
}

async function showTable() {
  gate.hidden = true;
  tableApp.hidden = false;
  ensureDisplayName();
  table.mount();
  try {
    // Stamp ft_player before WebSocket so presence can include playerId.
    await refreshCharacters();
    await refreshNotes();
    await refreshShops();
    await refreshWhiteboards();
  } catch (err) {
    setWsStatus(
      `Character list failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
  startRealtime();
  startTablePoll();
}

function startTablePoll() {
  window.clearInterval(tablePollTimer);
  tablePollTimer = window.setInterval(() => {
    if (tableApp.hidden || isJudge) return;
    refreshCharacters().catch(() => {});
  }, 2000);
}

async function checkSession() {
  const res = await fetch("/api/ping", { credentials: "same-origin" });
  if (res.status === 401) return false;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json().catch(() => ({}));
  isJudge = !!data.isJudge;
  table.setJudgeMode?.(isJudge);
  if (typeof data.playerId === "string" && data.playerId) {
    table.setSelfPlayerId?.(data.playerId);
  }
  return true;
}

async function boot() {
  try {
    const ok = await checkSession();
    if (ok) await showTable();
    else showGate("Enter the site PIN to sit at the table.");
  } catch (err) {
    showGate(
      `Could not reach the server: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
}

pinForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const pin = pinInput instanceof HTMLInputElement ? pinInput.value.trim() : "";

  try {
    const res = await fetch("/auth/pin", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data.error === "too_many_attempts"
          ? `Too many attempts — retry in ${data.retryAfterSec}s`
          : data.error === "invalid_pin"
            ? "Wrong PIN"
            : data.error ?? `HTTP ${res.status}`;
      showGate(msg, "err");
      return;
    }
    if (pinInput instanceof HTMLInputElement) pinInput.value = "";
    isJudge = !!data.isJudge;
    table.setJudgeMode?.(isJudge);
    if (typeof data.playerId === "string" && data.playerId) {
      table.setSelfPlayerId?.(data.playerId);
    }
    await showTable();
  } catch (err) {
    showGate(
      `PIN request failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
});

deathLogBtn?.addEventListener("click", () => deathLog.open());

logoutBtn?.addEventListener("click", async () => {
  deathLog.close();
  socketClient?.close();
  socketClient = null;
  try {
    await fetch("/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Still return to the gate if the network blips.
  }
  isJudge = false;
  table.setJudgeMode?.(false);
  table.setSelfPlayerId?.(null);
  showGate("Signed out. Enter the PIN to return.", "ok");
});

displayNameInput?.addEventListener("change", () => {
  const raw =
    displayNameInput instanceof HTMLInputElement
      ? displayNameInput.value.trim()
      : "";
  if (!isUsableDisplayName(raw)) {
    // Empty edit: restore cookie if any; never re-trap with a prompt loop.
    const stored = readStoredDisplayName();
    if (stored && displayNameInput instanceof HTMLInputElement) {
      displayNameInput.value = stored;
      socketClient?.rename(stored);
    }
    table.refreshPresence();
    return;
  }
  const name = setDisplayName(raw);
  socketClient?.rename(name);
  table.refreshPresence();
});

boot();
