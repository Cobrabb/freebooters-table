async function refreshHealth() {
  const el = document.getElementById("status");
  if (!el) return;

  try {
    const res = await fetch("/health");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const schema = data.database?.schemaVersion ?? "?";
    el.textContent = `Server healthy · schema v${schema} · SITE_PIN configured: ${data.sitePinConfigured}`;
    el.classList.add("ok");
    el.classList.remove("err");
  } catch (err) {
    el.textContent = `Health check failed: ${err instanceof Error ? err.message : String(err)}`;
    el.classList.add("err");
    el.classList.remove("ok");
  }
}

refreshHealth();
