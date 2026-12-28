async function setup() {
  const config = await fetch("/auth/config").then(r => r.json());
  if (!config.clientId) return;
  const status = document.querySelector("#google-status");
  document.querySelector("#google-login").hidden = false;
  const intro = document.querySelector("#gate .lede");
  if (intro) intro.textContent = config.pinEnabled ? "Use your invited Google account or enter your table PIN." : "Use your invited Google account.";
  if (!config.pinEnabled) document.querySelector("#pin-form").hidden = true;
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.onerror = () => { status.textContent = "Google sign-in could not load. Check your connection and reload."; };
  script.onload = () => {
    const accounts = window.google.accounts.id;
    accounts.initialize({
      client_id: config.clientId,
      callback: async ({ credential }) => {
        status.textContent = "Signing in…";
        try {
          const response = await fetch("/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Table-Login": "google" },
            body: JSON.stringify({ credential }),
          });
          if (response.ok) return location.reload();
          if (response.status === 403) {
            status.textContent = "That account isn't on the guest list. Check with your judge.";
            return;
          }
        } catch { /* Show the retry message below. */ }
        status.textContent = "Google sign-in failed. Please try again.";
      },
    });
    accounts.renderButton(document.querySelector("#google-button"), { theme: "outline", size: "large" });
  };
  document.head.append(script);
}
setup().catch(() => console.warn("Sign-in settings unavailable"));
