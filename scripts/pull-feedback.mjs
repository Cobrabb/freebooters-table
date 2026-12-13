#!/usr/bin/env node
/**
 * Pull site suggestions → classify → (real) GitHub Issues → (real) delete from site.
 *
 * Smoke (fetch + classify only; no tickets, no deletes):
 *   npm run feedback:smoke
 *   node scripts/pull-feedback.mjs --smoke
 *
 * Real (create Issues, then delete each pulled suggestion as judge):
 *   npm run feedback:pull
 *   node scripts/pull-feedback.mjs
 *
 * Env: FEEDBACK_BASE_URL (default https://freebooters-table.fly.dev),
 *      JUDGE_PIN (default 787878), GITHUB_REPO (default Cobrabb/freebooters-table),
 *      GH_TOKEN / gh auth for Issue creation in real mode.
 */

import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const DEFAULT_BASE = "https://freebooters-table.fly.dev";
const DEFAULT_REPO = "Cobrabb/freebooters-table";
const SESSION_COOKIE = "ft_session";

const { values: args } = parseArgs({
  options: {
    smoke: { type: "boolean", default: false },
    base: { type: "string" },
    pin: { type: "string" },
    repo: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: false,
});

if (args.help) {
  console.log(`Usage: node scripts/pull-feedback.mjs [--smoke] [--base URL] [--pin PIN] [--repo owner/name]

  --smoke   Fetch + classify + report only (no GitHub Issues, no deletes)
  --base    Site origin (default ${DEFAULT_BASE} or FEEDBACK_BASE_URL)
  --pin     Judge PIN for auth (default JUDGE_PIN or 787878)
  --repo    GitHub repo for Issues (default ${DEFAULT_REPO} or GITHUB_REPO)`);
  process.exit(0);
}

const smoke = Boolean(args.smoke);
const baseUrl = (args.base || process.env.FEEDBACK_BASE_URL || DEFAULT_BASE).replace(
  /\/$/,
  "",
);
const judgePin = args.pin || process.env.JUDGE_PIN || "787878";
const repo = args.repo || process.env.GITHUB_REPO || DEFAULT_REPO;

/** @type {Map<string, string>} */
const cookies = new Map();

/**
 * @param {Response} res
 */
function storeCookies(res) {
  const raw = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [];
  const list = raw.length > 0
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
  const lower = body.toLowerCase();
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

  // Very short notes without a concrete anchor → loose.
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

  // Popularity alone does not make a request complete.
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
        if (
          Array.isArray(found) &&
          found.some((l) => l.name === label.name)
        ) {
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
    /\b(bug|broken|crash|error|fails?|doesn't work|does not work|wrong|incorrect)\b/i.test(
      item.body || "",
    )
  ) {
    labels.push("bug");
  } else {
    labels.push("enhancement");
  }

  const body = [
    "## Original feedback",
    "",
    String(item.body || "").trim() || "(empty)",
    "",
    "## Context",
    "",
    `- **Author:** ${item.authorName || "Player"}`,
    `- **Author id:** ${item.authorId || "(unknown)"}`,
    `- **+1 count:** ${item.plusCount ?? item.votes ?? 0}`,
    `- **Suggestion id:** ${item.id}`,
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
    "---",
    `_Pulled by \`scripts/pull-feedback.mjs\` on ${new Date().toISOString()}_`,
  ].join("\n");

  const out = runGh([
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
  return out;
}

async function main() {
  console.log(
    smoke
      ? `Smoke pull from ${baseUrl} (no Issues, no deletes)`
      : `Real pull from ${baseUrl} → Issues in ${repo}, then delete from site`,
  );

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
  if (!auth.json.isJudge && !smoke) {
    throw new Error(
      "Session is not judge — real mode needs JUDGE_PIN so deletes can run",
    );
  }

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

  if (!smoke) {
    ensureLabels();
  }

  /** @type {Array<{ item: any, classification: { kind: string, reason: string }, issueUrl?: string, deleted?: boolean }>} */
  const results = [];

  for (const item of suggestions) {
    const classification = classifyFeedback(item);
    /** @type {{ item: any, classification: { kind: string, reason: string }, issueUrl?: string, deleted?: boolean }} */
    const row = { item, classification };

    if (!smoke) {
      row.issueUrl = createIssue(item, classification);
      const del = await api(`/api/suggestions/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      if (!del.res.ok || !del.json?.ok) {
        throw new Error(
          `Created ${row.issueUrl} but failed to delete ${item.id} (${del.res.status}): ${del.text}. Stopped so remaining items stay on the site.`,
        );
      }
      row.deleted = true;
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
    console.log(`${i + 1}. [${kindLabel}] ${item.authorName || "Player"} (+${item.plusCount ?? 0})`);
    console.log(`   "${String(item.body || "").replace(/\s+/g, " ").trim()}"`);
    console.log(`   Reason: ${classification.reason}`);
    if (row.issueUrl) console.log(`   Issue: ${row.issueUrl}`);
    if (row.deleted) console.log(`   Deleted from site: yes (${item.id})`);
    console.log("");
  }

  if (smoke) {
    console.log(
      "Smoke confirmation: no GitHub Issues created; no suggestions deleted.",
    );
  } else {
    const deleted = results.filter((r) => r.deleted).length;
    console.log(
      `Real mode done: ${results.length} Issue(s) created, ${deleted} suggestion(s) deleted.`,
    );
  }
}

const isDirect =
  process.argv[1] &&
  (process.argv[1].endsWith("pull-feedback.mjs") ||
    process.argv[1].includes("pull-feedback"));

if (isDirect) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
