/**
 * RetroTool-style suggestion cards: short notes + +1 on others.
 * Compose and edits require an explicit Save — no click-outside dismiss.
 */

/**
 * @param {{
 *   mount: HTMLElement;
 *   items: any[];
 *   isJudge?: boolean;
 *   onCreate: (body: string) => void | Promise<void>;
 *   onUpvote: (id: string) => void | Promise<void>;
 *   onEdit?: (id: string, body: string) => void | Promise<void>;
 *   onRemove?: (id: string) => void | Promise<void>;
 *   onClearAll?: () => void | Promise<void>;
 * }} opts
 */
export function renderFeedbackBoard({
  mount,
  items,
  isJudge = false,
  onCreate,
  onUpvote,
  onEdit,
  onRemove,
  onClearAll,
}) {
  const root = document.createElement("div");
  root.className = "feedback-board";

  const header = document.createElement("header");
  header.className = "feedback-header";
  header.innerHTML = `<h2>Feedback</h2>`;
  if (isJudge) {
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "ghost-btn danger-btn feedback-clear";
    clearBtn.textContent = "Clear All Suggestions";
    clearBtn.addEventListener("click", () => onClearAll?.());
    header.append(clearBtn);
  }

  const form = document.createElement("form");
  form.className = "feedback-compose";
  form.innerHTML = `
    <label class="visually-hidden" for="feedback-body">New suggestion</label>
    <textarea id="feedback-body" name="body" maxlength="280" rows="2"
      placeholder="Add a short suggestion…" required></textarea>
    <button type="submit" class="primary-btn feedback-submit">Save</button>
  `;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const area = form.querySelector("textarea");
    const body = (area?.value || "").trim();
    if (!body) return;
    area.value = "";
    void onCreate?.(body);
  });

  const list = document.createElement("div");
  list.className = "feedback-grid";
  list.setAttribute("role", "list");

  /** @type {string | null} */
  let editingId = null;

  function stopEditing() {
    editingId = null;
    remountCards();
  }

  function cardEl(item) {
    const card = document.createElement("article");
    card.className = "feedback-card";
    card.setAttribute("role", "listitem");
    card.dataset.id = item.id;
    if (item.ownedByMe) card.classList.add("mine");
    if (item.votedByMe) card.classList.add("voted");
    if (editingId === item.id) card.classList.add("editing");

    const meta = document.createElement("div");
    meta.className = "feedback-card-meta";

    const author = document.createElement("span");
    author.className = "feedback-author";
    author.textContent = item.authorName || "Player";

    if (editingId === item.id && item.ownedByMe) {
      const editor = document.createElement("form");
      editor.className = "feedback-edit";
      editor.innerHTML = `
        <label class="visually-hidden" for="feedback-edit-${item.id}">Edit suggestion</label>
        <textarea id="feedback-edit-${item.id}" name="body" maxlength="280" rows="3" required></textarea>
        <div class="feedback-edit-actions">
          <button type="submit" class="primary-btn feedback-save">Save</button>
          <button type="button" class="ghost-btn feedback-cancel">Cancel</button>
        </div>
      `;
      const area = editor.querySelector("textarea");
      area.value = item.body || "";
      editor.addEventListener("submit", (event) => {
        event.preventDefault();
        const next = (area?.value || "").trim();
        if (!next) return;
        editingId = null;
        void onEdit?.(item.id, next);
      });
      editor
        .querySelector(".feedback-cancel")
        ?.addEventListener("click", () => stopEditing());
      // No document click-outside listener — only Save / Cancel leave edit mode.
      meta.append(author);
      card.append(editor, meta);
      queueMicrotask(() => area?.focus());
      return card;
    }

    const body = document.createElement("p");
    body.className = "feedback-card-body";
    body.textContent = item.body;

    const actions = document.createElement("div");
    actions.className = "feedback-card-actions";

    const vote = document.createElement("button");
    vote.type = "button";
    vote.className = "feedback-vote";
    vote.disabled = !!item.ownedByMe;
    vote.title = item.ownedByMe
      ? "You can’t +1 your own card"
      : item.votedByMe
        ? "Remove your +1"
        : "+1 this suggestion";
    vote.innerHTML = `<span class="feedback-vote-mark" aria-hidden="true">+1</span>
      <span class="feedback-vote-count"></span>`;
    vote.querySelector(".feedback-vote-count").textContent = String(
      item.plusCount ?? item.votes ?? 0,
    );
    if (!item.ownedByMe) {
      vote.addEventListener("click", () => onUpvote?.(item.id));
    }
    actions.append(vote);

    if (item.ownedByMe) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "ghost-btn feedback-edit-btn";
      edit.textContent = "Edit";
      edit.title = "Edit your suggestion";
      edit.addEventListener("click", () => {
        editingId = item.id;
        remountCards();
      });
      actions.append(edit);
    }

    if (isJudge) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost-btn danger-btn feedback-remove";
      remove.textContent = "Delete";
      remove.title = "Judge: delete this suggestion";
      remove.addEventListener("click", () => onRemove?.(item.id));
      actions.append(remove);
    }

    meta.append(author, actions);
    card.append(body, meta);
    return card;
  }

  function sortedItems() {
    return [...(items ?? [])].sort((a, b) => {
      const av = a.plusCount ?? a.votes ?? 0;
      const bv = b.plusCount ?? b.votes ?? 0;
      const voteDiff = bv - av;
      if (voteDiff !== 0) return voteDiff;
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }

  function remountCards() {
    list.replaceChildren();
    const sorted = sortedItems();
    if (sorted.length === 0) {
      const empty = document.createElement("p");
      empty.className = "feedback-empty";
      empty.textContent = "No suggestions yet — save the first note.";
      list.append(empty);
      return;
    }
    list.append(...sorted.map(cardEl));
  }

  remountCards();
  root.append(header, form, list);
  mount.replaceChildren(root);

  return {
    destroy() {
      root.remove();
    },
  };
}
