/**
 * One-off ring puzzle page. Drawing only; moves are calculated on the server.
 */
import { connectTableSocket } from "./realtime.js";

const N = 5, CENTER = 6, EXIT = 7, BONUS = 1 << 21;
const mod = (n) => (n + 8) % 8;
const compass = ["", "", "E", "", "", "", "W", ""];
const names = ["Outer ring", "Second ring", "Third ring", "Fourth ring", "Inner ring"];
const turnText = (t) => Math.abs(t) * 45 + "° " + (t > 0 ? "CW" : "CCW");
const ACTIONS = ["in", "out", "cw", "ccw"];
const getR = (k) => (k >> 18) & 7;
const getA = (k) => (k >> 15) & 7;
const getRot = (k, i) => (k >> (3 * i)) & 7;
const state = (k) => ({
  r: getR(k),
  a: getA(k),
  rot: Array.from({ length: N }, (_, i) => getRot(k, i)),
  bonus: !!(k & BONUS),
});

function prepare(layout) {
  const masks = layout.p.map((p) => p.reduce((m, a) => m | (1 << a), 0));
  return {
    ...layout,
    masks: masks.map((m) =>
      Array.from({ length: 8 }, (_, n) => ((m << n) | (m >> (8 - n))) & 255),
    ),
  };
}

function safe(c, k, r, a) {
  return !!(c.masks[r - 1][getRot(k, r - 1)] & (1 << a));
}

const $ = (id) => document.getElementById(id);
let c = prepare({ p: [[4], [0, 2, 5, 7], [0, 2, 3, 6], [3, 5, 6, 7], [5]], t: [-2, -2, -1, 2, 3] });
let k = 4 << 15;
let freeNorth = true;
let busy = false;
let revision = 0;
let playerId = "";
let lockedPlayerId = null;
let isJudge = false;
let available = { in: true, out: false, cw: false, ccw: false };
let done = false;
let lastApplied = null;

const canvas = $("board");
const ctx = canvas.getContext("2d");
const C = 400, R = [280, 224, 168, 112, 56], symbols = ["☉", "◇", "✦", "✧", "☾"];
const ringColor = ["#8b7661", "#777f76", "#8d795e", "#79776a", "#9b815e"];
const ringLight = ["#bba48a", "#a8b1a4", "#c3a87c", "#b8b1a0", "#d2b687"];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const angle = (a) => (a * Math.PI) / 4 - Math.PI / 2;
const xy = (r, a) => [C + r * Math.cos(angle(a)), C + r * Math.sin(angle(a))];
const radius = (r) => (r === 0 || r === EXIT ? 350 : r === CENTER ? 0 : R[r - 1]);
const point = (q) => xy(radius(q.r), q.a);

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function circle(x, y, r, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
function line(x, y, x2, y2, color, w = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}
function text(t, x, y, size, color, weight = "normal", font = "Georgia") {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t, x, y);
}
function rect(x, y, w, h, r, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

const bg = document.createElement("canvas");
bg.width = bg.height = 800;
function makeBackground() {
  const b = bg.getContext("2d");
  const rand = rng(173);
  const gr = b.createRadialGradient(400, 400, 30, 400, 400, 398);
  gr.addColorStop(0, "#22251f");
  gr.addColorStop(0.84, "#31332a");
  gr.addColorStop(1, "#141a15");
  b.beginPath();
  b.arc(C, C, 384, 0, Math.PI * 2);
  b.fillStyle = gr;
  b.fill();
  b.save();
  b.clip();
  for (let i = 0; i < 21000; i++) {
    const x = rand() * 800, y = rand() * 800;
    b.fillStyle = rand() < 0.5 ? "#100f1121" : "#deceb516";
    b.fillRect(x, y, rand() * 2.8 + 0.3, rand() * 2 + 0.3);
  }
  for (let i = 0; i < 24; i++) {
    b.save();
    b.translate(C, C);
    b.rotate((i * Math.PI) / 12);
    b.strokeStyle = "#191d17";
    b.lineWidth = 3;
    b.beginPath();
    b.moveTo(0, -333);
    b.lineTo(0, -390);
    b.stroke();
    b.restore();
  }
  b.restore();
}
makeBackground();

function sector(r, width, col, edge) {
  ctx.beginPath();
  ctx.arc(C, C, r + width / 2, 0, Math.PI * 2);
  ctx.arc(C, C, r - width / 2, Math.PI * 2, 0, true);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  circle(C, C, r + width / 2, null, edge, 2);
  circle(C, C, r - width / 2, null, edge, 2);
}

function ring(i, rot, active) {
  const r = R[i], w = i === 4 ? 32 : 39;
  ctx.save();
  ctx.translate(C, C);
  ctx.rotate((rot * Math.PI) / 4);
  ctx.translate(-C, -C);
  sector(r, w + 5, "#10130f", "#0a0e0b");
  sector(r, w, active ? "#77432a" : ringColor[i], "#342f27");
  if (active) {
    sector(r, w - 8, "#a34120", "#e7893c");
    circle(C, C, r, null, "#e86b29", 3);
    const rand = rng(22 + i * 17);
    for (let j = 0; j < Math.floor(r / 3.8); j++) {
      const a = (j * 2 * Math.PI) / Math.floor(r / 3.8), h = 9 + rand() * 10;
      ctx.save();
      ctx.translate(C, C);
      ctx.rotate(a);
      ctx.translate(0, -r);
      ctx.beginPath();
      ctx.moveTo(-4, 9);
      ctx.quadraticCurveTo(-8, 3, -3, -h * 0.65);
      ctx.quadraticCurveTo(1, -3, 3, -h);
      ctx.quadraticCurveTo(9, -1, 5, 9);
      ctx.closePath();
      ctx.fillStyle = j % 3 === 0 ? "#ffd083" : j % 3 === 1 ? "#ee7f31" : "#ffad51";
      ctx.fill();
      ctx.restore();
    }
  }
  circle(C, C, r + w / 2 - 2, null, active ? "#d798565d" : "#d6c4a65c", 1.3);
  circle(C, C, r - w / 2 + 2, null, "#171b177c", 2);
  for (let j = 0; j < 24; j++) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((j * Math.PI) / 12);
    line(0, -r - w / 2, 0, -r - w / 2 + 5, "#34291e", 2);
    ctx.restore();
  }
  const random = rng(573 + i * 31);
  for (let j = 0; j < 90; j++) {
    const a = random() * Math.PI * 2,
      rr = r + (random() - 0.5) * (w - 4),
      x = C + rr * Math.cos(a),
      y = C + rr * Math.sin(a);
    line(x, y, x + random() * 3, y + random() * 2, "#1f191126", 1);
  }
  for (const a of c.p[i]) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((a * Math.PI) / 4);
    ctx.translate(0, -r);
    const w2 = i === 4 ? 30 : i === 3 ? 40 : 48, h = i === 4 ? 30 : 37;
    ctx.shadowColor = "#0c0e09";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    rect(-w2 / 2, -h / 2, w2, h, 4, "#494237", "#171b15", 2);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, ringLight[i]);
    g.addColorStop(0.45, ringColor[i]);
    g.addColorStop(1, "#655e4c");
    rect(-w2 / 2 + 1, -h / 2 + 1, w2 - 2, h - 3, 3, g, "#e4d7bbad", 1.5);
    rect(-w2 / 2 + 5, -h / 2 + 5, w2 - 10, h - 10, 2, null, "#211f1a70", 1);
    text(symbols[i], 0, 0, i === 4 ? 16 : 19, "#f4e7c4");
    ctx.restore();
  }
  ctx.restore();
}

function gate(a, label, active) {
  const [x, y] = xy(345, a);
  ctx.save();
  ctx.translate(x, y);
  rect(-36, -27, 72, 54, 5, "#38352a", "#9b8763", 2);
  rect(-29, -21, 58, 42, 4, active ? "#51452e" : "#536c4d", active ? "#b49a65" : "#b7dc9b", 2);
  if (a === 0) {
    rect(-16, -9, 32, 18, 2, "#93783f", "#edce7e", 1.7);
    rect(-18, -13, 36, 8, 3, "#d3a650", "#f4d991", 1.3);
    line(0, -12, 0, 9, "#42341b", 3);
    circle(0, -2, 3, "#ffdf8d", "#3e321c", 1);
  } else {
    line(-13, 5, 0, -7, "#d5d1ac", 3);
    line(0, -7, 13, 5, "#d5d1ac", 3);
  }
  ctx.restore();
}

function draw(
  q = state(k),
  rot = q.rot,
  token = q.r === EXIT ? xy(350, freeNorth ? 0 : 4) : point(q),
  active = q.r !== EXIT,
) {
  ctx.clearRect(0, 0, 800, 800);
  ctx.drawImage(bg, 0, 0);
  circle(C, C, 382, null, "#6d6045", 2);
  circle(C, C, 375, null, "#ad967043", 2);
  circle(C, C, 323, null, "#8a765063", 3);
  circle(C, C, 316, null, "#171b15", 3);
  for (let a = 0; a < 8; a++) {
    const [x, y] = xy(312, a), [x2, y2] = xy(25, a);
    ctx.setLineDash([4, 8]);
    line(x, y, x2, y2, "#d3bb7a25", 1.4);
    ctx.setLineDash([]);
  }
  for (let a = 0; a < 8; a++) {
    const label = compass[a];
    if (!label || /N|S/.test(label)) continue;
    const [x, y] = xy(319, a);
    text(label, x, y, 16, "#c6b286");
  }
  for (let i = 0; i < N; i++) ring(i, rot[i], active);
  for (let a = 0; a < 8; a++) {
    for (const r of [308, 252, 196, 140, 84, 30]) {
      const [x, y] = xy(r - 3, a), [x2, y2] = xy(r + 3, a);
      line(x, y, x2, y2, "#ad9a6b80", 1.4);
    }
  }
  circle(C, C, 24, "#242921", "#a08754", 1.5);
  circle(C, C, 20, "#514633", "#b39155", 1.5);
  ctx.save();
  ctx.translate(C, C);
  ctx.rotate(Math.PI / 4);
  rect(-10, -10, 20, 20, 2, q.bonus || !active ? "#363c31" : "#c88c35", q.bonus || !active ? "#6c715e" : "#ffe4a1", 1.5);
  ctx.restore();
  if (!q.bonus && active) text("✦", C, C, 24, "#fff0c4");
  gate(0, "", active);
  gate(4, "", active);
  const [x, y] = token;
  ctx.save();
  ctx.shadowColor = "#7cdcae";
  ctx.shadowBlur = 12;
  circle(x, y, 12, "#83c6a1", "#e7f9d9", 2.5);
  ctx.shadowBlur = 0;
  circle(x, y, 5, "#264e43", "#b5e1c0", 1);
  ctx.restore();
}

function drawRotations() {
  const root = $("rotations");
  if (!root) return;
  root.replaceChildren();
  c.t.forEach((t, i) => {
    const row = document.createElement("div");
    row.className = "rot-row";
    const rune = document.createElement("span");
    rune.className = "rune";
    rune.textContent = symbols[i];
    const name = document.createElement("b");
    name.textContent = names[i];
    const angleEl = document.createElement("span");
    angleEl.className = "angle";
    angleEl.textContent = (t > 0 ? "↻ " : "↺ ") + turnText(t);
    row.append(rune, name, angleEl);
    root.append(row);
  });
}

function canControl() {
  return !lockedPlayerId || lockedPlayerId === playerId;
}

function render() {
  const q = state(k);
  done = q.r === EXIT;
  draw(q);
  $("moveControls").hidden = done;
  $("freeControls").hidden = !done;
  $("freeWalk").disabled = busy || !canControl();
  const lockedOut = !canControl();
  for (const a of ACTIONS) {
    const b = $(a);
    const allowed = lockedPlayerId ? available[a] : a === "in" && available.in;
    b.disabled = busy || lockedOut || !allowed;
  }
  $("gm").hidden = !isJudge;
}

function applyPuzzle(puzzle, { animate = false } = {}) {
  if (!puzzle || puzzle.revision < revision) return;
  if (puzzle.revision === revision && lastApplied === revision) return;
  const prevK = k;
  const prevFree = freeNorth;
  c = prepare(puzzle.layout);
  k = puzzle.k;
  freeNorth = puzzle.freeNorth;
  lockedPlayerId = puzzle.lockedPlayerId;
  available = puzzle.available;
  revision = puzzle.revision;
  drawRotations();
  const action = puzzle.lastAction;
  if (
    animate &&
    lastApplied &&
    lastApplied !== puzzle.revision &&
    action &&
    action !== "reset" &&
    action !== "undo" &&
    action !== "layout" &&
    !reduced.matches
  ) {
    k = prevK;
    freeNorth = prevFree;
    animateTo(prevK, prevFree, puzzle);
  } else {
    busy = false;
    render();
  }
  lastApplied = puzzle.revision;
}

function animateTo(fromK, fromFree, puzzle) {
  busy = true;
  for (const a of ACTIONS) $(a).disabled = true;
  $("freeWalk").disabled = true;
  const action = puzzle.lastAction;
  if (action === "free") {
    const started = performance.now();
    const from = xy(350, fromFree ? 0 : 4);
    const to = xy(350, fromFree ? 4 : 0);
    function frame(now) {
      const u = Math.min(1, (now - started) / 850);
      if (u >= 1) {
        k = puzzle.k;
        freeNorth = puzzle.freeNorth;
        busy = false;
        render();
        return;
      }
      draw(state(fromK), state(fromK).rot, [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u], false);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return;
  }
  const prev = state(fromK);
  const next = state(puzzle.k);
  const radial = action === "in" || action === "out";
  const isRing = radial && next.r >= 1 && next.r <= N;
  const [x, y] = point(prev);
  const arr = xy(radius(next.r), puzzle.lastEntryA ?? next.a);
  const started = performance.now();
  const travel = radial ? 210 : 420;
  const spin = isRing ? 250 + Math.abs(c.t[next.r - 1]) * 140 : 0;
  function frame(now) {
    const elapsed = now - started;
    if (elapsed < travel) {
      const u = elapsed / travel;
      if (radial) {
        draw(prev, prev.rot, [x + (arr[0] - x) * u, y + (arr[1] - y) * u], true);
      } else {
        const d = action === "cw" ? (next.a - prev.a + 8) % 8 : -((prev.a - next.a + 8) % 8);
        draw(prev, prev.rot, xy(radius(prev.r), prev.a + d * u), true);
      }
    } else if (elapsed < travel + spin) {
      const v = (elapsed - travel) / spin, e = v * v * (3 - 2 * v);
      const rots = prev.rot.slice();
      const t = c.t[next.r - 1];
      rots[next.r - 1] += t * e;
      draw(prev, rots, xy(radius(next.r), (puzzle.lastEntryA ?? next.a) + t * e), true);
    } else {
      k = puzzle.k;
      freeNorth = puzzle.freeNorth;
      busy = false;
      render();
      return;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

async function api(path, opts = {}) {
  const res = await fetch(path, { credentials: "same-origin", ...opts });
  if (res.status === 401) {
    location.replace("/");
    throw new Error("unauthorized");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function refresh({ animate = false } = {}) {
  const data = await api("/api/ring-puzzle");
  isJudge = !!data.isJudge;
  if (typeof data.playerId === "string") playerId = data.playerId;
  applyPuzzle(data.puzzle, { animate });
  return data;
}

async function move(action) {
  if (busy || !canControl()) return;
  busy = true;
  render();
  try {
    const data = await api("/api/ring-puzzle/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    isJudge = !!data.isJudge;
    applyPuzzle(data.puzzle, { animate: true });
  } catch {
    busy = false;
    await refresh();
  }
}

for (const a of ACTIONS) $(a).onclick = () => move(a);
$("freeWalk").onclick = () => move("free");

function hideSpoilers() {
  $("hint").textContent = "";
  $("hint").hidden = true;
  $("solution").replaceChildren();
  $("solution").hidden = true;
}

async function loadGm() {
  const data = await api("/api/ring-puzzle/gm");
  $("layout").value = JSON.stringify(data.gm.layout);
  $("undo").disabled = !data.gm.historyLength;
  return data;
}

function showLines(lines, empty) {
  hideSpoilers();
  $("hint").textContent = empty;
  $("hint").hidden = false;
  if (!lines?.length) return;
  for (const lineText of lines) {
    const li = document.createElement("li");
    li.textContent = lineText;
    $("solution").append(li);
  }
  $("solution").hidden = false;
}

async function openGM() {
  if (!isJudge || $("gmDialog").open) return;
  $("gmDialog").hidden = false;
  hideSpoilers();
  $("gmMessage").textContent = "";
  $("loadMessage").textContent = "";
  await loadGm();
  $("gmDialog").showModal();
}

$("gm").onclick = openGM;
$("closeGM").onclick = () => $("gmDialog").close();
$("gmDialog").addEventListener("close", hideSpoilers);
$("hintBtn").onclick = async () => {
  const data = await loadGm();
  hideSpoilers();
  $("hint").textContent = data.gm.hint;
  $("hint").hidden = false;
};
$("currentSolution").onclick = async () => {
  const data = await loadGm();
  showLines(data.gm.currentSolution, data.gm.remaining);
};
$("initialSolution").onclick = async () => {
  const data = await loadGm();
  showLines(data.gm.initialSolution, data.gm.verification);
};
$("bonusSolution").onclick = async () => {
  const data = await loadGm();
  showLines(data.gm.bonusSolution, data.gm.verification);
};
$("hideSpoilers").onclick = hideSpoilers;
$("undo").onclick = async () => {
  await api("/api/ring-puzzle/undo", { method: "POST" });
  await refresh();
  await loadGm();
};
$("reset").onclick = async () => {
  await api("/api/ring-puzzle/reset", { method: "POST" });
  await refresh();
  await loadGm();
};
$("generate").onclick = async () => {
  $("gmMessage").textContent = "";
  try {
    const data = await api("/api/ring-puzzle/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        min: Number($("min").value),
        max: Number($("max").value),
        count: Number($("count").value),
        depth: Number($("depth").value),
      }),
    });
    applyPuzzle(data.puzzle);
    $("gmMessage").textContent = data.message || "";
    await loadGm();
  } catch {
    $("gmMessage").textContent = "";
  }
};
$("default").onclick = async () => {
  const data = await api("/api/ring-puzzle/default", { method: "POST" });
  applyPuzzle(data.puzzle);
  $("gmMessage").textContent = data.message || "";
  await loadGm();
};
$("load").onclick = async () => {
  try {
    const data = await api("/api/ring-puzzle/load", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layout: $("layout").value }),
    });
    applyPuzzle(data.puzzle);
    $("loadMessage").textContent = data.message || "";
    await loadGm();
  } catch {
    $("loadMessage").textContent = "";
  }
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("layout").value);
  } catch {
    $("layout").select();
  }
};

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || $("gmDialog").open) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
  const a = { ArrowUp: "in", ArrowDown: "out", ArrowRight: "cw", ArrowLeft: "ccw" }[e.key];
  if (a) {
    e.preventDefault();
    move(a);
  } else if (e.key.toLowerCase() === "g" && isJudge) {
    e.preventDefault();
    openGM();
  }
});

async function boot() {
  try {
    await refresh();
  } catch {
    location.replace("/");
    return;
  }
  connectTableSocket({
    displayName: () => {
      const match = document.cookie.match(/(?:^|;\s*)ft_display_name=([^;]*)/);
      if (!match) return isJudge ? "Judge" : "Player";
      try {
        const name = decodeURIComponent(match[1]).trim().slice(0, 32);
        return name || (isJudge ? "Judge" : "Player");
      } catch {
        return isJudge ? "Judge" : "Player";
      }
    },
    onRingPuzzle(msg) {
      if (msg.puzzle) applyPuzzle(msg.puzzle, { animate: true });
    },
  });
  window.setInterval(() => {
    refresh({ animate: true }).catch(() => {});
  }, 2000);
}

boot();
void safe;
