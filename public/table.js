/**
 * Table shell: personal tabs, live presence, dice layer + roll feed.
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

const POLYHEDRAL = [4, 6, 8, 10, 12, 20, 100];

function tabCapacity(width = window.innerWidth) {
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
  onRollRequest,
}) {
  const presenceList = root.querySelector("#presence-list");
  const presenceNote = root.querySelector("#presence-note");
  const tabList = root.querySelector("#tab-list");
  const tabBudget = root.querySelector("#tab-budget");
  const openBtn = root.querySelector("#open-doc");
  const surfaceEmpty = root.querySelector("#surface-empty");
  const surfaceDoc = root.querySelector("#surface-doc");
  const diceLayer = root.querySelector("#dice-layer");
  const rollFeed = root.querySelector("#roll-feed");
  const diceTray = root.querySelector("#dice-tray");

  /** @type {{ id: string; title: string; body: string }[]} */
  let openTabs = [];
  /** @type {string | null} */
  let activeId = null;
  let nextSample = 0;
  /** @type {{ id: string; name: string; detail: string; you: boolean }[]} */
  let people = [];
  /** @type {string | null} */
  let selfId = null;

  function renderPresence() {
    if (presenceNote) {
      presenceNote.textContent =
        people.length === 0
          ? "Connecting to the table…"
          : "Live presence — join, leave, and rename sync over WebSocket.";
    }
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

  function setPresence(list, myId) {
    selfId = myId ?? selfId;
    people = (list ?? []).map((p) => ({
      id: p.id,
      name: p.displayName || "Player",
      detail: p.id === selfId ? "you" : "at the table",
      you: p.id === selfId,
    }));
    if (people.length === 0) {
      people = [
        {
          id: "local",
          name: getDisplayName(),
          detail: "you · connecting",
          you: true,
        },
      ];
    }
    renderPresence();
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
    surfaceDoc.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = doc.title;
    const body = document.createElement("p");
    body.textContent = doc.body;
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent =
      "Personal view only — dice still land on top for everyone.";
    surfaceDoc.append(heading, body, note);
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
    openTabs = [...openTabs, { id, title: sample.title, body: sample.body }];
    activeId = id;
    renderTabs();
  }

  function enforceCapacity() {
    const max = tabCapacity();
    if (openTabs.length <= max) {
      renderTabs();
      return;
    }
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

  function landDice(roll) {
    if (!diceLayer) return;
    const cluster = document.createElement("div");
    cluster.className = "dice-cluster";
    const left = 12 + Math.random() * 55;
    const top = 18 + Math.random() * 45;
    cluster.style.left = `${left}%`;
    cluster.style.top = `${top}%`;

    const label = document.createElement("div");
    label.className = "dice-cluster-label";
    label.textContent = `${roll.roller} · ${roll.formula}`;
    cluster.append(label);

    for (const value of roll.results) {
      const die = document.createElement("span");
      die.className = "die";
      die.textContent = String(value);
      cluster.append(die);
    }

    const total = document.createElement("div");
    total.className = "dice-total";
    total.textContent = `= ${roll.total}`;
    cluster.append(total);

    diceLayer.append(cluster);
    window.setTimeout(() => {
      cluster.classList.add("fade");
      window.setTimeout(() => cluster.remove(), 700);
    }, 8000);
  }

  function prependFeed(roll) {
    if (!rollFeed) return;
    const li = document.createElement("li");
    const when = new Date(roll.timestamp || Date.now()).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    li.innerHTML = `<strong></strong> <span class="formula"></span> <span class="results"></span> <span class="when"></span>`;
    li.querySelector("strong").textContent = roll.roller;
    li.querySelector(".formula").textContent = roll.formula;
    li.querySelector(".results").textContent =
      `[${(roll.results || []).join(", ")}] = ${roll.total}`;
    li.querySelector(".when").textContent = when;
    rollFeed.prepend(li);
    while (rollFeed.children.length > 20) {
      rollFeed.lastElementChild?.remove();
    }
  }

  function handleRoll(roll, { historic = false } = {}) {
    prependFeed(roll);
    if (!historic) landDice(roll);
  }

  function buildDiceTray() {
    if (!diceTray) return;
    diceTray.replaceChildren();
    for (const sides of POLYHEDRAL) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "die-btn";
      btn.textContent = `d${sides}`;
      btn.addEventListener("click", () => onRollRequest?.(`1d${sides}`));
      diceTray.append(btn);
    }
    const twoD6 = document.createElement("button");
    twoD6.type = "button";
    twoD6.className = "die-btn die-btn-wide";
    twoD6.textContent = "2d6";
    twoD6.addEventListener("click", () => onRollRequest?.("2d6"));
    diceTray.append(twoD6);
  }

  openBtn.addEventListener("click", openSampleDoc);

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(enforceCapacity, 120);
  });

  return {
    mount() {
      buildDiceTray();
      setPresence([], null);
      renderTabs();
    },
    setPresence,
    handleRoll,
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
