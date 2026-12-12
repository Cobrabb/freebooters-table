import { createTableShell } from "./table.js";

const gate = document.getElementById("gate");
const tableApp = document.getElementById("table-app");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const displayNameInput = document.getElementById("display-name");
const logoutBtn = document.getElementById("logout");

const NAME_KEY = "ft_display_name";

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

const table = createTableShell({
  root: tableApp,
  getDisplayName,
  onDisplayNameChange: setDisplayName,
});

function showGate(message = "", kind = "") {
  gate.hidden = false;
  tableApp.hidden = true;
  if (gateStatus) {
    gateStatus.textContent = message;
    gateStatus.classList.toggle("ok", kind === "ok");
    gateStatus.classList.toggle("err", kind === "err");
  }
}

function showTable() {
  gate.hidden = true;
  tableApp.hidden = false;
  const stored = localStorage.getItem(NAME_KEY);
  if (stored && displayNameInput instanceof HTMLInputElement) {
    displayNameInput.value = stored;
  }
  table.mount();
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
    if (ok) showTable();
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
    showTable();
  } catch (err) {
    showGate(
      `PIN request failed: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }
});

logoutBtn?.addEventListener("click", async () => {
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
  table.setDisplayName(getDisplayName());
});
displayNameInput?.addEventListener("input", () => {
  table.refreshPresence();
});

boot();
