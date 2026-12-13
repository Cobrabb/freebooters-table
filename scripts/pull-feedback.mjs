#!/usr/bin/env node
/**
 * Pull site suggestions → classify → durable GitHub Issues (multi-id capable).
 * Site cards stay until a ticket is completed.
 *
 * Smoke (fetch + classify only; no tickets, no deletes):
 *   npm run feedback:smoke
 *
 * Real pull (one Issue per unmapped card; does NOT delete from site):
 *   npm run feedback:pull
 *
 * Bundle several site cards into one Issue (same product feature):
 *   npm run feedback:create -- --title "Player Notes" <id> <id…>
 *   node scripts/pull-feedback.mjs --create --title "Player Notes" <id> <id…>
 *
 * Attach more cards onto an existing open Issue:
 *   npm run feedback:link -- <issue#> <id> <id…>
 *   node scripts/pull-feedback.mjs --link <issue#> <id> <id…>
 *
 * Complete (close Issue, then judge-DELETE every linked suggestion id):
 *   npm run feedback:complete -- <issue#>
 *
 * Env: FEEDBACK_BASE_URL, JUDGE_PIN, GITHUB_REPO; gh auth for Issue modes.
 * Durable store = GitHub Issues. Optional gitignored mirror: data/feedback-archive/.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_BASE = "https://freebooters-table.fly.dev";
const DEFAULT_REPO = "Cobrabb/freebooters-table";
const SESSION_COOKIE = "ft_session";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDS_MARKER_RE = /<!--\s*suggestion-ids:\s*([0-9a-f,\s-]+)\s*-->/i;
const ID_MARKER_RE = /<!--\s*suggestion-id:\s*([0-9a-f-]{36})\s*-->/gi;
const ID_LINE_RE = /\*\*Suggestion id:\*\*\s*`?([0-9a-f-]{36})`?/gi;
const LINKED_BULLET_RE = /^-\s*`([0-9a-f-]{36})`\s*$/gim;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVE_DIR = join(ROOT, "data", "feedback-archive");

const { values: args, positionals } = parseArgs({
  options: {
    smoke: { type: "boolean", default: false },
    complete: { type: "string" },
    link: { type: "boolean", default: false },
    create: { type: "boolean", default: false },
    title: { type: "string" },
    base: { type: "string" },
    pin: { type: "string" },
    repo: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: true,
});

if (args.help) {
  console.log(`Usage:
  npm run feedback:smoke
  npm run feedback:pull
  npm run feedback:create -- [--title "Feature name"] <suggestion-id> [id…]
  npm run feedback:link -- <issue#> <suggestion-id> [id…]
  npm run feedback:complete -- <issue#>

  --smoke              Fetch + classify only (no Issues, no deletes)
  --create             Create one Issue covering multiple suggestion ids
  --link               Attach suggestion id(s) onto an existing open Issue
  --complete N         Close issue N, then DELETE all linked ids from the site
  --title              Title override for --create (recommended for multi-id)
  --base / --pin / --repo   Overrides (or FEEDBACK_BASE_URL / JUDGE_PIN / GITHUB_REPO)

One product feature can cover several site cards. Issue bodies carry a list of
suggestion uuids; feedback:complete deletes every linked id.`);
  process.exit(0);
}

const smoke = Boolean(args.smoke);
const doLink = Boolean(args.link);
const doCreate = Boolean(args.create);
const completeIssue =
  args.complete !== undefined && String(args.complete).trim() !== ""
    ? String(args.complete).replace(/^#/, "").trim()
    : null;
const titleOverride =
  args.title !== undefined && String(args.title).trim() !== ""
    ? String(args.title).trim()
    : null;

const baseUrl = (args.base || process.env.FEEDBACK_BASE_URL || DEFAULT_BASE).replace(
  /\/$/,
  "",
);
const judgePin = args.pin || process.env.JUDGE_PIN || "787878";
const repo = args.repo || process.env.GITHUB_REPO || DEFAULT_REPO;

const modeCount = [smoke, Boolean(completeIssue), doLink, doCreate].filter(Boolean).length;
if (modeCount > 1) {
  console.error("Use only one of: --smoke, --complete, --link, --create (or plain pull).");
  process.exit(1);
}

/** @type {Map<string, string>} */
const cookies = new Map();

/**
 * @param {Response} res
 */
function storeCookies(res) {
  const raw =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];
  const list =
    raw.length > 0
      ? raw
      : (() => {
          const single = res.headers.get("set-cookie");
          return single ? [single] : [];
        })();
  for (const line of list) {
    const pair = line.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!name) continue;
    cookies.set(name, decodeURIComponent(value));
  }
}

function cookieHeader() {
  return [...cookies.entries()]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function api(path, init = {}) {
  const headers = new Headers(init.headers);
  const jar = cookieHeader();
  if (jar) headers.set("Cookie", jar);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  storeCookies(res);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, json, text };
}

async function loginJudge({ requireJudge }) {
  const auth = await api("/auth/pin", {
    method: "POST",
    body: JSON.stringify({ pin: judgePin }),
  });
  if (!auth.res.ok || !auth.json?.ok) {
    throw new Error(
      `Auth failed (${auth.res.status}): ${auth.text || JSON.stringify(auth.json)}`,
    );
  }
  if (!cookies.has(SESSION_COOKIE)) {
    throw new Error("Auth succeeded but no ft_session cookie was set");
  }
  if (requireJudge && !auth.json.isJudge) {
    throw new Error(
      "Session is not judge — set JUDGE_PIN (needed for site deletes on --complete)",
    );
  }
  return auth.json;
}

/**
 * @param {{ body: string, plusCount?: number }} item
 * @returns {{ kind: "complete" | "loose", reason: string }}
 */
function classifyFeedback(item) {
  const body = String(item.body || "").trim();
  const words = body.split(/\s+/).filter(Boolean);
  const plus = Number(item.plusCount) || 0;

  if (!body) {
    return { kind: "loose", reason: "Empty body — nothing to build from." };
  }

  const bugSignals =
    /\b(bug|broken|crash|error|fails?|failing|doesn't|dont|don't|do not|does not|can't|cannot|won't|will not|missing|wrong|incorrect|glitch|freeze|stuck|regression)\b/i.test(
      body,
    );
  const featureSignals =
    /\b(add|allow|support|show|display|let(?:'s| us)?|need|should|please|option|button|toggle|filter|export|import|rename|move|sort|search|undo|redo)\b/i.test(
      body,
    );
  const vagueSignals =
    /\b(maybe|somehow|something|kinda|kind of|sort of|cool if|would be nice|nice to have|idea|vibes?|whatever|etc\.?|stuff|things?)\b/i.test(
      body,
    ) || /\?$/.test(body.trim());
  const hasWhere =
    /\b(sheet|chargen|character|dice|tray|sidebar|feedback|suggestions?|tab|judge|stash|archive|moves?|playbook|roll|presence|table|pin|login|mobile|desktop|ui|screen|menu|panel|modal)\b/i.test(
      body,
    );
  const hasOutcome =
    /\b(so that|so we|when|if|instead of|rather than|currently|expected|should (?:be|show|allow|work)|want to|need to)\b/i.test(
      body,
    );

  if (words.length <= 4 && !bugSignals) {
    return {
      kind: "loose",
      reason: "Too short / under-specified — needs definition before building.",
    };
  }

  if (vagueSignals && !bugSignals) {
    return {
      kind: "loose",
      reason: "Sounds like a wish or open question, not a ready request.",
    };
  }

  if (bugSignals && (hasWhere || words.length >= 6 || hasOutcome)) {
    return {
      kind: "complete",
      reason: "Reads as a concrete bug report with enough context to investigate.",
    };
  }

  if (
    featureSignals &&
    hasWhere &&
    (hasOutcome || words.length >= 10) &&
    !vagueSignals
  ) {
    return {
      kind: "complete",
      reason: "Clear feature ask with UI/context and enough detail to scope.",
    };
  }

  if (bugSignals && !hasWhere && words.length < 8) {
    return {
      kind: "loose",
      reason: "Bug-ish but thin — needs repro / location before treating as ready.",
    };
  }

  if (plus >= 3 && featureSignals && !hasWhere) {
    return {
      kind: "loose",
      reason: "Upvoted idea still lacks where/how — mark needs definition.",
    };
  }

  return {
    kind: "loose",
    reason:
      "Borderline or incomplete — prefer needs-definition over treating as ready backlog.",
  };
}

/**
 * @param {Array<{ kind: string, reason: string }>} classifications
 */
function combineClassifications(classifications) {
  if (classifications.length === 0) {
    return { kind: "loose", reason: "No items to classify." };
  }
  if (classifications.every((c) => c.kind === "complete")) {
    return {
      kind: "complete",
      reason: classifications.map((c) => c.reason).join(" · "),
    };
  }
  const loose = classifications.filter((c) => c.kind === "loose");
  return {
    kind: "loose",
    reason:
      loose.length === classifications.length
        ? loose.map((c) => c.reason).join(" · ")
        : `Mixed bundle — treat as needs-definition (${loose.length}/${classifications.length} loose).`,
  };
}

/**
 * @param {string[]} argv
 */
function runGh(argv) {
  const result = spawnSync("gh", argv, {
    encoding: "utf8",
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    const err = (result.stderr || result.stdout || "").trim();
    throw new Error(`gh ${argv.join(" ")} failed (${result.status}): ${err}`);
  }
  return (result.stdout || "").trim();
}

function ensureLabels() {
  const needed = [
    {
      name: "from-feedback",
      color: "0E8A16",
      description: "Pulled from live site suggestions",
    },
    {
      name: "needs-definition",
      color: "FBCA04",
      description: "Loose idea — not ready to build until scoped",
    },
  ];
  for (const label of needed) {
    const check = spawnSync(
      "gh",
      ["label", "list", "--repo", repo, "--search", label.name, "--json", "name"],
      { encoding: "utf8", env: process.env },
    );
    if (check.status === 0) {
      try {
        const found = JSON.parse(check.stdout || "[]");
        if (Array.isArray(found) && found.some((l) => l.name === label.name)) {
          continue;
        }
      } catch {
        /* create below */
      }
    }
    const create = spawnSync(
      "gh",
      [
        "label",
        "create",
        label.name,
        "--repo",
        repo,
        "--color",
        label.color,
        "--description",
        label.description,
        "--force",
      ],
      { encoding: "utf8", env: process.env },
    );
    if (create.status !== 0) {
      console.warn(
        `Warning: could not ensure label ${label.name}: ${(create.stderr || "").trim()}`,
      );
    }
  }
}

/**
 * @param {string} raw
 * @returns {string}
 */
function normalizeUuid(raw) {
  const id = String(raw || "").trim();
  if (!UUID_RE.test(id)) {
    throw new Error(`Not a suggestion uuid: ${raw}`);
  }
  return id.toLowerCase();
}

/**
 * Extract all linked suggestion ids from an Issue body (multi + legacy single).
 * @param {string} body
 * @returns {string[]}
 */
function extractSuggestionIds(body) {
  /** @type {Set<string>} */
  const ids = new Set();
  const text = String(body || "");

  const multi = text.match(IDS_MARKER_RE);
  if (multi?.[1]) {
    for (const part of multi[1].split(",")) {
      const id = part.trim();
      if (UUID_RE.test(id)) ids.add(id.toLowerCase());
    }
  }

  for (const re of [ID_MARKER_RE, ID_LINE_RE, LINKED_BULLET_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[1] && UUID_RE.test(m[1])) ids.add(m[1].toLowerCase());
    }
  }

  return [...ids];
}

/**
 * @param {string[]} ids
 */
function idsMarker(ids) {
  return `<!-- suggestion-ids: ${ids.join(",")} -->`;
}

/**
 * @param {object} item
 */
function formatItemSection(item) {
  const id = String(item.id);
  return [
    `### \`${id}\``,
    "",
    String(item.body || "").trim() || "(empty)",
    "",
    `- **Author:** ${item.authorName || "Player"}`,
    `- **Author id:** ${item.authorId || "(unknown)"}`,
    `- **+1 count:** ${item.plusCount ?? item.votes ?? 0}`,
    `- **Created:** ${item.createdAt || "(unknown)"}`,
    `- **Updated:** ${item.updatedAt || "(unknown)"}`,
  ].join("\n");
}

/**
 * @param {{
 *   items: object[],
 *   classification: { kind: string, reason: string },
 *   title?: string | null,
 * }} opts
 */
function buildIssueBody({ items, classification, title: _title }) {
  const ids = items.map((i) => String(i.id));
  const isLoose = classification.kind === "loose";
  return [
    idsMarker(ids),
    "",
    "## Original feedback",
    "",
    ...items.flatMap((item, idx) => [
      ...(idx > 0 ? [""] : []),
      formatItemSection(item),
    ]),
    "",
    "## Linked suggestion ids",
    "",
    ...ids.map((id) => `- \`${id}\``),
    "",
    `- **Source:** ${baseUrl}`,
    `- **Count:** ${ids.length}`,
    "",
    "## Classification",
    "",
    `- **Kind:** ${isLoose ? "loose idea (needs definition)" : "complete request"}`,
    `- **Reason:** ${classification.reason}`,
    "",
    isLoose
      ? "_Not ready to build_ — clarify scope, acceptance criteria, and UI location before implementing."
      : "_Treat as a defined backlog candidate_ — still review before building.",
    "",
    "## Site cleanup",
    "",
    "Linked cards stay on the live site until this Issue is completed:",
    "",
    "```bash",
    "npm run feedback:complete -- <this-issue-number>",
    "```",
    "",
    "That closes this Issue and judge-DELETEs **all** linked suggestion ids from the site.",
    "",
    "Attach more cards later:",
    "",
    "```bash",
    "npm run feedback:link -- <this-issue-number> <suggestion-id> [id…]",
    "```",
    "",
    "---",
    `_Updated by \`scripts/pull-feedback.mjs\` on ${new Date().toISOString()}_`,
  ].join("\n");
}

/**
 * @param {object[]} items
 * @param {{ kind: string, reason: string }} classification
 * @param {string | null} [title]
 */
function createIssueFromItems(items, classification, title = null) {
  if (items.length === 0) throw new Error("No suggestions to create an Issue from");
  const isLoose = classification.kind === "loose";
  const titleBase =
    title ||
    String(items[0].body || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72) ||
    "Feedback";
  const issueTitle = isLoose
    ? `[Needs definition] ${titleBase}`
    : `[Feedback] ${titleBase}`;

  const labels = ["from-feedback"];
  if (isLoose) labels.push("needs-definition");
  else if (
    items.some((item) =>
      /\b(bug|broken|crash|error|fails?|doesn't|dont|don't|do not|does not|wrong|incorrect)\b/i.test(
        item.body || "",
      ),
    )
  ) {
    labels.push("bug");
  } else {
    labels.push("enhancement");
  }

  const body = buildIssueBody({ items, classification, title });
  return runGh([
    "issue",
    "create",
    "--repo",
    repo,
    "--title",
    issueTitle,
    "--body",
    body,
    ...labels.flatMap((l) => ["--label", l]),
  ]);
}

/**
 * @returns {Map<string, { url: string, number: number, body: string }>}
 */
function loadOpenFeedbackIssues() {
  /** @type {Map<string, { url: string, number: number, body: string }>} */
  const byId = new Map();
  const raw = runGh([
    "issue",
    "list",
    "--repo",
    repo,
    "--label",
    "from-feedback",
    "--state",
    "open",
    "--limit",
    "200",
    "--json",
    "number,url,body",
  ]);
  let issues = [];
  try {
    issues = JSON.parse(raw || "[]");
  } catch {
    throw new Error("Could not parse gh issue list JSON");
  }
  for (const issue of issues) {
    for (const id of extractSuggestionIds(issue.body || "")) {
      byId.set(id, {
        url: issue.url,
        number: issue.number,
        body: issue.body || "",
      });
    }
  }
  return byId;
}

/**
 * @param {object} record
 */
function writeArchive(record) {
  mkdirSync(ARCHIVE_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const ids = Array.isArray(record.suggestionIds)
    ? record.suggestionIds
    : record.suggestionId
      ? [record.suggestionId]
      : ["unknown"];
  const slug = String(ids[0] || "unknown").slice(0, 8);
  const path = join(ARCHIVE_DIR, `${stamp}-${slug}.json`);
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return path;
}

async function fetchSuggestions() {
  const list = await api("/api/suggestions");
  if (!list.res.ok || !list.json?.ok) {
    throw new Error(
      `List failed (${list.res.status}): ${list.text || JSON.stringify(list.json)}`,
    );
  }
  return Array.isArray(list.json.suggestions) ? list.json.suggestions : [];
}

/**
 * @param {object[]} suggestions
 * @param {string[]} ids
 */
function resolveItems(suggestions, ids) {
  /** @type {Map<string, object>} */
  const byId = new Map(
    suggestions.map((s) => [String(s.id).toLowerCase(), s]),
  );
  /** @type {object[]} */
  const items = [];
  for (const id of ids) {
    const item = byId.get(id.toLowerCase());
    if (!item) {
      throw new Error(
        `Suggestion ${id} not found on ${baseUrl} — still on the site?`,
      );
    }
    items.push(item);
  }
  return items;
}

async function runCreate(ids) {
  if (ids.length === 0) {
    throw new Error(
      "Usage: npm run feedback:create -- [--title \"Name\"] <suggestion-id> [id…]",
    );
  }
  const normalized = ids.map(normalizeUuid);
  console.log(
    `Create Issue in ${repo} covering ${normalized.length} suggestion id(s) (site cards kept)`,
  );

  await loginJudge({ requireJudge: false });
  ensureLabels();
  const suggestions = await fetchSuggestions();
  const existing = loadOpenFeedbackIssues();

  for (const id of normalized) {
    const prior = existing.get(id);
    if (prior) {
      throw new Error(
        `Suggestion ${id} already linked to open Issue ${prior.url}. Use feedback:link or complete that Issue first.`,
      );
    }
  }

  const items = resolveItems(suggestions, normalized);
  const classification = combineClassifications(items.map(classifyFeedback));
  const issueUrl = createIssueFromItems(items, classification, titleOverride);
  const archivePath = writeArchive({
    kind: "create",
    createdAt: new Date().toISOString(),
    suggestionIds: normalized,
    items: items.map((i) => ({
      id: i.id,
      body: i.body,
      authorName: i.authorName,
      plusCount: i.plusCount ?? i.votes ?? 0,
    })),
    classification,
    title: titleOverride,
    issueUrl,
    baseUrl,
    repo,
  });

  console.log("");
  console.log("Durable Issue (multi-id):");
  console.log(`  ${issueUrl}`);
  console.log(`Linked ids: ${normalized.join(", ")}`);
  console.log(`Local archive: ${archivePath}`);
  console.log("Site cards NOT deleted.");
}

async function runLink(issueNumber, ids) {
  if (!/^\d+$/.test(issueNumber) || ids.length === 0) {
    throw new Error(
      "Usage: npm run feedback:link -- <issue#> <suggestion-id> [id…]",
    );
  }
  const normalized = ids.map(normalizeUuid);

  console.log(
    `Link ${normalized.length} suggestion id(s) onto Issue #${issueNumber} in ${repo}`,
  );

  const raw = runGh([
    "issue",
    "view",
    issueNumber,
    "--repo",
    repo,
    "--json",
    "number,url,title,state,body,labels",
  ]);
  const issue = JSON.parse(raw);
  if (issue.state === "CLOSED") {
    throw new Error(`Issue #${issueNumber} is closed — reopen or create a new Issue.`);
  }

  await loginJudge({ requireJudge: false });
  const suggestions = await fetchSuggestions();
  const existing = loadOpenFeedbackIssues();
  const already = extractSuggestionIds(issue.body || "");

  /** @type {string[]} */
  const toAdd = [];
  for (const id of normalized) {
    if (already.includes(id)) {
      console.log(`  skip ${id} (already on this Issue)`);
      continue;
    }
    const elsewhere = existing.get(id);
    if (elsewhere && elsewhere.number !== issue.number) {
      throw new Error(
        `Suggestion ${id} already linked to open Issue ${elsewhere.url}`,
      );
    }
    toAdd.push(id);
  }

  if (toAdd.length === 0) {
    console.log("Nothing new to link.");
    console.log(`Issue: ${issue.url}`);
    return;
  }

  const newItems = resolveItems(suggestions, toAdd);
  // Rebuild body from all linked items still on the site + keep stubs for missing prior ids.
  const allIds = [...already, ...toAdd];
  /** @type {object[]} */
  const liveItems = [];
  /** @type {string[]} */
  const missingOnSite = [];
  const byLive = new Map(
    suggestions.map((s) => [String(s.id).toLowerCase(), s]),
  );
  for (const id of allIds) {
    const live = byLive.get(id);
    if (live) liveItems.push(live);
    else missingOnSite.push(id);
  }

  // Prefer full rebuild from live cards; for ids no longer fetchable, keep stub sections.
  const stubItems = missingOnSite.map((id) => ({
    id,
    body: `(original text not on site anymore — id retained for cleanup)`,
    authorName: "?",
    authorId: "?",
    plusCount: 0,
    createdAt: "?",
    updatedAt: "?",
  }));
  const itemsForBody = [...liveItems, ...stubItems];
  const classification = combineClassifications([
    ...liveItems.map(classifyFeedback),
    ...newItems.map(classifyFeedback),
  ]);

  const body = buildIssueBody({
    items: itemsForBody,
    classification,
  });

  runGh([
    "issue",
    "edit",
    String(issue.number),
    "--repo",
    repo,
    "--body",
    body,
  ]);

  runGh([
    "issue",
    "comment",
    String(issue.number),
    "--repo",
    repo,
    "--body",
    [
      "Linked additional site suggestion id(s):",
      ...toAdd.map((id) => {
        const item = newItems.find((i) => String(i.id).toLowerCase() === id);
        const text = item
          ? String(item.body || "").replace(/\s+/g, " ").trim()
          : "";
        return `- \`${id}\`${text ? ` — ${text}` : ""}`;
      }),
    ].join("\n"),
  ]);

  const archivePath = writeArchive({
    kind: "link",
    linkedAt: new Date().toISOString(),
    issueNumber: issue.number,
    issueUrl: issue.url,
    suggestionIds: allIds,
    addedSuggestionIds: toAdd,
    items: newItems.map((i) => ({
      id: i.id,
      body: i.body,
      authorName: i.authorName,
      plusCount: i.plusCount ?? i.votes ?? 0,
    })),
    classification,
    baseUrl,
    repo,
  });

  console.log("");
  console.log(`Updated Issue: ${issue.url}`);
  console.log(`All linked ids (${allIds.length}): ${allIds.join(", ")}`);
  console.log(`Newly added: ${toAdd.join(", ")}`);
  console.log(`Local archive: ${archivePath}`);
  console.log("Site cards NOT deleted.");
}

async function runComplete(issueNumber) {
  if (!/^\d+$/.test(issueNumber)) {
    throw new Error(`Invalid issue number: ${issueNumber}`);
  }

  console.log(
    `Complete #${issueNumber}: close Issue in ${repo}, then DELETE all linked suggestions from ${baseUrl}`,
  );

  const raw = runGh([
    "issue",
    "view",
    issueNumber,
    "--repo",
    repo,
    "--json",
    "number,url,title,state,body,labels",
  ]);
  const issue = JSON.parse(raw);
  const suggestionIds = extractSuggestionIds(issue.body || "");
  if (suggestionIds.length === 0) {
    throw new Error(
      `Issue #${issueNumber} has no linked Suggestion id(s) — cannot delete from site safely.`,
    );
  }

  const hasFeedbackLabel = Array.isArray(issue.labels)
    ? issue.labels.some((l) => l.name === "from-feedback")
    : false;
  if (!hasFeedbackLabel) {
    console.warn(
      "Warning: issue is missing label from-feedback; continuing because Suggestion id(s) are present.",
    );
  }

  await loginJudge({ requireJudge: true });

  if (issue.state !== "CLOSED") {
    runGh([
      "issue",
      "close",
      String(issue.number),
      "--repo",
      repo,
      "--reason",
      "completed",
      "--comment",
      [
        "Completed via `npm run feedback:complete`.",
        `Deleting ${suggestionIds.length} site suggestion id(s):`,
        ...suggestionIds.map((id) => `- \`${id}\``),
      ].join("\n"),
    ]);
    console.log(`Closed Issue: ${issue.url}`);
  } else {
    console.log(`Issue already closed: ${issue.url}`);
  }

  /** @type {Array<{ id: string, status: string }>} */
  const deleteResults = [];
  for (const suggestionId of suggestionIds) {
    const del = await api(
      `/api/suggestions/${encodeURIComponent(suggestionId)}`,
      { method: "DELETE" },
    );
    if (del.res.status === 404) {
      console.log(`  ${suggestionId}: already gone (404)`);
      deleteResults.push({ id: suggestionId, status: "already_absent" });
    } else if (!del.res.ok || !del.json?.ok) {
      throw new Error(
        `Issue closed, but site DELETE failed for ${suggestionId} (${del.res.status}): ${del.text}. Some ids may remain; re-run feedback:complete after fixing.`,
      );
    } else {
      console.log(`  ${suggestionId}: deleted`);
      deleteResults.push({ id: suggestionId, status: "deleted" });
    }
  }

  writeArchive({
    kind: "complete",
    completedAt: new Date().toISOString(),
    issueNumber: issue.number,
    issueUrl: issue.url,
    issueTitle: issue.title,
    suggestionIds,
    deleteResults,
    baseUrl,
  });

  console.log("");
  console.log("Done.");
  console.log(`  Issue: ${issue.url}`);
  console.log(`  Suggestions deleted (or absent): ${suggestionIds.join(", ")}`);
}

async function runPull() {
  console.log(
    smoke
      ? `Smoke pull from ${baseUrl} (no Issues, no deletes)`
      : `Real pull from ${baseUrl} → durable Issues in ${repo} (site cards kept until feedback:complete)`,
  );

  await loginJudge({ requireJudge: false });
  const suggestions = await fetchSuggestions();

  if (suggestions.length === 0) {
    console.log("No suggestions on the site.");
    return;
  }

  /** @type {Map<string, { url: string, number: number, body: string }>} */
  let existing = new Map();
  if (!smoke) {
    ensureLabels();
    existing = loadOpenFeedbackIssues();
  }

  /** @type {Array<{ item: any, classification: { kind: string, reason: string }, issueUrl?: string, skippedExisting?: boolean, archivePath?: string }>} */
  const results = [];
  const createdUrls = [];

  for (const item of suggestions) {
    const classification = classifyFeedback(item);
    /** @type {{ item: any, classification: { kind: string, reason: string }, issueUrl?: string, skippedExisting?: boolean, archivePath?: string }} */
    const row = { item, classification };

    if (!smoke) {
      const prior = existing.get(String(item.id).toLowerCase());
      if (prior) {
        row.issueUrl = prior.url;
        row.skippedExisting = true;
      } else {
        row.issueUrl = createIssueFromItems([item], classification, null);
        createdUrls.push(row.issueUrl);
        existing.set(String(item.id).toLowerCase(), {
          url: row.issueUrl,
          number: 0,
          body: "",
        });
        row.archivePath = writeArchive({
          kind: "pull",
          pulledAt: new Date().toISOString(),
          suggestionIds: [item.id],
          items: [
            {
              id: item.id,
              body: item.body,
              authorName: item.authorName,
              authorId: item.authorId,
              plusCount: item.plusCount ?? item.votes ?? 0,
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
            },
          ],
          classification,
          issueUrl: row.issueUrl,
          baseUrl,
          repo,
        });
      }
    }

    results.push(row);
  }

  console.log("");
  console.log(`Found ${results.length} suggestion(s):`);
  console.log("");
  for (const [i, row] of results.entries()) {
    const { item, classification } = row;
    const kindLabel =
      classification.kind === "complete" ? "COMPLETE REQUEST" : "LOOSE IDEA";
    console.log(
      `${i + 1}. [${kindLabel}] ${item.authorName || "Player"} (+${item.plusCount ?? 0})`,
    );
    console.log(`   id: ${item.id}`);
    console.log(`   "${String(item.body || "").replace(/\s+/g, " ").trim()}"`);
    console.log(`   Reason: ${classification.reason}`);
    if (row.issueUrl) {
      console.log(
        row.skippedExisting
          ? `   Durable Issue (already open): ${row.issueUrl}`
          : `   Durable Issue: ${row.issueUrl}`,
      );
    }
    if (row.archivePath) {
      console.log(`   Local archive: ${row.archivePath}`);
    }
    console.log("");
  }

  if (smoke) {
    console.log(
      "Smoke confirmation: no GitHub Issues created; no suggestions deleted.",
    );
    console.log(
      "Note: multiple cards can map to one feature via feedback:create / feedback:link (e.g. player Notes).",
    );
  } else {
    console.log("Durable store: GitHub Issues (open these URLs yourself):");
    const seen = new Set();
    for (const row of results) {
      if (row.issueUrl && !seen.has(row.issueUrl)) {
        seen.add(row.issueUrl);
        console.log(`  - ${row.issueUrl}`);
      }
    }
    console.log("");
    console.log(
      `Real pull done: ${createdUrls.length} new Issue(s), ${results.filter((r) => r.skippedExisting).length} already ticketed. Site cards NOT deleted.`,
    );
    console.log(
      "Bundle into one feature: npm run feedback:create -- --title \"Name\" <id> <id…>",
    );
    console.log(
      "Or attach later: npm run feedback:link -- <issue#> <id> [id…]",
    );
    console.log(
      "When done: npm run feedback:complete -- <issue#>  (deletes all linked ids)",
    );
  }
}

async function main() {
  if (completeIssue) {
    await runComplete(completeIssue);
    return;
  }
  if (doCreate) {
    await runCreate(positionals);
    return;
  }
  if (doLink) {
    const [issueNumber, ...ids] = positionals;
    await runLink(String(issueNumber || ""), ids);
    return;
  }
  if (positionals.length > 0 && !smoke) {
    console.error(
      `Unexpected args: ${positionals.join(" ")}. See --help for create/link/complete.`,
    );
    process.exit(1);
  }
  await runPull();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
