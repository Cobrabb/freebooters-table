import { createTableShell } from "./table.js";
import { connectTableSocket } from "./realtime.js";
import { createChargenWizard } from "./chargen.js";

const gate = document.getElementById("gate");
const tableApp = document.getElementById("table-app");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const displayNameInput = document.getElementById("display-name");
const logoutBtn = document.getElementById("logout");
const wsStatus = document.getElementById("ws-status");

const NAME_KEY = "ft_display_name";

/** @type {ReturnType<typeof connectTableSocket> | null} */
let socketClient = null;

function getDisplayName() {
  const fromInput =
    displayNameInput instanceof HTMLInputElement
      ? displayNameInput.value.trim()
      : "";
  if (fromInput) return fromInput;
  return localStorage.getItem(NAME_KEY) || "Player";
}

function setDisplayName(name) {
  const cleaned = name.trim().slice(0, 32) || "Player";
  localStorage.setItem(NAME_KEY, cleaned);
  if (displayNameInput instanceof HTMLInputElement) {
    displayNameInput.value = cleaned;
  }
  return cleaned;
}

async function refreshCharacters() {
  const res = await fetch("/api/characters", { credentials: "same-origin" });
  if (!res.ok) throw new Error(`characters HTTP ${res.status}`);
  const data = await res.json();
  table.setCharacters(data.characters ?? []);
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

async function createCharacter() {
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
  const res = await fetch(`/api/characters/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ archived }),
  });
  if (res.status === 403) {
    setWsStatus("Archive rejected — not your character", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Archive failed (${res.status})`, "err");
    return;
  }
  await refreshCharacters();
}

async function patchCharacter(id, document) {
  const res = await fetch(`/api/characters/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document }),
  });
  if (res.status === 403) {
    setWsStatus("Edit rejected — not your character", "err");
    return;
  }
  if (!res.ok) {
    setWsStatus(`Save failed (${res.status})`, "err");
    return;
  }
  const data = await res.json();
  table.applyCharacterUpdate(data.character);
  await refreshCharacters();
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
  onOpenSuggestions: () => {
    refreshSuggestions().catch((err) => {
      setWsStatus(
        `Suggestions failed: ${err instanceof Error ? err.message : String(err)}`,
        "err",
      );
    });
  },
  onCreateSuggestion: createSuggestion,
  onUpvoteSuggestion: upvoteSuggestion,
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
    },
    onCharacter(msg) {
      if (msg.type === "character.created") {
        refreshCharacters().catch(() => {});
        return;
      }
      if (msg.type === "character.updated" && msg.character) {
        table.applyCharacterUpdate(msg.character);
        refreshCharacters().catch(() => {});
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
  const stored = localStorage.getItem(NAME_KEY);
  if (stored && displayNameInput instanceof HTMLInputElement) {
    displayNameInput.value = stored;
  }
  table.mount();
  try {
    // Stamp ft_player before WebSocket so presence can include playerId.
    await refreshCharacters();
  } catch (err) {
    setWsStatus(
      `Character list failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
  startRealtime();
}

async function checkSession() {
  const res = await fetch("/api/ping", { credentials: "same-origin" });
  if (res.status === 401) return false;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
    await showTable();
  } catch (err) {
    showGate(
      `PIN request failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
});

logoutBtn?.addEventListener("click", async () => {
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
  showGate("Signed out. Enter the PIN to return.", "ok");
});

displayNameInput?.addEventListener("change", () => {
  const name = setDisplayName(getDisplayName());
  socketClient?.rename(name);
  table.refreshPresence();
});

boot();
