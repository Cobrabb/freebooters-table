/**
 * Table shell: personal tabs, live presence, dice, character peep.
 */

import { renderCharacterSheet } from "./sheet.js";
import { renderFeedbackBoard } from "./feedback.js";
import { mountMap, closeMap } from "./map.js";
import { renderNoteSheet } from "./notes.js";
import { pickShoppingCharacter, renderShopSheet } from "./shops.js";
import { renderWhiteboardSheet } from "./whiteboard.js";

const POLYHEDRAL = [4, 6, 8, 10, 12, 20, 100];
const FEEDBACK_TAB_ID = "tab-feedback";

/** Compact SVG action icons for the character roster (Slice P / R). */
const ACTION_ICONS = {
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 5c-5 0-9.3 3.1-11 7.5C2.7 16.9 7 20 12 20s9.3-3.1 11-7.5C21.3 8.1 17 5 12 5zm0 12.5A5 5 0 1 1 12 7.5a5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM7 9h2v9H7V9zm-1 12h12a1 1 0 0 0 1-1V8H5v12a1 1 0 0 0 1 1z"/></svg>`,
  up: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 4l-7 7h4v9h6v-9h4l-7-7z"/></svg>`,
  x: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6.7 5.3 5.3 6.7 10.6 12l-5.3 5.3 1.4 1.4L12 13.4l5.3 5.3 1.4-1.4L13.4 12l5.3-5.3-1.4-1.4L12 10.6 6.7 5.3z"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`,
};

function iconActionButton({ icon, label, className = "", onClick }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = ["ghost-btn", "icon-btn", className].filter(Boolean).join(" ");
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.innerHTML = ACTION_ICONS[icon] || "";
  if (typeof onClick === "function") {
    btn.addEventListener("click", onClick);
  }
  return btn;
}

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
  onArchiveCharacter,
  onRestoreCharacter,
  onDeleteCharacter,
  onCreateNote,
  onPeepNote,
  onPatchNote,
  onArchiveNote,
  onDeleteNote,
  onCreateShop,
  onPeepShop,
  onPatchShop,
  onDeleteShop,
  onBuyShopItem,
  onCreateWhiteboard,
  onPeepWhiteboard,
  onPatchWhiteboard,
  onArchiveWhiteboard,
  onDeleteWhiteboard,
  onClearSuggestions,
  onRemoveSuggestion,
  onTakeoverSeat,
  onEditPlayer,
  onSetOfferable,
  onTakeControl,
  onSeizeDocument,
  onGrantDocument,
  getIsJudge,
  onOpenSuggestions,
  onCreateSuggestion,
  onEditSuggestion,
  onUpvoteSuggestion,
  onJudgeMode,
}) {
  const presenceList = root.querySelector("#presence-list");
  const characterList = root.querySelector("#character-list");
  const shopList = root.querySelector("#shop-list");
  const createShopBtn = root.querySelector("#create-shop");
  const tabList = root.querySelector("#tab-list");
  const tabBudget = root.querySelector("#tab-budget");
  const createBtn = root.querySelector("#create-character");
  const feedbackBtn = root.querySelector("#open-feedback");
  const surfaceEmpty = root.querySelector("#surface-empty");
  const surfaceDoc = root.querySelector("#surface-doc");
  const diceLayer = root.querySelector("#dice-layer");
  const rollFeed = root.querySelector("#roll-feed");
  const diceTray = root.querySelector("#dice-tray");

  /** @type {{ id: string; kind: "map" | "character" | "feedback" | "note" | "shop" | "whiteboard"; title: string; characterId?: string; noteId?: string; shopId?: string; boardId?: string; ownedByMe?: boolean; canEdit?: boolean; character?: any; note?: any; shop?: any; board?: any }[]} */
  let openTabs = [];
  /** @type {string | null} */
  let activeId = null;
  /** @type {{ id: string; name: string; detail: string; you: boolean; playerId: string | null }[]} */
  let people = [];
  /** @type {string | null} */
  let selfId = null;
  /** @type {string | null} */
  let selfPlayerId = null;
  /** @type {any[]} */
  let presenceRaw = [];
  /** @type {any[]} */
  let characters = [];
  /** @type {any[]} */
  let notes = [];
  /** @type {any[]} */
  let shops = [];
  /** @type {any[]} */
  let whiteboards = [];
  /** @type {any[]} */
  let suggestionItems = [];
  /** @type {boolean} */
  let isJudge = false;
  /** @type {Set<string>} */
  const expandedPlayers = new Set();
  /** @type {Set<string>} */
  const showArchivedByPlayer = new Set();
  /** @type {string | null} */
  let playerEditOwnerId = null;
  /** @type {string | null} */
  let manageDocKey = null;
  /** @type {string | null} */
  let grantDocKey = null;
  /** @type {ReturnType<typeof renderCharacterSheet> | ReturnType<typeof renderFeedbackBoard> | ReturnType<typeof renderNoteSheet> | ReturnType<typeof renderShopSheet> | ReturnType<typeof renderWhiteboardSheet> | null} */
  let sheetView = null;
  /** Judge mode the current surface was built with; null before the first render. */
  let surfaceJudgeMode = null;

  function closePlayerEditMenu() {
    playerEditOwnerId = null;
  }

  function closeManageMenu() {
    manageDocKey = null;
    grantDocKey = null;
  }

  function namedActionButton({ label, className = "", onClick }) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = ["ghost-btn", "manage-item", className]
      .filter(Boolean)
      .join(" ");
    btn.textContent = label;
    if (typeof onClick === "function") {
      btn.addEventListener("click", onClick);
    }
    return btn;
  }

  function grantTargets() {
    const seen = new Set();
    const options = [];
    for (const group of buildPlayerGroups()) {
      if (!group.ownerId || group.ownerId === selfPlayerId) continue;
      if (seen.has(group.ownerId)) continue;
      seen.add(group.ownerId);
      options.push({ playerId: group.ownerId, name: group.name || "Player" });
    }
    for (const p of presenceRaw) {
      if (!p.playerId || p.playerId === selfPlayerId) continue;
      if (seen.has(p.playerId)) continue;
      seen.add(p.playerId);
      options.push({ playerId: p.playerId, name: p.displayName || "Player" });
    }
    return options;
  }

  function buildManageMenu(kind, doc, items) {
    const key = `${kind}:${doc.id}`;
    const wrap = document.createElement("div");
    wrap.className = "doc-manage-wrap";
    const manageBtn = document.createElement("button");
    manageBtn.type = "button";
    manageBtn.className = "ghost-btn manage-btn";
    manageBtn.textContent = "Manage";
    manageBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (manageDocKey === key) closeManageMenu();
      else {
        manageDocKey = key;
        grantDocKey = null;
      }
      renderCharacters();
    });
    wrap.append(manageBtn);
    if (manageDocKey !== key) return wrap;

    const menu = document.createElement("div");
    menu.className = "doc-manage-menu";
    menu.addEventListener("click", (event) => event.stopPropagation());
    for (const item of items) {
      if (!item) continue;
      menu.append(
        namedActionButton({
          label: item.label,
          className: item.className || "",
          onClick: (event) => {
            event.stopPropagation();
            item.onClick?.();
          },
        }),
      );
    }
    if (!doc.judgeOwned) {
      menu.append(
        namedActionButton({
          label: "Seize",
          onClick: () => {
            closeManageMenu();
            onSeizeDocument?.(kind, doc.id);
          },
        }),
      );
    }
    menu.append(
      namedActionButton({
        label: "Grant",
        onClick: (event) => {
          event.stopPropagation();
          grantDocKey = grantDocKey === key ? null : key;
          renderCharacters();
        },
      }),
    );
    if (grantDocKey === key) {
      const grantBox = document.createElement("div");
      grantBox.className = "doc-grant-list";
      const targets = grantTargets();
      for (const target of targets) {
        grantBox.append(
          namedActionButton({
            label: target.name,
            onClick: () => {
              closeManageMenu();
              onGrantDocument?.(kind, doc.id, target.playerId, target.name);
            },
          }),
        );
      }
      menu.append(grantBox);
    }
    wrap.append(menu);
    return wrap;
  }

  function connectedTransferTargets(fromOwnerId) {
    const connectedSeats = presenceRaw
      .filter(
        (p) =>
          p.playerId &&
          p.playerId !== fromOwnerId &&
          p.playerId !== selfPlayerId &&
          p.displayName,
      )
      .map((p) => ({
        playerId: p.playerId,
        name: p.displayName,
      }));
    const seen = new Set();
    const options = [];
    for (const seat of connectedSeats) {
      if (seen.has(seat.playerId)) continue;
      seen.add(seat.playerId);
      options.push(seat);
    }
    return options;
  }

  function buildPlayerEditMenu(group, onClose) {
    const menu = document.createElement("div");
    menu.className = "player-edit-menu";
    menu.addEventListener("click", (event) => event.stopPropagation());

    const form = document.createElement("form");
    form.className = "player-edit-form";

    const nameLabel = document.createElement("label");
    nameLabel.className = "player-edit-field";
    nameLabel.innerHTML = `<span>Display name</span>`;
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.name = "displayName";
    nameInput.maxLength = 32;
    nameInput.required = true;
    nameInput.value = group.name || "";
    nameLabel.append(nameInput);
    form.append(nameLabel);

    const deadSheets = group.characters.filter((c) => c.dead);
    /** @type {{ characterId: string, claimed: boolean, initial: boolean }[]} */
    const inheritanceState = deadSheets.map((c) => ({
      characterId: c.id,
      claimed: !!c.inheritanceClaimed,
      initial: !!c.inheritanceClaimed,
    }));

    if (deadSheets.length > 0) {
      const inheritBlock = document.createElement("div");
      inheritBlock.className = "player-edit-inherit";
      const inheritTitle = document.createElement("div");
      inheritTitle.className = "player-edit-inherit-title";
      inheritTitle.textContent = "Inheritance claimed";
      inheritBlock.append(inheritTitle);

      deadSheets.forEach((c, idx) => {
        const row = document.createElement("label");
        row.className = "player-edit-inherit-row";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = !!c.inheritanceClaimed;
        check.addEventListener("change", () => {
          inheritanceState[idx].claimed = check.checked;
        });
        const text = document.createElement("span");
        const stash = Math.max(
          0,
          Math.min(100, Math.floor(Number(c.stash) || 0)),
        );
        text.textContent = `${c.name} · stash ${stash}`;
        row.append(check, text);
        inheritBlock.append(row);
      });
      form.append(inheritBlock);
    }

    // Offline seat transfer (same Slice M rules): not judge's own seat.
    const canTransfer =
      !group.connected &&
      group.ownerId &&
      group.ownerId !== selfPlayerId;
    const transferOptions = canTransfer
      ? connectedTransferTargets(group.ownerId)
      : [];
    if (canTransfer && transferOptions.length > 0) {
      const transferField = document.createElement("label");
      transferField.className = "player-edit-field";
      transferField.innerHTML = `<span>Transfer sheets to</span>`;
      const select = document.createElement("select");
      select.name = "transferTo";
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "—";
      select.append(placeholder);
      for (const seat of transferOptions) {
        const opt = document.createElement("option");
        opt.value = seat.playerId;
        opt.textContent = seat.name;
        select.append(opt);
      }
      transferField.append(select);
      form.append(transferField);

      const transferBtn = document.createElement("button");
      transferBtn.type = "button";
      transferBtn.className = "ghost-btn";
      transferBtn.textContent = "Transfer seat…";
      transferBtn.addEventListener("click", () => {
        const targetId = select.value;
        const target = transferOptions.find((o) => o.playerId === targetId);
        if (!target) return;
        if (
          !window.confirm(`Give ${group.name}'s sheets to ${target.name}?`)
        ) {
          return;
        }
        Promise.resolve(
          onTakeoverSeat?.(group.ownerId, target.playerId, target.name),
        )
          .then(() => onClose?.())
          .catch(() => {});
      });
      form.append(transferBtn);
    }

    const actions = document.createElement("div");
    actions.className = "player-edit-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ghost-btn";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => onClose?.());
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "ghost-btn";
    save.textContent = "Save";
    actions.append(cancel, save);
    form.append(actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const displayName = nameInput.value.trim().slice(0, 32);
      if (!displayName) return;

      const inheritance = inheritanceState
        .filter((row) => row.claimed !== row.initial)
        .map((row) => ({
          characterId: row.characterId,
          claimed: row.claimed,
        }));

      if (inheritance.length > 0) {
        if (!window.confirm("Are you sure?")) return;
      }

      const payload = {
        ownerId: group.ownerId,
        displayName,
      };
      if (inheritance.length > 0) payload.inheritance = inheritance;

      Promise.resolve(onEditPlayer?.(payload))
        .then(() => onClose?.())
        .catch(() => {});
    });

    menu.append(form);
    return menu;
  }

  function nameCmp(a, b) {
    return String(a).localeCompare(String(b), undefined, {
      sensitivity: "base",
    });
  }

  /** Dead freebooters are always archived (even if a soft patch omitted the flag). */
  function sheetIsArchived(c) {
    return !!(c?.archived || c?.dead);
  }

  function renderPresence() {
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
    presenceRaw = list ?? [];
    const players = new Map();
    for (const connection of presenceRaw) {
      const key = connection.playerId ?? connection.id;
      if (!players.has(key) || connection.id === selfId) {
        players.set(key, connection);
      }
    }
    people = Array.from(players.values(), (p) => ({
      id: p.id,
      name: p.displayName || "Player",
      detail: p.id === selfId ? "you" : "at the table",
      you: p.id === selfId,
      playerId: p.playerId ?? null,
    }));
    if (people.length === 0) {
      people = [
        {
          id: "local",
          name: getDisplayName(),
          detail: "you · connecting",
          you: true,
          playerId: null,
        },
      ];
    }
    const you = people.find((p) => p.you && p.playerId);
    if (you?.playerId) selfPlayerId = you.playerId;
    renderPresence();
    renderCharacters();
  }

  function actorOwns(item, fallback) {
    if (!item) return !!fallback;
    if (selfPlayerId && item.ownerId && item.ownerId === selfPlayerId) return true;
    if (item.ownedByMe === true) return true;
    return !!fallback;
  }

  function sortSheets(list) {
    return [...list].sort((a, b) => {
      const arch = Number(sheetIsArchived(a)) - Number(sheetIsArchived(b));
      if (arch !== 0) return arch;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  function buildPlayerGroups() {
    /** @type {Map<string, { ownerId: string; name: string; connected: boolean; characters: any[]; notes: any[]; whiteboards: any[] }>} */
    const groups = new Map();

    function ensureGroup(ownerId, name) {
      if (!groups.has(ownerId)) {
        groups.set(ownerId, {
          ownerId,
          name: name || "Player",
          connected: false,
          characters: [],
          notes: [],
          whiteboards: [],
        });
      }
      return groups.get(ownerId);
    }

    for (const c of characters) {
      const ownerId = c.ownerId || "unknown";
      const g = ensureGroup(ownerId, c.ownerName || "Player");
      g.characters.push(c);
      if (c.ownerName) g.name = c.ownerName;
    }

    for (const n of notes) {
      const ownerId = n.ownerId || "unknown";
      const g = ensureGroup(ownerId, n.ownerName || "Player");
      g.notes.push(n);
      if (n.ownerName) g.name = n.ownerName;
    }

    for (const b of whiteboards) {
      const ownerId = b.ownerId || "unknown";
      const g = ensureGroup(ownerId, b.ownerName || "Player");
      g.whiteboards.push(b);
      if (b.ownerName) g.name = b.ownerName;
    }

    for (const p of presenceRaw) {
      const ownerId = p.playerId;
      if (!ownerId) continue;
      const g = ensureGroup(ownerId, p.displayName || "Player");
      g.connected = true;
      g.name = p.displayName || g.name;
    }

    return [...groups.values()].sort((a, b) => {
      if (a.connected !== b.connected) return a.connected ? -1 : 1;
      return nameCmp(a.name, b.name);
    });
  }

  function renderCharacters() {
    if (!characterList) return;
    const groups = buildPlayerGroups();
    characterList.replaceChildren(
      ...groups.map((group) => {
        const li = document.createElement("li");
        li.className = "player-group";
        if (!group.connected) li.classList.add("disconnected");

        const open = expandedPlayers.has(group.ownerId);
        const showArchived = showArchivedByPlayer.has(group.ownerId);
        const activeCount = group.characters.filter((c) => !sheetIsArchived(c))
          .length;
        const archivedSheetCount = group.characters.filter((c) =>
          sheetIsArchived(c),
        ).length;
        const activeNoteCount = group.notes.filter((n) => !n.archived).length;
        const archivedNoteCount = group.notes.filter((n) => n.archived).length;
        const activeBoardCount = group.whiteboards.filter((b) => !b.archived)
          .length;
        const archivedBoardCount = group.whiteboards.filter((b) => b.archived)
          .length;
        const archivedCount =
          archivedSheetCount + archivedNoteCount + archivedBoardCount;
        const isOwnGroup = !!(
          selfPlayerId && group.ownerId === selfPlayerId
        );

        const headerRow = document.createElement("div");
        headerRow.className = "player-group-header";

        const header = document.createElement("button");
        header.type = "button";
        header.className = "player-carrot";
        header.setAttribute("aria-expanded", String(open));
        header.innerHTML = `<span class="carrot" aria-hidden="true"></span>
          <span class="player-carrot-meta"><strong></strong><span></span></span>`;
        header.querySelector("strong").textContent = group.name;
        const sheetBit = `${activeCount} sheet${activeCount === 1 ? "" : "s"}`;
        const noteBit =
          activeNoteCount > 0
            ? ` · ${activeNoteCount} note${activeNoteCount === 1 ? "" : "s"}`
            : "";
        const boardBit =
          activeBoardCount > 0
            ? ` · ${activeBoardCount} board${activeBoardCount === 1 ? "" : "s"}`
            : "";
        header.querySelector(".player-carrot-meta span").textContent =
          `${group.connected ? "connected" : "offline"} · ${sheetBit}${noteBit}${boardBit}${
            archivedCount ? ` · ${archivedCount} archived` : ""
          }`;
        header.addEventListener("click", () => {
          if (expandedPlayers.has(group.ownerId)) {
            expandedPlayers.delete(group.ownerId);
          } else {
            expandedPlayers.add(group.ownerId);
          }
          if (playerEditOwnerId && playerEditOwnerId !== group.ownerId) {
            closePlayerEditMenu();
          }
          renderCharacters();
        });
        headerRow.append(header);

        if (isJudge && group.ownerId) {
          const editWrap = document.createElement("div");
          editWrap.className = "player-edit-wrap";
          const editBtn = iconActionButton({
            icon: "pencil",
            label: "Edit player",
            className: "player-edit-btn",
            onClick: (event) => {
              event.stopPropagation();
              if (playerEditOwnerId === group.ownerId) {
                closePlayerEditMenu();
              } else {
                playerEditOwnerId = group.ownerId;
              }
              renderCharacters();
            },
          });
          editWrap.append(editBtn);

          if (playerEditOwnerId === group.ownerId) {
            editWrap.append(
              buildPlayerEditMenu(group, () => {
                closePlayerEditMenu();
                renderCharacters();
              }),
            );
          }
          headerRow.append(editWrap);
        }

        li.append(headerRow);

        if (!open) return li;

        const body = document.createElement("div");
        body.className = "player-sheets";

        const groupControls = document.createElement("div");
        groupControls.className = "player-group-controls";
        let hasGroupControls = false;

        if (isOwnGroup) {
          const newNote = document.createElement("button");
          newNote.type = "button";
          newNote.className = "ghost-btn archive-toggle";
          newNote.textContent = "New note";
          newNote.addEventListener("click", () => onCreateNote?.());
          groupControls.append(newNote);
          const newBoard = document.createElement("button");
          newBoard.type = "button";
          newBoard.className = "ghost-btn archive-toggle";
          newBoard.textContent = "New whiteboard";
          newBoard.addEventListener("click", () => onCreateWhiteboard?.());
          groupControls.append(newBoard);
          hasGroupControls = true;
        }

        if (archivedCount > 0) {
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "ghost-btn archive-toggle";
          toggle.textContent = showArchived
            ? "Hide archived"
            : "Show archived";
          toggle.addEventListener("click", () => {
            if (showArchivedByPlayer.has(group.ownerId)) {
              showArchivedByPlayer.delete(group.ownerId);
            } else {
              showArchivedByPlayer.add(group.ownerId);
            }
            renderCharacters();
          });
          groupControls.append(toggle);
          hasGroupControls = true;
        }

        if (hasGroupControls) body.append(groupControls);

        const visible = sortSheets(
          group.characters.filter((c) => showArchived || !sheetIsArchived(c)),
        );

        for (const c of visible) {
          const row = document.createElement("div");
          row.className = "character-item";
          const archived = sheetIsArchived(c);
          if (archived) row.classList.add("archived");

          const meta = document.createElement("div");
          meta.className = "character-meta";
          meta.innerHTML = `<strong></strong><span></span>`;
          meta.querySelector("strong").textContent = c.name;
          const canEditLabel = !!(c.canEdit || c.ownedByMe || isJudge);
          meta.querySelector("span").textContent = `Lv ${c.level} ${c.class}${
            c.ownedByMe ? " · yours" : canEditLabel && isJudge ? " · judge edit" : ""
          }${c.dead ? " · dead" : archived ? " · archived" : ""}`;

          const actions = document.createElement("div");
          actions.className = "character-actions";

          const openLabel =
            c.ownedByMe || (isJudge && canEditLabel) ? "Open" : "Peep";
          actions.append(
            iconActionButton({
              icon: "eye",
              label: openLabel,
              onClick: () => onPeepCharacter?.(c.id),
            }),
          );

          if (c.canTake) {
            const takeBtn = document.createElement("button");
            takeBtn.type = "button";
            takeBtn.className = "ghost-btn take-btn";
            takeBtn.textContent = "Take control";
            takeBtn.addEventListener("click", () => onTakeControl?.(c.id));
            actions.append(takeBtn);
          }

          if (isJudge && c.judgeOwned && !archived) {
            const offerLabel = document.createElement("label");
            offerLabel.className = "offer-check";
            const offerCheck = document.createElement("input");
            offerCheck.type = "checkbox";
            offerCheck.checked = !!c.offerable;
            offerCheck.setAttribute("aria-label", "Available for offer");
            offerCheck.addEventListener("click", (event) => event.stopPropagation());
            offerCheck.addEventListener("change", () => {
              onSetOfferable?.(c.id, offerCheck.checked);
            });
            const offerText = document.createElement("span");
            offerText.textContent = "Offer";
            offerLabel.append(offerCheck, offerText);
            actions.append(offerLabel);
          }

          if (!isJudge && !archived && c.ownedByMe) {
            actions.append(
              iconActionButton({
                icon: "trash",
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  onArchiveCharacter?.(c.id, true);
                },
              }),
            );
          }

          if (isJudge) {
            const items = [];
            if (!archived) {
              items.push({
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveCharacter?.(c.id, true);
                },
              });
            }
            if (archived && !c.dead) {
              items.push({
                label: "Unarchive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveCharacter?.(c.id, false);
                },
              });
            }
            if (archived && c.dead) {
              items.push({
                label: "Restore",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onRestoreCharacter?.(c.id);
                },
              });
            }
            items.push({
              label: "Delete",
              className: "danger-btn",
              onClick: () => {
                closeManageMenu();
                onDeleteCharacter?.(c.id, c.name);
              },
            });
            actions.append(buildManageMenu("character", c, items));
          }

          row.append(meta, actions);
          body.append(row);
        }

        const visibleNotes = sortSheets(
          group.notes.filter((n) => showArchived || !n.archived),
        );

        for (const n of visibleNotes) {
          const row = document.createElement("div");
          row.className = "character-item note-item";
          if (n.archived) row.classList.add("archived");

          const meta = document.createElement("div");
          meta.className = "character-meta";
          meta.innerHTML = `<strong></strong><span></span>`;
          meta.querySelector("strong").textContent = n.name || "Note";
          const vis = n.visibility || "private";
          meta.querySelector("span").textContent = `Note · ${vis}${
            n.ownedByMe ? " · yours" : isJudge ? " · judge" : ""
          }${n.archived ? " · archived" : ""}`;

          const actions = document.createElement("div");
          actions.className = "character-actions";

          const canEditNote = !!(n.canEdit || n.ownedByMe || isJudge);
          const openLabel =
            n.ownedByMe || (isJudge && canEditNote) || n.visibility === "open"
              ? "Open"
              : "Peep";
          actions.append(
            iconActionButton({
              icon: "eye",
              label: openLabel,
              onClick: () => onPeepNote?.(n.id),
            }),
          );

          if (!n.archived && n.ownedByMe && !isJudge) {
            actions.append(
              iconActionButton({
                icon: "trash",
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  onArchiveNote?.(n.id, true);
                },
              }),
            );
          }

          if (isJudge) {
            const items = [];
            if (!n.archived) {
              items.push({
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveNote?.(n.id, true);
                },
              });
            } else {
              items.push({
                label: "Unarchive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveNote?.(n.id, false);
                },
              });
            }
            items.push({
              label: "Delete",
              className: "danger-btn",
              onClick: () => {
                closeManageMenu();
                onDeleteNote?.(n.id, n.name);
              },
            });
            actions.append(buildManageMenu("note", n, items));
          }

          row.append(meta, actions);
          body.append(row);
        }

        const visibleBoards = sortSheets(
          group.whiteboards.filter((b) => showArchived || !b.archived),
        );

        for (const b of visibleBoards) {
          const row = document.createElement("div");
          row.className = "character-item board-item";
          if (b.archived) row.classList.add("archived");

          const meta = document.createElement("div");
          meta.className = "character-meta";
          meta.innerHTML = `<strong></strong><span></span>`;
          meta.querySelector("strong").textContent = b.name || "Whiteboard";
          const vis = b.visibility || "private";
          meta.querySelector("span").textContent = `Board · ${vis}${
            b.ownedByMe ? " · yours" : isJudge ? " · judge" : ""
          }${b.archived ? " · archived" : ""}`;

          const actions = document.createElement("div");
          actions.className = "character-actions";

          const canEditBoard = !!(b.canEdit || b.ownedByMe || isJudge);
          const openLabel =
            b.ownedByMe || (isJudge && canEditBoard) || b.visibility === "open"
              ? "Open"
              : "Peep";
          actions.append(
            iconActionButton({
              icon: "eye",
              label: openLabel,
              onClick: () => onPeepWhiteboard?.(b.id),
            }),
          );

          if (!b.archived && b.ownedByMe && !isJudge) {
            actions.append(
              iconActionButton({
                icon: "trash",
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  onArchiveWhiteboard?.(b.id, true);
                },
              }),
            );
          }

          if (isJudge) {
            const items = [];
            if (!b.archived) {
              items.push({
                label: "Archive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveWhiteboard?.(b.id, true);
                },
              });
            } else {
              items.push({
                label: "Unarchive",
                onClick: () => {
                  if (!window.confirm("Are you sure?")) return;
                  closeManageMenu();
                  onArchiveWhiteboard?.(b.id, false);
                },
              });
            }
            items.push({
              label: "Delete",
              className: "danger-btn",
              onClick: () => {
                closeManageMenu();
                onDeleteWhiteboard?.(b.id, b.name);
              },
            });
            actions.append(buildManageMenu("whiteboard", b, items));
          }

          row.append(meta, actions);
          body.append(row);
        }

        if (
          visible.length === 0 &&
          visibleNotes.length === 0 &&
          visibleBoards.length === 0
        ) {
          const empty = document.createElement("p");
          empty.className = "panel-note";
          empty.textContent = "No sheets yet.";
          body.append(empty);
        }

        li.append(body);
        return li;
      }),
    );
  }

  function pruneHiddenTabs() {
    const charIds = new Set(characters.map((c) => c.id));
    const noteIds = new Set(notes.map((n) => n.id));
    const boardIds = new Set(whiteboards.map((b) => b.id));
    const keep = [];
    for (const tab of openTabs) {
      if (tab.kind === "character" && tab.characterId && !charIds.has(tab.characterId)) {
        continue;
      }
      if (tab.kind === "note" && tab.noteId && !noteIds.has(tab.noteId)) continue;
      if (
        tab.kind === "whiteboard" &&
        tab.boardId &&
        !boardIds.has(tab.boardId)
      ) {
        continue;
      }
      keep.push(tab);
    }
    if (keep.length !== openTabs.length) {
      openTabs = keep;
      if (!openTabs.some((t) => t.id === activeId)) {
        activeId = openTabs.at(-1)?.id ?? null;
      }
      renderTabs();
    }
  }

  function setCharacters(list) {
    characters = list ?? [];
    isJudge = !!getIsJudge?.();
    for (const c of characters) {
      if ((c.ownedByMe || isJudge) && c.ownerId) expandedPlayers.add(c.ownerId);
      if (c.offeredToMe && c.ownerId) expandedPlayers.add(c.ownerId);
    }
    pruneHiddenTabs();
    renderCharacters();
  }

  function setNotes(list) {
    notes = list ?? [];
    isJudge = !!getIsJudge?.();
    for (const n of notes) {
      if ((n.ownedByMe || isJudge) && n.ownerId) expandedPlayers.add(n.ownerId);
    }
    pruneHiddenTabs();
    renderCharacters();
  }

  function renderShops() {
    if (!shopList) return;
    if (createShopBtn) createShopBtn.hidden = !isJudge;
    shopList.replaceChildren();
    const visible = (shops || []).filter((s) => isJudge || s.active);
    if (visible.length === 0) {
      const empty = document.createElement("p");
      empty.className = "panel-note";
      empty.textContent = isJudge ? "No shops yet." : "";
      if (empty.textContent) shopList.append(empty);
      return;
    }
    for (const s of visible) {
      const row = document.createElement("li");
      row.className = "character-item shop-item";
      const meta = document.createElement("div");
      meta.className = "character-meta";
      meta.innerHTML = `<strong></strong><span></span>`;
      meta.querySelector("strong").textContent = s.name || "Shop";
      const bits = [];
      if (isJudge) bits.push(s.active ? "Active" : "Inactive");
      const listed =
        typeof s.listedCount === "number"
          ? s.listedCount
          : Array.isArray(s.document?.items)
            ? s.document.items.filter((i) => i.silver != null).length
            : null;
      if (listed != null) bits.push(`${listed} listed`);
      meta.querySelector("span").textContent = bits.join(" · ");
      const actions = document.createElement("div");
      actions.className = "character-actions";
      actions.append(
        iconActionButton({
          icon: "eye",
          label: isJudge ? "Open" : "Open",
          onClick: () => onPeepShop?.(s.id),
        }),
      );
      if (isJudge) {
        actions.append(
          iconActionButton({
            icon: "x",
            label: "Delete",
            className: "danger-btn",
            onClick: () => {
              if (!window.confirm("Are you sure?")) return;
              onDeleteShop?.(s.id, s.name);
            },
          }),
        );
      }
      row.append(meta, actions);
      shopList.append(row);
    }
  }
  function setShops(list) {
    shops = list ?? [];
    renderShops();
  }

  function setWhiteboards(list) {
    whiteboards = list ?? [];
    isJudge = !!getIsJudge?.();
    for (const b of whiteboards) {
      if ((b.ownedByMe || isJudge) && b.ownerId) expandedPlayers.add(b.ownerId);
    }
    pruneHiddenTabs();
    renderCharacters();
  }

  function setJudgeMode(next) {
    isJudge = !!next;
    onJudgeMode?.(isJudge);
    renderCharacters();
    renderShops();
    const tab = openTabs.find(
      (t) =>
        t.kind === "feedback" ||
        t.kind === "note" ||
        t.kind === "shop" ||
        t.kind === "whiteboard",
    );
    // List refreshes (including the 2s player roster poll) re-send isJudge;
    // remounting on every call makes an open note or whiteboard flash.
    if (tab && tab.id === activeId && surfaceJudgeMode !== isJudge) {
      renderSurface();
    }
  }

  function setSelfPlayerId(id) {
    selfPlayerId =
      typeof id === "string" && id.trim() ? id.trim() : null;
    renderCharacters();
  }

  function renderTabChrome() {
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
  }

  function renderTabs() {
    renderTabChrome();
    renderSurface();
  }

  function renderSurface() {
    const doc = openTabs.find((t) => t.id === activeId) ?? null;
    sheetView?.destroy?.();
    sheetView = null;
    surfaceJudgeMode = isJudge;

    if (!doc) {
      surfaceEmpty.hidden = false;
      surfaceDoc.hidden = true;
      surfaceDoc.replaceChildren();
      return;
    }

    if (doc.kind === "map") {
      surfaceEmpty.hidden = true;
      surfaceDoc.hidden = false;
      mountMap(surfaceDoc);
      return;
    }

    if (doc.kind === "feedback") {
      surfaceEmpty.hidden = true;
      surfaceDoc.hidden = false;
      surfaceDoc.replaceChildren();
      sheetView = renderFeedbackBoard({
        mount: surfaceDoc,
        items: suggestionItems,
        isJudge,
        onCreate: (body) => onCreateSuggestion?.(body),
        onEdit: (id, body) => onEditSuggestion?.(id, body),
        onUpvote: (id) => onUpvoteSuggestion?.(id),
        onRemove: (id) => onRemoveSuggestion?.(id),
        onClearAll: () => onClearSuggestions?.(),
      });
      return;
    }

    if (doc.kind === "note") {
      if (!doc.note) {
        surfaceEmpty.hidden = false;
        surfaceDoc.hidden = true;
        surfaceDoc.replaceChildren();
        return;
      }
      surfaceEmpty.hidden = true;
      surfaceDoc.hidden = false;
      surfaceDoc.replaceChildren();
      const canEdit = !!(
        doc.canEdit ||
        doc.ownedByMe ||
        isJudge ||
        doc.note?.visibility === "open"
      );
      const canSetVisibility = !!(doc.ownedByMe || isJudge);
      sheetView = renderNoteSheet({
        mount: surfaceDoc,
        note: doc.note,
        readOnly: !canEdit,
        canSetVisibility,
        onChange(payload, meta = {}) {
          if (!canEdit) return;
          if (canSetVisibility && payload.name) {
            doc.note = { ...doc.note, name: payload.name };
            doc.title = payload.name;
          }
          if (canSetVisibility && payload.visibility) {
            doc.note = { ...doc.note, visibility: payload.visibility };
          }
          if (payload.document) {
            doc.note = { ...doc.note, document: payload.document };
          }
          renderTabChrome();
          const expectedRevision =
            meta.expectedRevision ?? doc.note.revision ?? 1;
          onPatchNote?.(doc.noteId, payload, expectedRevision);
        },
        onServerSync(serverNote) {
          if (!serverNote) return;
          applyNoteUpdate(serverNote, { soft: true });
        },
      });
      return;
    }

    if (doc.kind === "shop") {
      if (!doc.shop) {
        surfaceEmpty.hidden = false;
        surfaceDoc.hidden = true;
        surfaceDoc.replaceChildren();
        return;
      }
      surfaceEmpty.hidden = true;
      surfaceDoc.hidden = false;
      surfaceDoc.replaceChildren();
      const canEdit = !!isJudge;
      sheetView = renderShopSheet({
        mount: surfaceDoc,
        shop: doc.shop,
        readOnly: !canEdit,
        isJudge,
        onChange(payload, meta = {}) {
          if (!canEdit) return;
          if (payload.name) {
            doc.shop = { ...doc.shop, name: payload.name };
            doc.title = payload.name;
          }
          if (typeof payload.active === "boolean") {
            doc.shop = { ...doc.shop, active: payload.active };
          }
          if (payload.document) {
            doc.shop = { ...doc.shop, document: payload.document };
          }
          renderTabChrome();
          renderShops();
          const expectedRevision =
            meta.expectedRevision ?? doc.shop.revision ?? 1;
          onPatchShop?.(doc.shopId, payload, expectedRevision);
        },
        onBuy(item) {
          void (async () => {
            const characterId = await pickShoppingCharacter(characters);
            if (!characterId) return;
            const open = getOpenCharacter(characterId);
            const expectedRevision = open?.revision ?? undefined;
            onBuyShopItem?.(doc.shopId, item.id, characterId, expectedRevision);
          })();
        },
        onServerSync(serverShop) {
          if (!serverShop) return;
          applyShopUpdate(serverShop, { soft: true });
        },
      });
      return;
    }

    if (doc.kind === "whiteboard") {
      if (!doc.board) {
        surfaceEmpty.hidden = false;
        surfaceDoc.hidden = true;
        surfaceDoc.replaceChildren();
        return;
      }
      surfaceEmpty.hidden = true;
      surfaceDoc.hidden = false;
      surfaceDoc.replaceChildren();
      const canEdit = !!(doc.canEdit || doc.ownedByMe);
      const canSetVisibility = !!(doc.ownedByMe || isJudge);
      sheetView = renderWhiteboardSheet({
        mount: surfaceDoc,
        board: doc.board,
        readOnly: !canEdit,
        canSetVisibility,
        onChange(payload, meta = {}) {
          if (!canEdit) return;
          if (payload.name) {
            doc.board = { ...doc.board, name: payload.name };
            doc.title = payload.name;
          }
          if (payload.visibility) {
            doc.board = { ...doc.board, visibility: payload.visibility };
          }
          if (payload.document) {
            doc.board = { ...doc.board, document: payload.document };
          }
          renderTabChrome();
          const expectedRevision =
            meta.expectedRevision ?? doc.board.revision ?? 1;
          onPatchWhiteboard?.(doc.boardId, payload, expectedRevision);
        },
        onServerSync(serverBoard) {
          if (!serverBoard) return;
          applyWhiteboardUpdate(serverBoard, { soft: true });
        },
      });
      return;
    }

    if (!doc.character) {
      surfaceEmpty.hidden = false;
      surfaceDoc.hidden = true;
      surfaceDoc.replaceChildren();
      return;
    }

    surfaceEmpty.hidden = true;
    surfaceDoc.hidden = false;
    surfaceDoc.replaceChildren();
    const canEdit = !!(doc.canEdit || doc.ownedByMe);
    sheetView = renderCharacterSheet({
      mount: surfaceDoc,
      character: doc.character,
      readOnly: !canEdit,
      judgeMode: isJudge && !doc.ownedByMe,
      isJudge,
      onChange(nextDoc, meta = {}) {
        if (!canEdit) return;
        doc.character = {
          ...doc.character,
          document: nextDoc,
          name: nextDoc.character_name,
        };
        doc.title = nextDoc.character_name || doc.title;
        // Update tab title only — remounting the sheet would steal focus mid-edit.
        renderTabChrome();
        const expectedRevision =
          meta.expectedRevision ?? doc.character.revision ?? 1;
        onPatchCharacter?.(doc.characterId, nextDoc, expectedRevision);
      },
      onServerSync(serverCharacter) {
        if (!serverCharacter) return;
        // Soft revision/document sync from specialized writes — no remount.
        applyCharacterUpdate(serverCharacter, { soft: true });
      },
      onMarkedDead(character) {
        // Soft close tab — do not remount the sheet; roster updates in place.
        const tab = openTabs.find(
          (t) => t.kind === "character" && t.characterId === character.id,
        );
        if (tab) closeTab(tab.id);
        applyCharacterUpdate(character, { soft: true });
      },
      onView(view) {
        sheetView = view;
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
    if (openTabs[idx].kind === "map" && !closeMap()) return;
    openTabs = openTabs.filter((t) => t.id !== id);
    if (activeId === id) {
      activeId = openTabs[Math.max(0, idx - 1)]?.id ?? null;
    }
    renderTabs();
  }

  async function openCharacterTab(character) {
    const max = tabCapacity();
    const canEdit = !!(
      character.canEdit ||
      character.ownedByMe ||
      getIsJudge?.()
    );
    const existing = openTabs.find(
      (t) => t.kind === "character" && t.characterId === character.id,
    );
    if (existing) {
      activeId = existing.id;
      existing.character = character;
      existing.title = character.name || existing.title;
      existing.ownedByMe = !!character.ownedByMe;
      existing.canEdit = canEdit;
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
        kind: "character",
        title: character.name || "Character",
        characterId: character.id,
        ownedByMe: !!character.ownedByMe,
        canEdit,
        character,
      },
    ];
    activeId = id;
    renderTabs();
  }

  function removeCharacter(characterId) {
    characters = characters.filter((c) => c.id !== characterId);
    const tab = openTabs.find(
      (t) => t.kind === "character" && t.characterId === characterId,
    );
    if (tab) closeTab(tab.id);
    renderCharacters();
  }

  async function openNoteTab(note) {
    const max = tabCapacity();
    const canEdit = !!(
      note.canEdit ||
      note.ownedByMe ||
      getIsJudge?.() ||
      note.visibility === "open"
    );
    const existing = openTabs.find(
      (t) => t.kind === "note" && t.noteId === note.id,
    );
    if (existing) {
      activeId = existing.id;
      existing.note = note;
      existing.title = note.name || existing.title;
      existing.ownedByMe = !!note.ownedByMe;
      existing.canEdit = canEdit;
      renderTabs();
      return;
    }
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
      return;
    }
    const id = `note-${note.id}`;
    openTabs = [
      ...openTabs,
      {
        id,
        kind: "note",
        title: note.name || "Note",
        noteId: note.id,
        ownedByMe: !!note.ownedByMe,
        canEdit,
        note,
      },
    ];
    activeId = id;
    renderTabs();
  }

  function removeNote(noteId) {
    notes = notes.filter((n) => n.id !== noteId);
    const tab = openTabs.find((t) => t.kind === "note" && t.noteId === noteId);
    if (tab) closeTab(tab.id);
    renderCharacters();
  }

  function applyNoteUpdate(note, opts = {}) {
    const tab = openTabs.find((t) => t.kind === "note" && t.noteId === note.id);
    const rosterIdx = notes.findIndex((n) => n.id === note.id);

    if (rosterIdx >= 0) {
      notes[rosterIdx] = {
        ...notes[rosterIdx],
        name: note.name ?? notes[rosterIdx].name,
        visibility: note.visibility ?? notes[rosterIdx].visibility,
        archived:
          note.archived != null ? !!note.archived : notes[rosterIdx].archived,
        showCarry: note.showCarry ?? notes[rosterIdx].showCarry,
        revision: note.revision ?? notes[rosterIdx].revision,
        ownerName: note.ownerName ?? notes[rosterIdx].ownerName,
        updatedAt: note.updatedAt ?? notes[rosterIdx].updatedAt,
        ownedByMe: note.ownedByMe ?? notes[rosterIdx].ownedByMe,
        canEdit: note.canEdit ?? notes[rosterIdx].canEdit,
      };
    } else if (
      note.id &&
      (note.visibility === "public" ||
        note.visibility === "open" ||
        actorOwns(note) ||
        getIsJudge?.())
    ) {
      // Newly visible note (e.g. flipped from private → public).
      notes = [
        {
          ...note,
          ownedByMe: !!note.ownedByMe || actorOwns(note),
          canEdit: !!note.canEdit,
        },
        ...notes,
      ];
    }

    // Private notes vanishing from this client's view.
    // WS summaries omit ownedByMe — infer from ownerId / existing roster.
    const noteMine = actorOwns(
      note,
      (rosterIdx >= 0 && notes[rosterIdx].ownedByMe) || tab?.ownedByMe,
    );
    if (
      note.visibility === "private" &&
      !noteMine &&
      !getIsJudge?.() &&
      rosterIdx >= 0
    ) {
      notes = notes.filter((n) => n.id !== note.id);
      if (tab) closeTab(tab.id);
      renderCharacters();
      return;
    }

    if (!tab) {
      renderCharacters();
      return;
    }

    const canEdit = !!(
      note.canEdit ||
      note.ownedByMe ||
      tab.canEdit ||
      getIsJudge?.() ||
      note.visibility === "open"
    );
    tab.ownedByMe = note.ownedByMe ?? tab.ownedByMe;
    tab.canEdit = canEdit;
    const nextDocument = note.document ?? tab.note.document;
    tab.note = {
      ...tab.note,
      ...note,
      ownedByMe: tab.ownedByMe,
      canEdit,
      document: nextDocument,
      revision: note.revision ?? tab.note.revision ?? 1,
    };
    tab.title = note.name || tab.title;

    if (tab.id === activeId && sheetView) {
      if (typeof sheetView.applyNote === "function") {
        sheetView.applyNote(tab.note, {
          preserveFocus: opts.preserveFocus !== false,
          revision: tab.note.revision,
        });
      } else if (
        note.document &&
        typeof sheetView.applyDocument === "function"
      ) {
        sheetView.applyDocument(note.document, {
          preserveFocus: opts.preserveFocus !== false,
          revision: tab.note.revision,
        });
      } else if (typeof sheetView.setRevision === "function") {
        sheetView.setRevision(tab.note.revision);
      }
      renderTabChrome();
      renderCharacters();
      return;
    }
    renderTabChrome();
    renderCharacters();
  }

  async function openShopTab(shop) {
    const max = tabCapacity();
    const existing = openTabs.find(
      (t) => t.kind === "shop" && t.shopId === shop.id,
    );
    if (existing) {
      activeId = existing.id;
      existing.shop = shop;
      existing.title = shop.name || existing.title;
      existing.canEdit = !!isJudge;
      renderTabs();
      return;
    }
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
      return;
    }
    const id = `shop-${shop.id}`;
    openTabs = [
      ...openTabs,
      {
        id,
        kind: "shop",
        title: shop.name || "Shop",
        shopId: shop.id,
        canEdit: !!isJudge,
        shop,
      },
    ];
    activeId = id;
    renderTabs();
  }

  async function openWhiteboardTab(board) {
    const max = tabCapacity();
    const canEdit = !!(
      board.canEdit ||
      board.ownedByMe ||
      getIsJudge?.() ||
      board.visibility === "open"
    );
    const existing = openTabs.find(
      (t) => t.kind === "whiteboard" && t.boardId === board.id,
    );
    if (existing) {
      activeId = existing.id;
      existing.board = board;
      existing.title = board.name || existing.title;
      existing.ownedByMe = !!board.ownedByMe;
      existing.canEdit = canEdit;
      renderTabs();
      return;
    }
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
      return;
    }
    const id = `board-${board.id}`;
    openTabs = [
      ...openTabs,
      {
        id,
        kind: "whiteboard",
        title: board.name || "Whiteboard",
        boardId: board.id,
        ownedByMe: !!board.ownedByMe,
        canEdit,
        board,
      },
    ];
    activeId = id;
    renderTabs();
  }

  function removeShop(shopId) {
    shops = shops.filter((s) => s.id !== shopId);
    const tab = openTabs.find((t) => t.kind === "shop" && t.shopId === shopId);
    if (tab) closeTab(tab.id);
    renderShops();
  }
  function applyShopUpdate(shop, { soft = false } = {}) {
    if (!shop?.id) return;
    const idx = shops.findIndex((s) => s.id === shop.id);
    if (idx >= 0) {
      shops[idx] = { ...shops[idx], ...shop };
    } else if (isJudge || shop.active) {
      shops = [...shops, shop];
    }
    if (!isJudge && shop.active === false) {
      shops = shops.filter((s) => s.id !== shop.id);
      const closed = openTabs.find(
        (t) => t.kind === "shop" && t.shopId === shop.id,
      );
      if (closed) closeTab(closed.id);
      renderShops();
      return;
    }
    renderShops();
    const tab = openTabs.find((t) => t.kind === "shop" && t.shopId === shop.id);
    if (!tab) return;
    tab.shop = { ...tab.shop, ...shop };
    tab.title = shop.name || tab.title;
    if (tab.id === activeId && sheetView?.applyServer) {
      sheetView.applyServer(shop, { soft });
    } else if (tab.id === activeId && !soft) {
      renderSurface();
    } else {
      renderTabChrome();
    }
  }
  function getOpenShop(shopId) {
    const tab = openTabs.find((t) => t.kind === "shop" && t.shopId === shopId);
    return tab?.shop ?? null;
  }

  function removeWhiteboard(boardId) {
    whiteboards = whiteboards.filter((b) => b.id !== boardId);
    const tab = openTabs.find(
      (t) => t.kind === "whiteboard" && t.boardId === boardId,
    );
    if (tab) closeTab(tab.id);
    renderCharacters();
  }

  function applyWhiteboardUpdate(board, opts = {}) {
    const tab = openTabs.find(
      (t) => t.kind === "whiteboard" && t.boardId === board.id,
    );
    const rosterIdx = whiteboards.findIndex((b) => b.id === board.id);

    if (rosterIdx >= 0) {
      whiteboards[rosterIdx] = {
        ...whiteboards[rosterIdx],
        name: board.name ?? whiteboards[rosterIdx].name,
        visibility: board.visibility ?? whiteboards[rosterIdx].visibility,
        archived:
          board.archived != null
            ? !!board.archived
            : whiteboards[rosterIdx].archived,
        strokeCount: board.strokeCount ?? whiteboards[rosterIdx].strokeCount,
        revision: board.revision ?? whiteboards[rosterIdx].revision,
        ownerName: board.ownerName ?? whiteboards[rosterIdx].ownerName,
        updatedAt: board.updatedAt ?? whiteboards[rosterIdx].updatedAt,
        ownedByMe: board.ownedByMe ?? whiteboards[rosterIdx].ownedByMe,
        canEdit: board.canEdit ?? whiteboards[rosterIdx].canEdit,
      };
    } else if (
      board.id &&
      (board.visibility === "public" ||
        board.visibility === "open" ||
        actorOwns(board) ||
        getIsJudge?.())
    ) {
      whiteboards = [
        {
          ...board,
          ownedByMe: !!board.ownedByMe || actorOwns(board),
          canEdit: !!board.canEdit,
        },
        ...whiteboards,
      ];
    }

    const boardMine = actorOwns(
      board,
      (rosterIdx >= 0 && whiteboards[rosterIdx].ownedByMe) || tab?.ownedByMe,
    );
    if (
      board.visibility === "private" &&
      !boardMine &&
      !getIsJudge?.() &&
      rosterIdx >= 0
    ) {
      whiteboards = whiteboards.filter((b) => b.id !== board.id);
      if (tab) closeTab(tab.id);
      renderCharacters();
      return;
    }

    if (!tab) {
      renderCharacters();
      return;
    }

    const canEdit = !!(
      board.canEdit ||
      board.ownedByMe ||
      tab.canEdit ||
      getIsJudge?.() ||
      board.visibility === "open"
    );
    tab.ownedByMe = board.ownedByMe ?? tab.ownedByMe;
    tab.canEdit = canEdit;
    const nextDocument = board.document ?? tab.board.document;
    tab.board = {
      ...tab.board,
      ...board,
      ownedByMe: tab.ownedByMe,
      canEdit,
      document: nextDocument,
      revision: board.revision ?? tab.board.revision ?? 1,
    };
    tab.title = board.name || tab.title;

    if (tab.id === activeId && sheetView) {
      if (typeof sheetView.applyBoard === "function") {
        sheetView.applyBoard(tab.board, {
          preserveFocus: opts.preserveFocus !== false,
          revision: tab.board.revision,
        });
      } else if (
        board.document &&
        typeof sheetView.applyDocument === "function"
      ) {
        sheetView.applyDocument(board.document, {
          preserveFocus: opts.preserveFocus !== false,
          revision: tab.board.revision,
        });
      } else if (typeof sheetView.setRevision === "function") {
        sheetView.setRevision(tab.board.revision);
      }
      renderTabChrome();
      renderCharacters();
      return;
    }
    renderTabChrome();
    renderCharacters();
  }

  function openFeedbackTab() {
    const existing = openTabs.find((t) => t.kind === "feedback");
    if (existing) {
      activeId = existing.id;
      renderTabs();
      void onOpenSuggestions?.();
      return;
    }
    const max = tabCapacity();
    if (openTabs.length >= max) {
      tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
      return;
    }
    openTabs = [
      ...openTabs,
      {
        id: FEEDBACK_TAB_ID,
        kind: "feedback",
        title: "Feedback",
      },
    ];
    activeId = FEEDBACK_TAB_ID;
    renderTabs();
    void onOpenSuggestions?.();
  }

  function normalizeSuggestion(raw) {
    if (!raw || typeof raw !== "object") return raw;
    const plusCount =
      typeof raw.plusCount === "number"
        ? raw.plusCount
        : typeof raw.votes === "number"
          ? raw.votes
          : 0;
    return {
      ...raw,
      plusCount,
      votes: plusCount,
    };
  }

  function setSuggestionItems(items) {
    suggestionItems = (items ?? []).map(normalizeSuggestion);
    const tab = openTabs.find((t) => t.kind === "feedback");
    if (tab && tab.id === activeId) renderSurface();
  }

  function applySuggestionEvent(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "suggestion.cleared") {
      suggestionItems = [];
      if (openTabs.some((t) => t.kind === "feedback" && t.id === activeId)) {
        renderSurface();
      }
      return;
    }
    const deletedId = msg.suggestionId ?? msg.id;
    if (msg.type === "suggestion.deleted" && deletedId) {
      suggestionItems = suggestionItems.filter(
        (item) => item.id !== deletedId,
      );
      if (openTabs.some((t) => t.kind === "feedback" && t.id === activeId)) {
        renderSurface();
      }
      return;
    }
    if (
      (msg.type === "suggestion.created" ||
        msg.type === "suggestion.updated") &&
      (msg.suggestion || msg.item)
    ) {
      const next = normalizeSuggestion(msg.suggestion || msg.item);
      const idx = suggestionItems.findIndex((item) => item.id === next.id);
      if (idx >= 0) {
        const prev = suggestionItems[idx];
        suggestionItems[idx] = {
          ...prev,
          ...next,
          votedByMe:
            typeof next.votedByMe === "boolean"
              ? next.votedByMe
              : prev.votedByMe,
          ownedByMe:
            typeof next.ownedByMe === "boolean"
              ? next.ownedByMe
              : prev.ownedByMe,
        };
      } else {
        suggestionItems = [
          {
            ...next,
            votedByMe: !!next.votedByMe,
            ownedByMe: !!next.ownedByMe,
          },
          ...suggestionItems,
        ];
      }
      if (openTabs.some((t) => t.kind === "feedback" && t.id === activeId)) {
        renderSurface();
      }
    }
  }

  function applyCharacterUpdate(character, opts = {}) {
    const nextDead = character.dead ?? undefined;
    const nextArchived =
      character.archived != null
        ? !!character.archived || !!nextDead
        : nextDead
          ? true
          : undefined;

    const tab = openTabs.find(
      (t) => t.kind === "character" && t.characterId === character.id,
    );
    if (!tab) {
      // Roster refresh only.
      const idx = characters.findIndex((c) => c.id === character.id);
      if (idx >= 0) {
        const dead = nextDead ?? characters[idx].dead;
        characters[idx] = {
          ...characters[idx],
          name: character.name,
          class: character.class ?? characters[idx].class,
          level: character.level ?? characters[idx].level,
          archived:
            nextArchived ??
            (!!dead || !!characters[idx].archived),
          dead: !!dead,
          inheritanceClaimed:
            character.inheritanceClaimed ??
            characters[idx].inheritanceClaimed,
          stash: character.stash ?? characters[idx].stash,
          revision: character.revision ?? characters[idx].revision,
          ownerName: character.ownerName ?? characters[idx].ownerName,
          updatedAt: character.updatedAt,
        };
        renderCharacters();
      }
      return;
    }
    const canEdit = !!(
      character.canEdit ||
      character.ownedByMe ||
      tab.canEdit ||
      getIsJudge?.()
    );
    tab.ownedByMe = character.ownedByMe ?? tab.ownedByMe;
    tab.canEdit = canEdit;
    const nextDocument = character.document ?? tab.character.document;
    tab.character = {
      ...tab.character,
      ...character,
      ownedByMe: tab.ownedByMe,
      canEdit,
      document: nextDocument,
      revision: character.revision ?? tab.character.revision ?? 1,
    };
    tab.title = character.name || tab.title;

    // Also keep roster row in sync when the sheet is open.
    const rosterIdx = characters.findIndex((c) => c.id === character.id);
    if (rosterIdx >= 0) {
      const dead = nextDead ?? characters[rosterIdx].dead;
      characters[rosterIdx] = {
        ...characters[rosterIdx],
        name: character.name ?? characters[rosterIdx].name,
        class: character.class ?? characters[rosterIdx].class,
        level: character.level ?? characters[rosterIdx].level,
        archived:
          nextArchived ??
          (!!dead || !!characters[rosterIdx].archived),
        dead: !!dead,
        inheritanceClaimed:
          character.inheritanceClaimed ??
          characters[rosterIdx].inheritanceClaimed,
        stash: character.stash ?? characters[rosterIdx].stash,
        revision: character.revision ?? characters[rosterIdx].revision,
        ownerName: character.ownerName ?? characters[rosterIdx].ownerName,
        updatedAt: character.updatedAt ?? characters[rosterIdx].updatedAt,
      };
    }

    if (tab.id === activeId && sheetView) {
      // Soft/in-place: judge editing others + players receiving live WS patches.
      if (character.document && typeof sheetView.applyDocument === "function") {
        sheetView.applyDocument(character.document, {
          preserveFocus: opts.preserveFocus !== false,
          revision: tab.character.revision,
        });
      } else if (typeof sheetView.setRevision === "function") {
        sheetView.setRevision(tab.character.revision);
      }
      renderTabChrome();
      if (rosterIdx >= 0) renderCharacters();
      return;
    }
    renderTabChrome();
    if (rosterIdx >= 0) renderCharacters();
  }

  function enforceCapacity() {
    const max = tabCapacity();
    const active = openTabs.find((t) => t.id === activeId) ?? null;
    // Rebuilding the active character sheet cancels its pending autosave.
    const refresh = active?.kind === "character" ? renderTabChrome : renderTabs;
    if (openTabs.length <= max) {
      refresh();
      return;
    }
    const others = openTabs.filter((t) => t.id !== activeId);
    const room = Math.max(0, max - (active ? 1 : 0));
    const keptOthers = room ? others.slice(-room) : [];
    if (others.some(t => t.kind === "map" && !keptOthers.includes(t)) && !closeMap()) return;
    openTabs = active ? [...keptOthers, active] : keptOthers;
    if (!openTabs.some((t) => t.id === activeId)) {
      activeId = openTabs.at(-1)?.id ?? null;
    }
    refresh();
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

  function groupedParts(roll) {
    return Array.isArray(roll.parts) && roll.parts.length > 1 ? roll.parts : null;
  }

  function formatRollPart(part) {
    const mod = Number(part.modifier) || 0;
    return `${part.formula} [${(part.results || []).join(", ")}]${formatMod(mod)} = ${part.total}`;
  }

  function landDice(roll) {
    if (!diceLayer) return;
    const cluster = document.createElement("div");
    cluster.className = "dice-cluster";
    cluster.style.left = `${12 + Math.random() * 55}%`;
    cluster.style.top = `${18 + Math.random() * 45}%`;

    const parts = groupedParts(roll);
    const label = document.createElement("div");
    label.className = "dice-cluster-label";
    label.textContent = parts
      ? roll.roller
      : `${roll.roller} · ${roll.formula}`;
    cluster.append(label);

    for (const face of facesForRoll(roll)) {
      const die = document.createElement("span");
      die.className = `die ${dieShapeClass(face.sides)}`;
      die.dataset.sides = String(face.sides);
      die.title = `d${face.sides}`;
      die.textContent = String(face.value);
      cluster.append(die);
    }

    if (!parts) {
      const total = document.createElement("div");
      total.className = "dice-total";
      const mod = Number(roll.modifier) || 0;
      total.textContent = `${formatMod(mod)} = ${roll.total}`.trim();
      cluster.append(total);
    }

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
    const parts = groupedParts(roll);
    if (parts) {
      li.innerHTML = `<details class="roll-group"><summary class="roll-carrot"><span class="carrot" aria-hidden="true"></span> <strong></strong> <span class="when"></span></summary><span class="results"></span></details>`;
      li.querySelector("strong").textContent = roll.roller;
      li.querySelector(".results").textContent = parts.map(formatRollPart).join(" · ");
    } else {
      li.innerHTML = `<strong></strong> <span class="formula"></span> <span class="results"></span> <span class="when"></span>`;
      li.querySelector("strong").textContent = roll.roller;
      li.querySelector(".formula").textContent = roll.formula;
      const mod = Number(roll.modifier) || 0;
      li.querySelector(".results").textContent =
        `[${(roll.results || []).join(", ")}]${formatMod(mod)} = ${roll.total}`;
    }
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
    const twoD6 = document.createElement("button");
    twoD6.type = "button";
    twoD6.className = "die-btn die-btn-wide die-btn-shape die-d6";
    twoD6.textContent = "2d6";
    twoD6.title = "Roll 2d6";
    twoD6.addEventListener("click", () => onRollRequest?.("2d6"));
    diceTray.append(twoD6);
    for (const sides of POLYHEDRAL) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `die-btn die-btn-shape ${dieShapeClass(sides)}`;
      btn.textContent = `d${sides}`;
      btn.title = `Roll 1d${sides}`;
      btn.addEventListener("click", () => onRollRequest?.(`1d${sides}`));
      diceTray.append(btn);
    }

    const form = document.createElement("form");
    form.className = "dice-custom";
    form.innerHTML = `
      <label class="visually-hidden" for="dice-formula">Custom dice formula</label>
      <input id="dice-formula" name="formula" type="text" maxlength="64"
        placeholder="3d6+1" autocomplete="off" spellcheck="false" />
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
  createShopBtn?.addEventListener("click", () => onCreateShop?.());
  feedbackBtn?.addEventListener("click", () => openFeedbackTab());
  root.querySelector("#open-map")?.addEventListener("click", () => {
    const id = "tab-map";
    if (!openTabs.some(t => t.id === id)) {
      const max = tabCapacity();
      if (openTabs.length >= max) {
        tabBudget.textContent = `Tab limit ${max} for this screen width — close a tab first`;
        return;
      }
      openTabs.push({ id, kind: "map", title: "Map" });
    }
    activateTab(id);
  });

  document.addEventListener("click", (event) => {
    if (!playerEditOwnerId) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".player-edit-wrap")) return;
    closePlayerEditMenu();
    renderCharacters();
  });

  document.addEventListener("click", (event) => {
    if (!manageDocKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".doc-manage-wrap")) return;
    closeManageMenu();
    renderCharacters();
  });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(enforceCapacity, 120);
  });

  function getOpenCharacter(characterId) {
    const tab = openTabs.find(
      (t) => t.kind === "character" && t.characterId === characterId,
    );
    return tab?.character ?? null;
  }

  function getOpenNote(noteId) {
    const tab = openTabs.find((t) => t.kind === "note" && t.noteId === noteId);
    return tab?.note ?? null;
  }

  function getOpenWhiteboard(boardId) {
    const tab = openTabs.find(
      (t) => t.kind === "whiteboard" && t.boardId === boardId,
    );
    return tab?.board ?? null;
  }

  return {
    mount() {
      buildDiceTray();
      setPresence([], null);
      renderCharacters();
      renderShops();
      renderTabs();
    },
    setPresence,
    setCharacters,
    setNotes,
    setShops,
    setWhiteboards,
    setJudgeMode,
    setSelfPlayerId,
    getOpenCharacter,
    getOpenShop,
    getOpenNote,
    getOpenWhiteboard,
    openCharacterTab,
    openShopTab,
    openNoteTab,
    openWhiteboardTab,
    removeCharacter,
    removeShop,
    removeNote,
    removeWhiteboard,
    openFeedbackTab,
    setSuggestionItems,
    applySuggestionEvent,
    applyCharacterUpdate,
    applyShopUpdate,
    applyNoteUpdate,
    applyWhiteboardUpdate,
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
