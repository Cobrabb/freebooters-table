/**
 * RetroTool-style suggestion cards: short notes + +1 on others.
 */

/**
 * @param {{
 *   mount: HTMLElement;
 *   items: any[];
 *   onCreate: (body: string) => void | Promise<void>;
 *   onUpvote: (id: string) => void | Promise<void>;
 * }} opts
 */
export function renderFeedbackBoard({
  mount,
  items,
  isJudge = false,
  onCreate,
  onUpvote,
  onRemove,
}) {
  const root = document.createElement("div");
  root.className = "feedback-board";

  const header = document.createElement("header");
  header.className = "feedback-header";
  header.innerHTML = `<h2>Suggestions</h2>
    <p class="feedback-lede">Short notes for the table. +1 cards you agree with.</p>`;

  const form = document.createElement("form");
  form.className = "feedback-compose";
  form.innerHTML = `
    <label class="visually-hidden" for="feedback-body">New suggestion</label>
    <textarea id="feedback-body" name="body" maxlength="280" rows="2"
      placeholder="Add a short suggestion…" required></textarea>
    <button type="submit" class="ghost-btn feedback-submit">Post</button>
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

  function cardEl(item) {
    const card = document.createElement("article");
    card.className = "feedback-card";
    card.setAttribute("role", "listitem");
    card.dataset.id = item.id;
    if (item.ownedByMe) card.classList.add("mine");
    if (item.votedByMe) card.classList.add("voted");

    const body = document.createElement("p");
    body.className = "feedback-card-body";
    body.textContent = item.body;

    const meta = document.createElement("div");
    meta.className = "feedback-card-meta";

    const author = document.createElement("span");
    author.className = "feedback-author";
    author.textContent = item.authorName || "Player";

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

    meta.append(author, vote);
    if (isJudge) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost-btn danger-btn feedback-remove";
      remove.textContent = "Remove";
      remove.title = "Judge: remove this suggestion";
      remove.addEventListener("click", () => onRemove?.(item.id));
      meta.append(remove);
    }
    card.append(body, meta);
    return card;
  }

  const sorted = [...(items ?? [])].sort((a, b) => {
    const av = a.plusCount ?? a.votes ?? 0;
    const bv = b.plusCount ?? b.votes ?? 0;
    const voteDiff = bv - av;
    if (voteDiff !== 0) return voteDiff;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });

  if (sorted.length === 0) {
    const empty = document.createElement("p");
    empty.className = "feedback-empty";
    empty.textContent = "No suggestions yet — post the first note.";
    list.append(empty);
  } else {
    list.append(...sorted.map(cardEl));
  }

  root.append(header, form, list);
  mount.replaceChildren(root);

  return {
    destroy() {
      root.remove();
    },
  };
}
