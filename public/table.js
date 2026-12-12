/**
 * Local table-shell state: personal tabs + stub presence.
 * Realtime presence/dice and real sheets land in later slices.
 */

const SAMPLE_DOCS = [
  {
    id: "sample-fighter",
    title: "Sample Fighter",
    body: "Placeholder character document. Real Freebooters sheets arrive in the sheet-adapt slice. Only this document sits on your personal table while its tab is active.",
  },
  {
    id: "sample-thief",
    title: "Sample Thief",
    body: "Another placeholder sheet for tab switching. Closing the tab removes it from your view only.",
  },
  {
    id: "sample-notes",
    title: "Table Notes",
    body: "A stub “document” so you can exercise the tab budget on smaller screens. Max open tabs scales with viewport width.",
  },
  {
    id: "sample-cleric",
    title: "Sample Cleric",
    body: "Extra stub for wide screens. Peeping real party sheets is not wired yet.",
  },
  {
    id: "sample-mu",
    title: "Sample Magic-User",
    body: "Wide-desktop filler document for the tab limit.",
  },
  {
    id: "sample-hireling",
    title: "Hireling Scrap",
    body: "Yet another stub document for stress-testing the tab chrome.",
  },
];

function tabCapacity(width = window.innerWidth) {
  // Scales with screen size: phone → few tabs; wide desktop → more.
  if (width < 480) return 2;
  if (width < 720) return 3;
  if (width < 1100) return 5;
  if (width < 1400) return 7;
  return 9;
}

export function createTableShell({
  root,
  getDisplayName,
  onDisplayNameChange,
}) {
  const presenceList = root.querySelector("#presence-list");
  const tabList = root.querySelector("#tab-list");
  const tabBudget = root.querySelector("#tab-budget");
  const openBtn = root.querySelector("#open-doc");
  const surfaceEmpty = root.querySelector("#surface-empty");
  const surfaceDoc = root.querySelector("#surface-doc");

  /** @type {{ id: string; title: string; body: string }[]} */
  let openTabs = [];
  /** @type {string | null} */
  let activeId = null;
  let nextSample = 0;

  function stubPresence() {
    const you = getDisplayName();
    return [
      { id: "you", name: you, detail: "you · local", you: true },
      { id: "a", name: "Mara", detail: "stub · awaiting realtime", you: false },
      { id: "b", name: "Owen", detail: "stub · awaiting realtime", you: false },
    ];
  }

  function renderPresence() {
    const people = stubPresence();
    presenceList.replaceChildren(
      ...people.map((p) => {
        const li = document.createElement("li");
        if (p.you) li.classList.add("you");
        li.innerHTML = `<span class="presence-dot" aria-hidden="true"></span>
          <span class="presence-meta"><strong></strong><span></span></span>`;
        li.querySelector("strong").textContent = p.name;
        li.querySelector(".presence-meta span").textContent = p.detail;
        return li;
      }),
    );
  }

  function renderTabs() {
    const max = tabCapacity();
    tabBudget.textContent = `${openTabs.length} / ${max} tabs`;
    openBtn.disabled = openTabs.length >= max;

    tabList.replaceChildren(
      ...openTabs.map((doc) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "tab";
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(doc.id === activeId));
        tab.dataset.id = doc.id;

        const label = document.createElement("span");
        label.textContent = doc.title;
        tab.append(label);

        const close = document.createElement("button");
        close.type = "button";
        close.className = "tab-close";
        close.setAttribute("aria-label", `Close ${doc.title}`);
        close.textContent = "×";
        close.addEventListener("click", (event) => {
          event.stopPropagation();
          closeTab(doc.id);
        });
        tab.append(close);

        tab.addEventListener("click", () => activateTab(doc.id));
        return tab;
      }),
    );

    renderSurface();
  }

  function renderSurface() {
    const doc = openTabs.find((t) => t.id === activeId) ?? null;
    if (!doc) {
      surfaceEmpty.hidden = false;
      surfaceDoc.hidden = true;
      surfaceDoc.replaceChildren();
      return;
    }

    surfaceEmpty.hidden = true;
    surfaceDoc.hidden = false;
    // Restart enter motion when switching documents.
    surfaceDoc.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = doc.title;
    const body = document.createElement("p");
    body.textContent = doc.body;
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent =
      "Personal view only — other browsers do not auto-peep this document.";
    surfaceDoc.append(heading, body, note);
    // Force reflow so CSS animation replays.
    void surfaceDoc.offsetWidth;
    surfaceDoc.style.animation = "none";
    void surfaceDoc.offsetWidth;
    surfaceDoc.style.animation = "";
  }

  function activateTab(id) {
    if (!openTabs.some((t) => t.id === id)) return;
    activeId = id;
    renderTabs();
  }

  function closeTab(id) {
    const idx = openTabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    openTabs = openTabs.filter((t) => t.id !== id);
    if (activeId === id) {
      activeId = openTabs[Math.max(0, idx - 1)]?.id ?? null;
    }
    renderTabs();
  }

  function openSampleDoc() {
    const max = tabCapacity();
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width`;
      return;
    }
    const sample = SAMPLE_DOCS[nextSample % SAMPLE_DOCS.length];
    nextSample += 1;
    const id = `${sample.id}-${Date.now()}`;
    const doc = { id, title: sample.title, body: sample.body };
    openTabs = [...openTabs, doc];
    activeId = id;
    renderTabs();
  }

  function enforceCapacity() {
    const max = tabCapacity();
    if (openTabs.length <= max) {
      renderTabs();
      return;
    }
    // Prefer keeping the active tab + most recently opened others.
    const active = openTabs.find((t) => t.id === activeId) ?? null;
    const others = openTabs.filter((t) => t.id !== activeId);
    const room = Math.max(0, max - (active ? 1 : 0));
    const keptOthers = others.slice(-room);
    openTabs = active ? [...keptOthers, active] : keptOthers;
    if (!openTabs.some((t) => t.id === activeId)) {
      activeId = openTabs.at(-1)?.id ?? null;
    }
    renderTabs();
  }

  openBtn.addEventListener("click", openSampleDoc);

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(enforceCapacity, 120);
  });

  return {
    mount() {
      renderPresence();
      renderTabs();
    },
    refreshPresence() {
      renderPresence();
    },
    setDisplayName(name) {
      onDisplayNameChange?.(name);
      renderPresence();
    },
  };
}

export { tabCapacity };
