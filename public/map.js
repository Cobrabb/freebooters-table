const standalone = !document.querySelector("#table-surface");
const dialog = document.createElement(standalone ? "dialog" : "div");
dialog.id = "world-map";
dialog.setAttribute("aria-label", "World map");
dialog.innerHTML = `
  <header><strong>Map</strong><button class="ghost-btn" aria-label="Close map">Close ×</button></header>
  <div class="map-layout">
    <div class="atlas">
      <div class="viewport"><svg aria-hidden="true"></svg></div>
      <div class="navigation">
        <button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button>
        <button>Recenter</button>
      </div>
    </div>
    <aside>
      <p role="status"></p>
      <section hidden>
        <h2><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label="Visited">
          <title>Visited</title><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
          <span></span><button class="rename" type="button" aria-label="Rename location" title="Rename location">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4"/>
            </svg>
          </button><span class="place-type"></span><span class="name-editor" hidden>
            <input aria-label="Location name" maxlength="60" aria-describedby="name-help">
            <button type="button" aria-label="Save location name" title="Save (Enter)">✓</button>
            <button type="button" aria-label="Cancel rename" title="Cancel (Esc)">×</button>
          </span></h2>
        <small id="name-help" role="alert" hidden></small>
        <div class="tags"></div>
        <p class="description"></p>
        <div class="fallen" hidden>
          <h3>Fallen here</h3>
          <ul></ul>
          <small></small>
        </div>
        <label for="map-notes">Shared notes</label>
        <textarea id="map-notes" maxlength="20000" rows="6"></textarea>
        <button class="save">Save notes</button>
        <button class="reload" hidden>Reload latest</button>
        <p aria-live="polite"></p>
      </section>
    </aside>
  </div>`;
const find = selector => dialog.querySelector(selector);
const viewport = find(".viewport");
const svg = find(".viewport svg");
const notes = find("textarea");
const save = find(".save");
const reload = find(".reload");
const message = find("[aria-live]");
const status = find("[role=status]");
let selected, revision, saved, polling, generation = 0;
let markers = [];
let renderer;

async function request(path, options) {
  const res = await fetch("/api/map" + path, options);
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}

function canLeave() {
  if (nameInput.disabled) return false;
  return !selected || (!notes.readOnly && (notes.value === saved ||
    confirm("Discard your unsaved map notes?")));
}
let opened = false;
if (standalone) {
  document.body.append(dialog);
  dialog.oncancel = event => { if (!canLeave()) event.preventDefault(); };
  find("header button").onclick = () => { if (canLeave()) dialog.close(); };
  dialog.onclose = resetMap;
  document.querySelector("#open-map")?.addEventListener("click", () => {
    dialog.showModal();
    loadMap();
  });
} else {
  find("header").remove();
}

export function mountMap(surface) {
  if (dialog.parentNode !== surface) surface.replaceChildren(dialog);
  if (!opened) loadMap();
  else if (pendingCenter) recenter();
  else project();
}

export function closeMap() {
  if (!canLeave()) return false;
  resetMap();
  return true;
}

function resetMap() {
  endRename();
  opened = false;
  generation++;
  clearInterval(polling);
  selected = null;
  notes.value = "";
}

function accept(note) {
  revision = note.revision;
  saved = notes.value = note.body;
  notes.disabled = false;
  reload.hidden = save.disabled = true;
}
function showFallen(fallen) {
  const panel = find(".fallen");
  panel.hidden = !fallen?.entries.length;
  if (panel.hidden) return;
  panel.querySelector("ul").replaceChildren(...fallen.entries.map(pc => {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = pc.name || "Unnamed Freebooter";
    const details = [pc.class, pc.level != null ? "Lv " + pc.level : ""].filter(Boolean).join(" · ");
    item.append(name, details ? " — " + details : "");
    return item;
  }));
  panel.querySelector("small").textContent = fallen.more ? "And " + fallen.more + " more..." : "";
}
async function refresh() {
  const token = generation;
  if (!selected || notes.readOnly) return;
  try {
    const note = await request("/notes?id=" + selected.id);
    if (token !== generation || notes.readOnly || note.revision < revision) return;
    showFallen(note.fallen);
    if (selected.alias !== note.alias && !rename.disabled) displayName(selected, note.alias);
    if (note.revision !== revision && notes.value !== saved) {
      message.textContent = "Another player saved changes. Copy your edits before reloading.";
      reload.hidden = false;
      save.disabled = true;
    } else if (note.revision !== revision) {
      accept(note);
      message.textContent = "";
    }
  } catch {
    if (token === generation) message.textContent = "Cannot refresh notes. Retrying…";
  }
}
notes.oninput = () => {
  save.disabled = !reload.hidden || notes.value === saved;
  if (reload.hidden) message.textContent = save.disabled ? "" : "Unsaved changes";
};
save.onclick = async () => {
  notes.readOnly = save.disabled = true;
  message.textContent = "Saving…";
  try {
    accept(await request("/notes", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selected.id, body: notes.value, revision }),
    }));
    message.textContent = "Saved";
  } catch (error) {
    if (error.message === "409") {
      reload.hidden = false;
      message.textContent = "Notes changed. Copy your edits before reloading.";
    } else {
      save.disabled = false;
      message.textContent = "Save failed. Please try again.";
    }
  } finally {
    notes.readOnly = false;
  }
};
reload.onclick = () => select(selected, true);

const rename = find(".rename");
const editor = find(".name-editor");
const nameInput = find(".name-editor input");
const nameHelp = find("#name-help");
const [saveName, cancelName] = editor.querySelectorAll("button");
let previousName;

function endRename() {
  editor.hidden = nameHelp.hidden = true;
  find("h2 span").hidden = rename.hidden = find(".place-type").hidden = false;
}
function displayName(place, alias) {
  for (const { place: p, button } of markers) {
    if (p.id !== place.id) continue;
    p.alias = alias;
    button.title = alias || p.name;
    button.setAttribute("aria-label", button.title);
  }
  if (selected?.id !== place.id) return;
  const label = alias || place.name;
  find("h2 span").textContent = label;
  find(".place-type").textContent = label === place.type ? "" : " (" + place.type + ")";
}
rename.onclick = () => {
  previousName = selected.alias;
  nameInput.value = previousName || selected.name;
  find("h2 span").hidden = rename.hidden = find(".place-type").hidden = true;
  editor.hidden = nameHelp.hidden = false;
  nameHelp.textContent = "Up to 60 characters. Clear to restore the published name.";
  nameInput.focus();
  nameInput.select();
};
cancelName.onclick = () => {
  endRename();
  rename.focus();
};
editor.onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === "Escape" || (event.key === "Enter" && event.target === nameInput)) {
    event.preventDefault();
    event.stopPropagation();
    (event.key === "Escape" ? cancelName : saveName).click();
  }
};
saveName.onclick = async () => {
  const place = selected;
  const alias = nameInput.value.trim();
  if (alias === (previousName || place.name) || (!alias && !previousName)) return cancelName.click();
  if (alias.length > 60) {
    nameHelp.textContent = "Use 60 characters or fewer.";
    return;
  }
  nameInput.disabled = saveName.disabled = cancelName.disabled = rename.disabled = true;
  try {
    const result = await request("/name", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: place.id, alias, previous: previousName }),
    });
    displayName(place, result.alias);
    endRename();
  } catch (error) {
    nameHelp.textContent = error.message === "409"
      ? "Someone renamed this place. Cancel to see the latest name."
      : "Could not save the name. Try again.";
  } finally {
    nameInput.disabled = saveName.disabled = cancelName.disabled = rename.disabled = false;
    if (editor.hidden) rename.focus();
    else {
      nameInput.focus();
      refresh();
    }
  }
};

function select(p, force = false) {
  if ((!force && selected === p) || !canLeave()) return;
  endRename();
  generation++;
  selected = p;
  for (const marker of markers) marker.button.setAttribute("aria-pressed", String(marker.place === p));
  find("section").hidden = !p;
  if (!p) return;
  displayName(p, p.alias);
  find("h2 svg").style.display = p.status === "visited" ? "" : "none";
  find(".tags").replaceChildren(...p.tags.map(tag => {
    const span = document.createElement("span");
    span.textContent = tag;
    return span;
  }));
  find(".description").textContent = p.description;
  showFallen(null);
  notes.disabled = save.disabled = reload.hidden = true;
  notes.value = saved = "";
  revision = -1;
  message.textContent = "Loading notes…";
  refresh();
}

function draw(e, pen) {
  const { x, y, width: w, height: h } = e;
  const opts = { stroke: e.strokeColor, strokeWidth: e.strokeWidth, seed: e.seed,
    roughness: e.roughness, fill: e.backgroundColor, fillStyle: e.fillStyle };
  let shape;
  switch (e.type) {
    case "rectangle": shape = pen.rectangle(0, 0, w, h, opts); break;
    case "ellipse": shape = pen.ellipse(w/2, h/2, w, h, opts); break;
    case "diamond": shape = pen.polygon([[w/2,0],[w,h/2],[w/2,h],[0,h/2]], opts); break;
    case "text":
      shape = document.createElementNS(svg.namespaceURI, "text");
      shape.textContent = e.text;
      shape.setAttribute("font-size", e.fontSize);
      shape.setAttribute("fill", e.strokeColor);
      shape.setAttribute("dominant-baseline", "hanging");
      break;
    default:
      if (!e.points?.length) return;
      if (e.type === "freedraw") {
        // Open pen strokes can retain an unused fill color in Excalidraw.
        shape = document.createElementNS(svg.namespaceURI, "path");
        shape.setAttribute("d", "M" + e.points.join(" L"));
        shape.setAttribute("fill", Math.hypot(...e.points.at(-1)) < 8 ? opts.fill : "none");
        shape.setAttribute("stroke", opts.stroke);
        shape.setAttribute("stroke-width", opts.strokeWidth);
        shape.setAttribute("stroke-linecap", "round");
        shape.setAttribute("stroke-linejoin", "round");
      } else {
        shape = pen.path("M" + e.points.join(" L"), opts);
      }
  }
  shape.setAttribute("opacity", e.opacity / 100);
  shape.setAttribute("transform", `translate(${x} ${y}) rotate(${e.angle*180/Math.PI} ${w/2} ${h/2})`);
  svg.append(shape);
}

async function loadMap() {
  opened = true;
  const token = ++generation;
  find("section").hidden = true;
  status.textContent = "Loading map…";
  svg.replaceChildren();
  for (const marker of markers) marker.button.remove();
  markers = [];
  try {
    renderer ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/rough.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    const [map] = await Promise.all([request(""), renderer]);
    if (generation !== token) return;
    if (!map) {
      status.textContent = "No map published yet.";
      return;
    }
    viewport.style.background = map.background;
    const pen = window.rough.svg(svg);
    for (const e of map.elements) draw(e, pen);
    markers = map.places.map(place => {
      const button = document.createElement("button");
      button.title = place.alias || place.name;
      button.setAttribute("aria-label", button.title);
      button.onclick = () => select(place);
      viewport.append(button);
      return { place, button };
    });
    status.textContent = markers.length ? "" : "No published locations.";
    select(map.places.find(p => p.id === map.initialId) ?? map.places[0]);
    recenter();
    polling = setInterval(() => { if (dialog.isConnected) refresh(); }, 5000);
  } catch {
    renderer = null;
    status.textContent = "Could not load the map. Close and reopen to retry.";
  }
}

// Camera center is in drawing units. Both the SVG and hit areas use this projection.
let cx = 0, cy = 0, scale = 1, pendingCenter = false;
function project() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h) return;
  svg.setAttribute("viewBox", [cx-w/(2*scale), cy-h/(2*scale), w/scale, h/scale].join(" "));
  for (const { place: p, button } of markers) {
    Object.assign(button.style, {
      left: w/2 + (p.x + p.width/2 - cx)*scale + "px",
      top: h/2 + (p.y + p.height/2 - cy)*scale + "px",
      width: Math.max(28, p.width*scale) + "px",
      height: Math.max(28, p.height*scale) + "px",
      rotate: p.angle + "rad",
    });
  }
}
function recenter() {
  pendingCenter = !viewport.clientWidth || !viewport.clientHeight;
  if (pendingCenter) return;
  const p = selected ?? svg.getBBox();
  cx = p.x + p.width/2;
  cy = p.y + p.height/2;
  scale = selected ? Math.min(1.4, viewport.clientWidth/650, viewport.clientHeight/460)
    : Math.min(viewport.clientWidth/(p.width || 1), viewport.clientHeight/(p.height || 1));
  project();
}
function zoom(factor, dx = 0, dy = 0) {
  const next = Math.max(.05, Math.min(10, scale*factor));
  cx += dx*(1/scale - 1/next);
  cy += dy*(1/scale - 1/next);
  scale = next;
  project();
}
const controls = dialog.querySelectorAll(".navigation button");
controls[0].onclick = () => zoom(1.4);
controls[1].onclick = () => zoom(1/1.4);
controls[2].onclick = recenter;
new ResizeObserver(project).observe(viewport);
viewport.onwheel = event => {
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  zoom(Math.exp(-Math.sign(event.deltaY)*.16),
    event.clientX-rect.left-rect.width/2, event.clientY-rect.top-rect.height/2);
};
let drag, moved;
viewport.onpointerdown = event => {
  if (event.button !== 0 || !event.isPrimary) return;
  event.target.setPointerCapture(event.pointerId);
  moved = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, cx, cy };
};
viewport.onpointermove = event => {
  if (event.pointerId !== drag?.id) return;
  const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
  if (!moved && Math.hypot(dx,dy) < 4) return;
  moved = true;
  cx = drag.cx - dx/scale;
  cy = drag.cy - dy/scale;
  project();
};
viewport.onlostpointercapture = () => { drag = null; };
viewport.addEventListener("click", event => {
  if (moved && event.detail) event.stopPropagation();
}, true);
