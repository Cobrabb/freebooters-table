import {
  creatureMarkdownFilename,
  downloadTreasureMarkdown,
  dungeonMarkdownFilename,
  formatCreatureMarkdown,
  formatDungeonMarkdown,
  formatTreasureMarkdown,
} from "./treasure-md.js";
import {
  collapsedResultSummary,
  renderCreatureDetail,
  renderDiceDetail,
  renderDungeonDetail,
  renderTreasureLines,
} from "./judge-results.js";

export function createMobileResults() {
  const recentResults = document.getElementById("recent-results");
  const resultOverlay = document.getElementById("result-overlay");
  const resultMdBtn = document.getElementById("result-md");
  const resultCloseBtn = document.getElementById("result-close");
  const resultDetail = document.getElementById("result-detail");
  const resultError = document.getElementById("result-error");

  let resultSeq = 0;
  let activeResultId = null;
  /** @type {Array<{ id: string, type: "treasure" | "dungeon" | "creature" | "dice", damage?: string, amount?: number, wealthy?: boolean, column?: string, lines?: object[], origin?: string, uniqueAreas?: number, dungeon?: object, nameChoice?: string, category?: string, size?: string, wild?: boolean, creature?: object, roll?: object }>} */
  let results = [];

  function setResultError(message) {
    if (!resultError) return;
    resultError.textContent = message || "";
    resultError.hidden = !message;
  }

  function closeResultOverlay() {
    activeResultId = null;
    if (resultOverlay) resultOverlay.hidden = true;
    resultDetail?.replaceChildren();
    if (resultDetail) resultDetail.scrollTop = 0;
    if (resultMdBtn) resultMdBtn.hidden = true;
    setResultError("");
  }

  function resultById(id) {
    return results.find((item) => item.id === id) ?? null;
  }

  function renderResults() {
    if (!recentResults) return;
    recentResults.replaceChildren();
    for (const result of results) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mobile-result";
      button.dataset.resultId = result.id;
      const carrot = document.createElement("span");
      carrot.className = "carrot";
      carrot.setAttribute("aria-hidden", "true");
      const summary = document.createElement("span");
      summary.className = "mobile-result__summary";
      summary.textContent = collapsedResultSummary(result);
      button.append(carrot, summary);
      button.addEventListener("click", () => openResult(result.id));
      recentResults.append(button);
    }
  }

  function addResult(result) {
    resultSeq += 1;
    results.unshift({ id: `result-${resultSeq}`, ...result });
    renderResults();
  }

  function addDiceRoll(roll) {
    if (!roll) return;
    if (roll.id && results.some((item) => item.type === "dice" && item.roll?.id === roll.id)) {
      return;
    }
    addResult({ type: "dice", roll });
  }

  function openResult(id) {
    const result = resultById(id);
    if (!result || !resultOverlay || !resultDetail) return;
    activeResultId = result.id;
    if (resultMdBtn) resultMdBtn.hidden = result.type === "dice";
    resultDetail.replaceChildren();
    if (result.type === "dice") {
      resultDetail.append(renderDiceDetail(result.roll, "mobile-dice-parts"));
    } else if (result.type === "treasure") {
      resultDetail.append(
        renderTreasureLines(result.lines, {
          batch: "mobile-treasure__batch",
          item: "mobile-treasure__item",
          value: "mobile-treasure__value",
        }),
      );
    } else if (result.type === "creature") {
      resultDetail.append(
        renderCreatureDetail(result.creature, {
          wrap: "dungeon-results",
          overview: "dungeon-overview",
          notation: "creature-notation",
        }),
      );
    } else {
      resultDetail.append(
        renderDungeonDetail(result.dungeon, {
          wrap: "dungeon-results",
          overview: "dungeon-overview",
          room: "dungeon-room",
        }),
      );
    }
    setResultError("");
    resultOverlay.hidden = false;
    resultDetail.scrollTop = 0;
  }

  async function downloadActiveResult() {
    const result = resultById(activeResultId);
    if (!result) return;
    try {
      if (result.type === "treasure") {
        await downloadTreasureMarkdown(formatTreasureMarkdown([result]));
      } else if (result.type === "dungeon") {
        await downloadTreasureMarkdown(
          formatDungeonMarkdown(result),
          dungeonMarkdownFilename(),
        );
      } else if (result.type === "creature") {
        await downloadTreasureMarkdown(
          formatCreatureMarkdown(result),
          creatureMarkdownFilename(),
        );
      } else {
        return;
      }
      setResultError("");
    } catch (err) {
      setResultError(err instanceof Error ? err.message : "Download failed");
    }
  }

  resultMdBtn?.addEventListener("click", () => {
    downloadActiveResult().catch((err) => {
      setResultError(err instanceof Error ? err.message : "Download failed");
    });
  });
  resultCloseBtn?.addEventListener("click", () => {
    closeResultOverlay();
  });
  resultOverlay?.addEventListener("click", (event) => {
    if (event.target === resultOverlay) closeResultOverlay();
  });

  function reset() {
    results = [];
    recentResults?.replaceChildren();
    closeResultOverlay();
  }

  return { addResult, addDiceRoll, reset };
}
