#!/usr/bin/env node
/**
 * Pull site suggestions → classify → (real) durable GitHub Issues.
 * Site cards stay until a ticket is completed.
 *
 * Smoke (fetch + classify only; no tickets, no deletes):
 *   npm run feedback:smoke
 *   node scripts/pull-feedback.mjs --smoke
 *
 * Real pull (create Issues + local archive; does NOT delete from site):
 *   npm run feedback:pull
 *   node scripts/pull-feedback.mjs
 *
 * Complete a ticket (close Issue, then judge-DELETE that suggestion id from site):
 *   npm run feedback:complete -- <issue-number>
 *   node scripts/pull-feedback.mjs --complete <issue-number>
 *
 * Env: FEEDBACK_BASE_URL (default https://freebooters-table.fly.dev),
 *      JUDGE_PIN (default 787878), GITHUB_REPO (default Cobrabb/freebooters-table),
 *      GH_TOKEN / gh auth for Issue create/close in real modes.
 *
 * Durable store = GitHub Issues (primary). Optional gitignored mirror:
 *   data/feedback-archive/ (covered by data/* in .gitignore).
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_BASE = "https://freebooters-table.fly.dev";
const DEFAULT_REPO = "Cobrabb/freebooters-table";
const SESSION_COOKIE = "ft_session";
const SUGGESTION_ID_LINE = /^\*\*Suggestion id:\*\*\s*`?([0-9a-f-]{36})`?\s*$/im;
const SUGGESTION_ID_MARKER = /<!--\s*suggestion-id:\s*([0-9a-f-]{36})\s*-->/i;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVE_DIR = join(ROOT, "data", "feedback-archive");

const { values: args, positionals } = parseArgs({
  options: {
    smoke: { type: "boolean", default: false },
    complete: { type: "string" },
    base: { type: "string" },
    pin: { type: "string" },
    repo: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: true,
});

if (args.help) {
  console.log(`Usage:
  node scripts/pull-feedback.mjs --smoke
  node scripts/pull-feedback.mjs [--base URL] [--pin PIN] [--repo owner/name]
  node scripts/pull-feedback.mjs --complete <issue-number>

  --smoke       Fetch + classify + report only (no GitHub Issues, no deletes)
  --complete N  Close issue N, then DELETE its suggestion id from the site
  --base        Site origin (default ${DEFAULT_BASE} or FEEDBACK_BASE_URL)
  --pin         Judge PIN for auth (default JUDGE_PIN or 787878)
  --repo        GitHub repo for Issues (default ${DEFAULT_REPO} or GITHUB_REPO)

Real pull creates Issues (and a gitignored local archive) but leaves site cards
in place. Delete happens only via --complete after the Issue is done.`);
  process.exit(0);
}

const smoke = Boolean(args.smoke);
const completeIssue =
  args.complete !== undefined && String(args.complete).trim() !== ""
    ? String(args.complete).replace(/^#/, "").trim()
    : null;
if (positionals.length > 0 && !completeIssue && !smoke) {
  console.error(
    `Unexpected args: ${positionals.join(" ")}. For complete mode use --complete <issue-number>.`,
  );
  process.exit(1);
}
const baseUrl = (args.base || process.env.FEEDBACK_BASE_URL || DEFAULT_BASE).replace(
  /\/$/,
  "",
);
const judgePin = args.pin || process.env.JUDGE_PIN || "787878";
const repo = args.repo || process.env.GITHUB_REPO || DEFAULT_REPO;

if (smoke && completeIssue) {
  console.error("Use either --smoke or --complete, not both.");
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
 * Conservative classifier: prefer "loose" on borderline items.
 * Complete = actionable bug or feature with clear intent + enough specificity.
 * Loose = wish, vibe, or under-specified idea that needs definition first.
 *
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
 * Map suggestion id → existing open Issue url (skip duplicates while card still on site).
 * @returns {Map<string, string>}
 */
function loadOpenFeedbackIssues() {
  /** @type {Map<string, string>} */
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
    const id = extractSuggestionId(issue.body || "");
    if (id) byId.set(id, issue.url);
  }
  return byId;
}

/**
 * @param {string} body
 * @returns {string | null}
 */
function extractSuggestionId(body) {
  const marker = body.match(SUGGESTION_ID_MARKER);
  if (marker?.[1]) return marker[1];
  const line = body.match(SUGGESTION_ID_LINE);
  if (line?.[1]) return line[1];
  return null;
}

/**
 * @param {object} item
 * @param {{ kind: "complete" | "loose", reason: string }} classification
 */
function createIssue(item, classification) {
  const isLoose = classification.kind === "loose";
  const titleBase = String(item.body || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);
  const title = isLoose
    ? `[Needs definition] ${titleBase}`
    : `[Feedback] ${titleBase}`;

  const labels = ["from-feedback"];
  if (isLoose) {
    labels.push("needs-definition");
  } else if (
    /\b(bug|broken|crash|error|fails?|doesn't|dont|don't|do not|does not|wrong|incorrect)\b/i.test(
      item.body || "",
    )
  ) {
    labels.push("bug");
  } else {
    labels.push("enhancement");
  }

  const suggestionId = String(item.id || "").trim();
  const body = [
    `<!-- suggestion-id: ${suggestionId} -->`,
    "",
    "## Original feedback",
    "",
    String(item.body || "").trim() || "(empty)",
    "",
    "## Context",
    "",
    `- **Author:** ${item.authorName || "Player"}`,
    `- **Author id:** ${item.authorId || "(unknown)"}`,
    `- **+1 count:** ${item.plusCount ?? item.votes ?? 0}`,
    `- **Suggestion id:** \`${suggestionId}\``,
    `- **Created:** ${item.createdAt || "(unknown)"}`,
    `- **Updated:** ${item.updatedAt || "(unknown)"}`,
    `- **Source:** ${baseUrl}`,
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
    "This card stays on the live site until the Issue is completed:",
    "",
    "```bash",
    "npm run feedback:complete -- <this-issue-number>",
    "```",
    "",
    "That closes this Issue and judge-DELETEs the suggestion id above from the site.",
    "",
    "---",
    `_Pulled by \`scripts/pull-feedback.mjs\` on ${new Date().toISOString()}_`,
  ].join("\n");

  return runGh([
    "issue",
    "create",
    "--repo",
    repo,
    "--title",
    title,
    "--body",
    body,
    ...labels.flatMap((l) => ["--label", l]),
  ]);
}

/**
 * @param {object} record
 */
function writeArchive(record) {
  mkdirSync(ARCHIVE_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const id = String(record.suggestionId || "unknown").slice(0, 8);
  const path = join(ARCHIVE_DIR, `${stamp}-${id}.json`);
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return path;
}

async function runComplete(issueNumber) {
  if (!/^\d+$/.test(issueNumber)) {
    throw new Error(`Invalid issue number: ${issueNumber}`);
  }

  console.log(
    `Complete #${issueNumber}: close Issue in ${repo}, then DELETE suggestion from ${baseUrl}`,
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
  const suggestionId = extractSuggestionId(issue.body || "");
  if (!suggestionId) {
    throw new Error(
      `Issue #${issueNumber} has no Suggestion id — cannot delete from site safely.`,
    );
  }

  const hasFeedbackLabel = Array.isArray(issue.labels)
    ? issue.labels.some((l) => l.name === "from-feedback")
    : false;
  if (!hasFeedbackLabel) {
    console.warn(
      "Warning: issue is missing label from-feedback; continuing because Suggestion id is present.",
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
      `Completed via \`npm run feedback:complete\`. Deleting site suggestion \`${suggestionId}\`.`,
    ]);
    console.log(`Closed Issue: ${issue.url}`);
  } else {
    console.log(`Issue already closed: ${issue.url}`);
  }

  const del = await api(`/api/suggestions/${encodeURIComponent(suggestionId)}`, {
    method: "DELETE",
  });
  if (del.res.status === 404) {
    console.log(
      `Site suggestion ${suggestionId} already gone (404) — nothing left to delete.`,
    );
  } else if (!del.res.ok || !del.json?.ok) {
    throw new Error(
      `Issue closed, but site DELETE failed for ${suggestionId} (${del.res.status}): ${del.text}. Re-run feedback:complete after fixing auth/API.`,
    );
  } else {
    console.log(`Deleted from site: ${suggestionId}`);
  }

  writeArchive({
    kind: "complete",
    completedAt: new Date().toISOString(),
    issueNumber: issue.number,
    issueUrl: issue.url,
    issueTitle: issue.title,
    suggestionId,
    baseUrl,
    deletedFromSite: del.res.ok || del.res.status === 404,
  });

  console.log("");
  console.log("Done.");
  console.log(`  Issue:      ${issue.url}`);
  console.log(`  Suggestion: ${suggestionId}`);
  console.log(`  Site:       deleted (or already absent)`);
}

async function runPull() {
  console.log(
    smoke
      ? `Smoke pull from ${baseUrl} (no Issues, no deletes)`
      : `Real pull from ${baseUrl} → durable Issues in ${repo} (site cards kept until feedback:complete)`,
  );

  await loginJudge({ requireJudge: false });

  const list = await api("/api/suggestions");
  if (!list.res.ok || !list.json?.ok) {
    throw new Error(
      `List failed (${list.res.status}): ${list.text || JSON.stringify(list.json)}`,
    );
  }

  const suggestions = Array.isArray(list.json.suggestions)
    ? list.json.suggestions
    : [];

  if (suggestions.length === 0) {
    console.log("No suggestions on the site.");
    return;
  }

  /** @type {Map<string, string>} */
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
      const prior = existing.get(String(item.id));
      if (prior) {
        row.issueUrl = prior;
        row.skippedExisting = true;
      } else {
        row.issueUrl = createIssue(item, classification);
        createdUrls.push(row.issueUrl);
        existing.set(String(item.id), row.issueUrl);
        row.archivePath = writeArchive({
          kind: "pull",
          pulledAt: new Date().toISOString(),
          suggestionId: item.id,
          authorName: item.authorName,
          authorId: item.authorId,
          body: item.body,
          plusCount: item.plusCount ?? item.votes ?? 0,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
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
  } else {
    console.log("Durable store: GitHub Issues (open these URLs yourself):");
    for (const row of results) {
      if (row.issueUrl) console.log(`  - ${row.issueUrl}`);
    }
    console.log("");
    console.log(
      `Real pull done: ${createdUrls.length} new Issue(s), ${results.filter((r) => r.skippedExisting).length} already ticketed. Site cards NOT deleted.`,
    );
    console.log(
      "When an Issue is done: npm run feedback:complete -- <issue-number>",
    );
  }
}

async function main() {
  if (completeIssue) {
    await runComplete(completeIssue);
    return;
  }
  await runPull();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
