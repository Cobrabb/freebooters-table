async function refreshHealth() {
  const el = document.getElementById("status");
  if (!el) return;

  try {
    const res = await fetch("/health");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const schema = data.database?.schemaVersion ?? "?";
    el.textContent = `Server healthy · schema v${schema} · auth: ${data.auth ?? "none"}`;
    el.classList.add("ok");
    el.classList.remove("err");
  } catch (err) {
    el.textContent = `Health check failed: ${err instanceof Error ? err.message : String(err)}`;
    el.classList.add("err");
    el.classList.remove("ok");
  }
}

async function refreshAuth() {
  const el = document.getElementById("auth");
  if (!el) return;

  try {
    const res = await fetch("/api/ping", { credentials: "same-origin" });
    if (res.status === 401) {
      el.textContent = "Not signed in — enter the site PIN.";
      el.classList.remove("ok");
      el.classList.add("err");
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    el.textContent = `Session active · /api/ping ok · ${data.sessionId?.slice(0, 8)}…`;
    el.classList.add("ok");
    el.classList.remove("err");
  } catch (err) {
    el.textContent = `Auth check failed: ${err instanceof Error ? err.message : String(err)}`;
    el.classList.add("err");
    el.classList.remove("ok");
  }
}

const form = document.getElementById("pin-form");
form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const authEl = document.getElementById("auth");
  const input = document.getElementById("pin");
  const pin = input instanceof HTMLInputElement ? input.value.trim() : "";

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
      if (authEl) {
        authEl.textContent = msg;
        authEl.classList.add("err");
        authEl.classList.remove("ok");
      }
      return;
    }
    if (input instanceof HTMLInputElement) input.value = "";
    await refreshAuth();
  } catch (err) {
    if (authEl) {
      authEl.textContent = `PIN request failed: ${err instanceof Error ? err.message : String(err)}`;
      authEl.classList.add("err");
      authEl.classList.remove("ok");
    }
  }
});

refreshHealth();
refreshAuth();
