/**
 * WebSocket client: presence + server-authoritative dice.
 */

export function connectTableSocket({
  displayName,
  onPresence,
  onRoll,
  onCharacter,
  onNote,
  onShop,
  onWhiteboard,
  onSuggestion,
  onRingPuzzle,
  onDeathLog,
  onWelcome,
  onStatus,
}) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${proto}//${location.host}/ws`;
  let socket = null;
  let selfId = null;
  let heartbeatTimer = 0;
  let closedOnPurpose = false;

  function setStatus(text, kind = "") {
    onStatus?.(text, kind);
  }

  function send(payload) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  function handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    switch (msg.type) {
      case "welcome":
        selfId = msg.selfId ?? selfId;
        onWelcome?.({ selfId, people: msg.people ?? [], recentRolls: msg.recentRolls ?? [] });
        onPresence?.(msg.people ?? [], selfId);
        if (msg.recentRolls) {
          for (const roll of [...msg.recentRolls].reverse()) {
            onRoll?.(roll, { historic: true });
          }
        }
        setStatus("Connected to table", "ok");
        break;
      case "hello.ok":
        selfId = msg.selfId ?? selfId;
        onPresence?.(msg.people ?? [], selfId);
        setStatus("Connected to table", "ok");
        break;
      case "presence":
      case "presence.join":
      case "presence.leave":
      case "presence.rename":
        onPresence?.(msg.people ?? [], selfId);
        break;
      case "roll":
        onRoll?.(msg, { historic: false });
        break;
      case "character.created":
      case "character.updated":
      case "character.deleted":
      case "offer.updated":
        onCharacter?.(msg);
        break;
      case "note.created":
      case "note.updated":
      case "note.deleted":
        onNote?.(msg);
        break;
      case "shop.created":
      case "shop.updated":
      case "shop.deleted":
        onShop?.(msg);
        break;
      case "whiteboard.created":
      case "whiteboard.updated":
      case "whiteboard.deleted":
        onWhiteboard?.(msg);
        break;
      case "suggestion.created":
      case "suggestion.updated":
      case "suggestion.deleted":
      case "suggestion.cleared":
        onSuggestion?.(msg);
        break;
      case "ringPuzzle.updated":
        onRingPuzzle?.(msg);
        break;
      case "deathlog.updated":
      case "deathlog.removed":
        onDeathLog?.(msg);
        break;
      case "error":
        setStatus(`Table error: ${msg.error ?? "unknown"}`, "err");
        break;
      default:
        break;
    }
  }

  function connect() {
    closedOnPurpose = false;
    setStatus("Connecting…");
    socket = new WebSocket(url);
    socket.addEventListener("open", () => {
      send({ type: "hello", displayName: displayName() });
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = window.setInterval(() => {
        send({ type: "heartbeat" });
      }, 20_000);
    });
    socket.addEventListener("message", (event) => handleMessage(String(event.data)));
    socket.addEventListener("close", () => {
      window.clearInterval(heartbeatTimer);
      if (!closedOnPurpose) {
        setStatus("Disconnected — retrying…", "err");
        window.setTimeout(connect, 1500);
      } else {
        setStatus("Left the table");
      }
    });
    socket.addEventListener("error", () => {
      setStatus("WebSocket error", "err");
    });
  }

  connect();

  return {
    rename(name) {
      send({ type: "rename", displayName: name });
    },
    roll(formula, context) {
      send({ type: "roll", formula, context });
    },
    close() {
      closedOnPurpose = true;
      window.clearInterval(heartbeatTimer);
      socket?.close();
    },
    getSelfId() {
      return selfId;
    },
  };
}
