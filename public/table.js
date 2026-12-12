/**
 * Table shell: personal tabs, live presence, dice, character peep.
 */

import { renderCharacterSheet } from "./sheet.js";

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
  onCreateCharacter,
  onPeepCharacter,
  onPatchCharacter,
}) {
  const presenceList = root.querySelector("#presence-list");
  const presenceNote = root.querySelector("#presence-note");
  const characterList = root.querySelector("#character-list");
  const tabList = root.querySelector("#tab-list");
  const tabBudget = root.querySelector("#tab-budget");
  const createBtn = root.querySelector("#create-character");
  const surfaceEmpty = root.querySelector("#surface-empty");
  const surfaceDoc = root.querySelector("#surface-doc");
  const diceLayer = root.querySelector("#dice-layer");
  const rollFeed = root.querySelector("#roll-feed");
  const diceTray = root.querySelector("#dice-tray");

  /** @type {{ id: string; title: string; characterId: string; ownedByMe: boolean; character?: any }[]} */
  let openTabs = [];
  /** @type {string | null} */
  let activeId = null;
  /** @type {{ id: string; name: string; detail: string; you: boolean }[]} */
  let people = [];
  /** @type {string | null} */
  let selfId = null;
  /** @type {any[]} */
  let characters = [];
  /** @type {ReturnType<typeof renderCharacterSheet> | null} */
  let sheetView = null;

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

  function renderCharacters() {
    if (!characterList) return;
    characterList.replaceChildren(
      ...characters.map((c) => {
        const li = document.createElement("li");
        li.className = "character-item";
        const meta = document.createElement("div");
        meta.className = "character-meta";
        meta.innerHTML = `<strong></strong><span></span>`;
        meta.querySelector("strong").textContent = c.name;
        meta.querySelector("span").textContent = `Lv ${c.level} ${c.class}${
          c.ownedByMe ? " · yours" : ""
        }`;
        const peep = document.createElement("button");
        peep.type = "button";
        peep.className = "ghost-btn";
        peep.textContent = c.ownedByMe ? "Open" : "Peep";
        peep.addEventListener("click", () => onPeepCharacter?.(c.id));
        li.append(meta, peep);
        return li;
      }),
    );
  }

  function setCharacters(list) {
    characters = list ?? [];
    renderCharacters();
  }

  function renderTabs() {
    const max = tabCapacity();
    tabBudget.textContent = `${openTabs.length} / ${max} tabs`;
    if (createBtn) createBtn.disabled = false;

    tabList.replaceChildren(
      ...openTabs.map((doc) => {
        const tab = document.createElement("div");
        tab.className = "tab";
        tab.setAttribute("role", "tab");
        tab.tabIndex = 0;
        tab.setAttribute("aria-selected", String(doc.id === activeId));
        tab.dataset.id = doc.id;

        const label = document.createElement("button");
        label.type = "button";
        label.className = "tab-label";
        label.textContent = doc.title;
        label.addEventListener("click", () => activateTab(doc.id));

        const close = document.createElement("button");
        close.type = "button";
        close.className = "tab-close";
        close.setAttribute("aria-label", `Close ${doc.title}`);
        close.textContent = "×";
        close.addEventListener("click", (event) => {
          event.stopPropagation();
          closeTab(doc.id);
        });

        tab.append(label, close);
        return tab;
      }),
    );

    renderSurface();
  }

  function renderSurface() {
    const doc = openTabs.find((t) => t.id === activeId) ?? null;
    sheetView?.destroy?.();
    sheetView = null;

    if (!doc || !doc.character) {
      surfaceEmpty.hidden = false;
      surfaceDoc.hidden = true;
      surfaceDoc.replaceChildren();
      return;
    }

    surfaceEmpty.hidden = true;
    surfaceDoc.hidden = false;
    surfaceDoc.replaceChildren();
    sheetView = renderCharacterSheet({
      mount: surfaceDoc,
      character: doc.character,
      readOnly: !doc.ownedByMe,
      onChange(nextDoc) {
        if (!doc.ownedByMe) return;
        doc.character = { ...doc.character, document: nextDoc, name: nextDoc.character_name };
        doc.title = nextDoc.character_name || doc.title;
        renderTabs();
        onPatchCharacter?.(doc.characterId, nextDoc);
      },
    });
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

  async function openCharacterTab(character) {
    const max = tabCapacity();
    const existing = openTabs.find((t) => t.characterId === character.id);
    if (existing) {
      activeId = existing.id;
      existing.character = character;
      existing.title = character.name || existing.title;
      existing.ownedByMe = !!character.ownedByMe;
      renderTabs();
      return;
    }
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
      return;
    }
    const id = `char-${character.id}`;
    openTabs = [
      ...openTabs,
      {
        id,
        title: character.name || "Character",
        characterId: character.id,
        ownedByMe: !!character.ownedByMe,
        character,
      },
    ];
    activeId = id;
    renderTabs();
  }

  function applyCharacterUpdate(character) {
    const tab = openTabs.find((t) => t.characterId === character.id);
    if (!tab) {
      // Roster refresh only.
      const idx = characters.findIndex((c) => c.id === character.id);
      if (idx >= 0) {
        characters[idx] = {
          ...characters[idx],
          name: character.name,
          class: character.class ?? characters[idx].class,
          level: character.level ?? characters[idx].level,
          updatedAt: character.updatedAt,
        };
        renderCharacters();
      }
      return;
    }
    tab.character = {
      ...tab.character,
      ...character,
      ownedByMe: tab.ownedByMe,
      document: character.document ?? tab.character.document,
    };
    tab.title = character.name || tab.title;
    if (tab.id === activeId) renderSurface();
    else renderTabs();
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

  function dieShapeClass(sides) {
    if (POLYHEDRAL.includes(sides)) return `die-d${sides}`;
    return "die-square";
  }

  function facesForRoll(roll) {
    if (Array.isArray(roll.faces) && roll.faces.length > 0) {
      return roll.faces;
    }
    const sidesGuess = Number(
      String(roll.formula || "").match(/d(\d+)/i)?.[1] || 6,
    );
    return (roll.results || []).map((value) => ({
      sides: sidesGuess,
      value,
    }));
  }

  function formatMod(modifier) {
    if (!modifier) return "";
    return modifier > 0 ? ` + ${modifier}` : ` − ${Math.abs(modifier)}`;
  }

  function landDice(roll) {
    if (!diceLayer) return;
    const cluster = document.createElement("div");
    cluster.className = "dice-cluster";
    cluster.style.left = `${12 + Math.random() * 55}%`;
    cluster.style.top = `${18 + Math.random() * 45}%`;

    const label = document.createElement("div");
    label.className = "dice-cluster-label";
    label.textContent = `${roll.roller} · ${roll.formula}`;
    cluster.append(label);

    for (const face of facesForRoll(roll)) {
      const die = document.createElement("span");
      die.className = `die ${dieShapeClass(face.sides)}`;
      die.dataset.sides = String(face.sides);
      die.title = `d${face.sides}`;
      die.textContent = String(face.value);
      cluster.append(die);
    }

    const total = document.createElement("div");
    total.className = "dice-total";
    const mod = Number(roll.modifier) || 0;
    total.textContent = `${formatMod(mod)} = ${roll.total}`.trim();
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
    const mod = Number(roll.modifier) || 0;
    li.querySelector(".results").textContent =
      `[${(roll.results || []).join(", ")}]${formatMod(mod)} = ${roll.total}`;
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
      btn.className = `die-btn die-btn-shape ${dieShapeClass(sides)}`;
      btn.textContent = `d${sides}`;
      btn.title = `Roll 1d${sides}`;
      btn.addEventListener("click", () => onRollRequest?.(`1d${sides}`));
      diceTray.append(btn);
    }
    const twoD6 = document.createElement("button");
    twoD6.type = "button";
    twoD6.className = "die-btn die-btn-wide die-btn-shape die-d6";
    twoD6.textContent = "2d6";
    twoD6.addEventListener("click", () => onRollRequest?.("2d6"));
    diceTray.append(twoD6);

    const form = document.createElement("form");
    form.className = "dice-custom";
    form.innerHTML = `
      <label class="visually-hidden" for="dice-formula">Custom dice formula</label>
      <input id="dice-formula" name="formula" type="text" maxlength="64"
        placeholder="3d7 + -1" autocomplete="off" spellcheck="false" />
      <button type="submit" class="die-btn die-btn-wide">Roll</button>
    `;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = form.querySelector("input");
      const formula = (input?.value || "").trim();
      if (!formula) return;
      onRollRequest?.(formula);
    });
    diceTray.append(form);
  }

  createBtn?.addEventListener("click", () => onCreateCharacter?.());

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(enforceCapacity, 120);
  });

  return {
    mount() {
      buildDiceTray();
      setPresence([], null);
      renderCharacters();
      renderTabs();
    },
    setPresence,
    setCharacters,
    openCharacterTab,
    applyCharacterUpdate,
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
