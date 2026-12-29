# Freebooters Table

Shared multiplayer game table for **Freebooters on the Frontier** (2e Basic Rules playtest).

Stack: **Node.js + TypeScript**, HTTP (Express), native **WebSocket**, **SQLite**, static frontend.

**Local-first:** develop and validate on localhost. **Production:** [https://freebooters-table.fly.dev/](https://freebooters-table.fly.dev/) (Fly.io `iad`; see `fly.toml`).

## Sync the Obsidian map

Run these commands from this checkout with development dependencies installed. The script reads
`D:\Synced Files\Notes\newer\Booters\Booty\Places\Map\Map.excalidraw.md`.

- `npm run map:sync -- --dry-run` parses the drawing and lists published locations without uploading.
- `npm run map:sync` replaces the local map on port 3000.
- `npm run map:sync -- --demo` also adds Old Stone Bridge for local selection tests. A normal sync removes it.
- `npm run map:sync -- --prod` replaces the map at https://freebooters-table.fly.dev.

Before starting a new local server, run `npm run map:setup` to create separate random
tokens in `.env.map-local` and `.env.map-prod`. Existing files are preserved. Keep both
private. They are excluded from Git and Docker builds. Tokens authorize only map uploads.
To configure production, sign in with `flyctl auth login`, then run
`npm run map:setup -- --stage` to stage the production token's SHA-256 hash on Fly.
Deploy the feature once to activate it. Subsequent syncs need no deploy or PIN.
To rotate a token, move its file to a secure backup, rerun setup and restart the local
server or stage and apply the new production hash as appropriate.

Save the drawing in Obsidian before syncing. Reopen Map to see the latest drawing.
All visible drawing content, including drawn text, is public to players. For a clickable location,
link a transparent rectangle to `[[Places/Map/Descriptions/Trefhalen]]` or another note in
`Descriptions`. Use plain or fenced YAML front matter with `publish: true`, a stable string
`poi_id`, `name` and `type`. Both `status: visited` and the `tags` list are optional.
Omit `tags` for a location with no tags. The server keeps `poi_id` private and sends
numeric location IDs to browsers. Put public text under
`## Description:` and private material under `## GM Notes:`. The panel displays the description
as plain text. Setting `publish: false` removes the target and hides its notes on the next sync.
Reuse the same ID to restore them. Shared notes refresh every five seconds while the map is open.

## Status

**Done:** `scaffold-local`, `pin-session`, `table-shell`, `realtime-presence-dice`, `sheet-adapt`, `chargen-flow`, `feedback-cards`

- Node/TS app with SQLite under `./data/app.db` (gitignored)
- 6-digit PIN auth: scrypt-hashed **player** + **judge** PINs, rate limits, HttpOnly session cookie
- REST under `/api/*` and WebSocket `/ws` require a valid session
- Post-auth game table shell (blank surface, tabs, presence chrome)
- Live WebSocket presence + server-authoritative polyhedral dice + roll feed
- **Custom dice expressions** (e.g. `3d6+1`): any face size 2–1000, numeric modifiers; polyhedral shapes for standard dice, square for weird faces
- **Character sheets** adapted from the Roll20 Freebooters template: SQLite JSON, owner edit / others read-only, treasure/gear/stash persist, peep opens on *your* table only
- **Player notes** under each seat’s carrot: private / public / open visibility, optional carry section, archive + judge restore/delete (`/api/notes`)
- **Whiteboards** under the same carrot: private / public / open, signature_pad strokes, archive + judge restore/delete (`/api/whiteboards`)
- Guided **chargen** (Basic Rules choose-or-roll, shared roller, no rerolls)
- **Suggestions** tab: RetroTool-style note cards with +1 votes via `/api/suggestions` + `suggestions` / `suggestion_votes` tables, live WS updates
- **Judge powers:** edit/archive/delete any sheet, note, or whiteboard, Judge Tools (treasure, dungeon, and monster), remove / mass-clear suggestions
- **Judge mobile:** phone User-Agent + judge PIN opens Dice Roller, Treasure Generator, Dungeon Generator, and Monster Generator; desktop User-Agent keeps the full table; player PIN does not open the judge mobile view. Treasure, dungeon, and monster results can be downloaded as Markdown on desktop and mobile. Dice rolls appear in the same judge results feed.
- One-command local run via `npm` or Docker Compose
- One-off ring puzzle at `/ring-puzzle` (same site PIN; live moves; first Inward locks control; judge reset). Not a reusable puzzle framework.

Not yet: local multi-browser acceptance gate (prod host already live for game night).

## Quick start (npm)

Requires Node.js 20+.

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Enter player PIN `665544` (default) or judge PIN `787878` to reach the table. Health (public): [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health).

### View the table + characters (two browsers)

1. `npm run dev` → open `http://127.0.0.1:3000` in **two** browsers (or one normal + one private window)
2. Unlock both with the site PIN (default `665544`); set different display names
3. In browser A: **Create character**, edit silver/gear on the sheet (auto-saves)
4. In browser B: characters nest under player disclosure menus (connected first) — **Peep** opens on *B’s* table only; owners can **Archive** / restore
5. Dice still land on both tables when either player rolls — try tray shortcuts or a custom formula like `3d6+1`
6. Side panel sections (**At the Table**, **Recent Rolls**, **Characters**, **Shops**) collapse behind carrot menus; overflow scrolls inside the panel. Judge sessions also show **Judge Tools** in the top bar.

## Verify PIN session locally

Unauthorized gated API:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/api/ping
# → 401
```

Unlock with PIN, then retry with the session cookie:

```bash
curl -s -c /tmp/ft-cookies -H 'Content-Type: application/json' \
  -d '{"pin":"665544"}' http://127.0.0.1:3000/auth/pin
curl -s -b /tmp/ft-cookies http://127.0.0.1:3000/api/ping
# → {"ok":true,"pong":true,"sessionId":"…","role":"player","isJudge":false}

# Judge session (powers: any-sheet edit/archive/delete, Judge Tools, suggestion moderation)
curl -s -c /tmp/ft-judge -H 'Content-Type: application/json' \
  -d '{"pin":"787878"}' http://127.0.0.1:3000/auth/pin
curl -s -b /tmp/ft-judge http://127.0.0.1:3000/api/ping
# → {"ok":true,…,"role":"judge","isJudge":true}
```

WebSocket `/ws` rejects upgrades without that cookie (401) and accepts with it.

## Quick start (Docker Compose)

```bash
cp .env.example .env   # optional; compose has defaults
docker compose up --build
```

App binds to `127.0.0.1:3000` on the host. SQLite persists in `./data`.

## Auth model

| Piece | Behavior |
|---|---|
| `SITE_PIN` | Player PIN (6 digits); hashed with **scrypt** at boot (plaintext discarded) |
| `SITE_PIN_HASH` | Optional precomputed `scrypt$…` hash instead of plaintext player PIN |
| `JUDGE_PIN` | Judge PIN (default `787878`); same scrypt treatment |
| `JUDGE_PIN_HASH` | Optional precomputed judge hash |
| `POST /auth/pin` | Validates player or judge PIN; sets **HttpOnly** `ft_session` cookie with `role` (`player` \| `judge`) |
| Rate limit | Failed PIN attempts per IP → 429 + `Retry-After` after threshold |
| `GET /auth/me`, `/api/*` | Require session; responses include `isJudge` / `role` |
| Judge powers | Edit/archive/delete any character, note, or whiteboard; `GET /api/judge/backup`; `DELETE /api/suggestions` (+ `/:id`) |
| `GET /ws` | WebSocket upgrade requires session cookie |
| `GET /health`, static `/` | Public |
| `GET /ring-puzzle` | Session required; unauthenticated visits redirect to the PIN page |

Never log PIN values. Clubhouse lock + rate limits — not bank-grade auth.

### Request logs

Every `/api/*` and `/auth/*` call prints one stdout line (`fly logs -a freebooters-table`; Fly keeps about 7 days):

```
[req] PATCH /api/characters/<id> 200 4.1ms route=/api/characters/:id role=player name="Alice" pid=<ft_player> sess=<12-char session hash> ip="203.0.113.7" ua="Mozilla/5.0 …"
```

WebSocket actions log as `[ws] hello|rename|roll …` with the same identity fields. The client IP is `Fly-Client-IP` on Fly, else `req.ip`. Request bodies, query strings, PINs and cookie values are never logged. Skipped: pages, static assets, `/health`, and the 2-second polls (`GET /api/characters`, `GET /api/ring-puzzle`) unless they fail.

### Feedback / suggestions tables (for Slice B alignment)

Schema shipped here so judge moderation works even before the feedback UI:

- `suggestions` — `id`, `author_id`, `author_name`, `body`, `plus_count`, `created_at`, `updated_at`
- `suggestion_votes` — `(suggestion_id, voter_id)` PK, `created_at`

Routes: `GET /api/suggestions`, judge `DELETE /api/suggestions/:id`, judge `DELETE /api/suggestions` (mass-clear).

### Pull feedback → GitHub Issues

Local Node 22 script (reuses existing `/auth/pin` + `/api/suggestions`; no new server routes). **Durable store = GitHub Issues** (bodies list one or more site suggestion uuids). Site cards are **not** deleted on pull — only when you complete the ticket (deletes **all** linked ids).

```bash
npm run feedback:smoke                                    # classify/report only
npm run feedback:pull                                     # one Issue per unmapped card (+ archive)
npm run feedback:create -- --title "Player Notes" <id> <id…>  # one feature ← several cards
npm run feedback:link -- <issue#> <id> [id…]              # attach more ids onto an open Issue
npm run feedback:complete -- <issue#>                     # close + DELETE every linked id
```

`JUDGE_PIN` (default `787878`) for auth; `gh` auth for Issues. Loose ideas get `[Needs definition]` + `needs-definition`; borderline leans loose. Re-pulls skip ids already on an open `from-feedback` Issue.

### Shops (schema_version 9 on mondo; product PR uses v8)

- `shops` — `id`, `name`, `active`, `document_json` (items with optional `silver` sell price), `revision`, timestamps
- Blank/`null` silver = not listed for sale. Only **active** shops are open to players.
- Fresh DB seeds FotF Marketplace catalogs (one shop per item type) from Basic Rules (3-13-2019).
- Routes: `GET/POST /api/shops`, `GET/PATCH/DELETE /api/shops/:id`, `POST /api/shops/:id/buy`

### Whiteboards (schema_version 10 on mondo; product PR uses v9)

- `whiteboards` — same visibility/archive lifecycle as notes (`private` / `public` / `open`)
- `open` = anyone can edit (sequential revision, save on stroke-end; not live multi-cursor)
- Drawing: vendored `signature_pad` (`public/vendor/signature_pad.js`)
- Routes: `GET/POST /api/whiteboards`, `GET/PATCH/DELETE /api/whiteboards/:id`


### Diagnostic edit log (schema_version 19)

**Upgrade warning** ? the first boot replaces the entire old undo log and drops IP and user agent columns from sessions. Back up before deployment. Rolling back to v18 requires restoring the pre-upgrade database. Later boots keep diagnostic entries indefinitely.

- Each meaningful character, note or shop write records one row in the same transaction. Failed saves and unchanged state leave no entry. Dice, whiteboards, data migrations and shop seeding are excluded.
- Use `id` for ordering and `datetime(at / 1000, 'unixepoch')` for UTC. Actor, short session ID, request source, entity ID and revisions link an incident to operational logs. IP and user agent stay in those logs only.
- Updates store field paths and before/after values in `changes_json`. Missing values indicate additions or removals. An omitted marker records a change to a note body, character appearance or traits without retaining the text. Gear descriptions, spells and class features remain available. Calculated modifiers, capacity, carried weight and armor are excluded.
- `snapshot_json` holds the initial structured state on creation and a full snapshot on deletion, including prose. Only the final deleted version of prose can be recovered from this table. There is no history API or undo action. Inspect later edits before writing a targeted repair migration.

### Death Log (schema_version 18)

- `death_log` — one row per death with a snapshot of the sheet (name, owner, class, level) plus optional `location` (where) and `cause` (how), each up to 200 characters. Renaming or deleting the sheet keeps the row. The first boot with the table backfills sheets that were already dead, with where/how blank.
- **Dead** on a sheet asks for where and how (both optional) before marking the freebooter dead. Judge **Restore** removes that death's row.
- **Death Log 🪦** after **Leave** in the table's top bar and on the mobile judge page opens the log for everyone; judges get **Edit** on each row.
- Routes: `GET /api/death-log` (any session), `PATCH /api/death-log/:id` (judge; `{ location?, cause? }`).

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` inside Docker) |
| `DATA_DIR` | `./data` | Data directory |
| `DATABASE_PATH` | `./data/app.db` | SQLite file |
| `SITE_PIN` | `665544` | Player PIN, 6 digits (or set `SITE_PIN_HASH`) |
| `JUDGE_PIN` | `787878` | Judge PIN, 6 digits (or set `JUDGE_PIN_HASH`) |
| `SESSION_SECRET` | (dev placeholder) | Signs session cookies |
| `SESSION_TTL_SEC` | `604800` | Cookie / DB session lifetime |
| `PIN_MAX_FAILURES` | `5` | Failures before lockout |
| `PIN_WINDOW_MS` | `900000` | Failure window |
| `PIN_LOCKOUT_MS` | `900000` | Lockout duration |

See `.env.example`. Do not commit `.env` or `*.db`.

## Layout

```
src/
  auth/              # Player + judge PIN hash, rate limit, sessions, routes, middleware
  characters/        # Sheets, archive/dead, stash, revision
  deathLog/          # Death Log entries (where/how), judge edits
  notes/             # Player notes (private/public/open) + optional carry
  whiteboards/       # Player whiteboards (private/public/open) + signature_pad strokes
  judge/             # Judge SQLite backup download
  suggestions/       # Feedback stubs + judge moderation
  config/env.ts
  db/client.ts       # SQLite schema migrate (characters, notes, shops, whiteboards, suggestions, sessions, edit_log, death_log, one-off ring_puzzle)
  ringPuzzle/        # One-off Turning Vault; not a reusable puzzle module
  shops/             # Marketplace shops (seed, buy, judge CRUD)
  app.ts
  index.ts
public/              # PIN gate + table shell + sheets + notes + shops + whiteboards + judge mobile dice
src/dice/roll.ts     # Server-authoritative polyhedral rolls
src/ws/tableRealtime.ts  # Presence + dice + sheet/note/shop/whiteboard events
assets/template/     # Roll20 sheet for later sheet-adapt
vendor/              # FotF2e Basic Rules PDF
data/                # SQLite (gitignored contents)
```

## Local regression checks

Use Node 22.12 or newer and install dependencies with `npm ci`. The browser
test uses installed Microsoft Edge on Windows. On other platforms run
`npx playwright install chromium` once.

- `npm test` runs the TypeScript and JavaScript self-tests under `src/`.
  Legacy scripts report one result per file. New named tests report individually.
- `npm run test:e2e` compiles the server and runs Playwright against a fresh
  temporary SQLite database on 127.0.0.1 port 43127. Leave that port free.
- `npm run check` runs both in sequence. The commit rollback test deliberately
  triggers a SQLite error named `forced failure` and verifies a clean retry.

The browser test covers fighter creation and duplicate submission. It does
not replace the two-browser multiplayer checks above.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | TypeScript watch server (`tsx`) |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run compiled server |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:backup` | Snapshot local SQLite → `data/backups/` |
| `npm run db:backup:prod` | Pull live Fly SQLite onto this machine (agents: use anytime for context) |
| `npm run db:backup:prod:always-permanent` | Merge-time prod pull that **always** writes a new permanent file |
| `npm run db:migrate` | Backup-first data migrations against local DB (see below) |
| `npm run fly:deploy-ref -- <ref>` | Deploy a git ref to Fly (temp worktree; local tree unchanged) |
| `npm run fly:merge-and-deploy -- <pr#>` | Merge PR onto main (if mergeable), then deploy main |
| `npm run feedback:smoke` | Pull + classify live suggestions only (no Issues, no deletes) |
| `npm run feedback:pull` | Create GitHub Issues (+ gitignored local archive); leaves site cards in place |
| `npm run feedback:create -- [--title T] <id…>` | One Issue covering multiple suggestion uuids |
| `npm run feedback:link -- <n> <id…>` | Attach more suggestion uuids onto open Issue `#n` |
| `npm run feedback:complete -- <n>` | Close Issue `#n`, then judge-DELETE **all** linked suggestion ids |

### DB backup / migrate

Agents and humans: pull prod anytime you need live sheet data.

```bash
npm run db:backup:prod                       # inspect: 24h permanent cadence
npm run db:backup:prod:always-permanent      # before merging a migration PR
npm run db:backup                            # local ./data/app.db
npm run db:migrate                           # local only; backs up first
npm run db:migrate -- --list
```

**Retention:** a new *permanent* file under `data/backups/permanent/` is written only if the last permanent backup is missing or older than 24 hours. Otherwise the pull is scratch (`data/backups/scratch/*-latest.db`). Force with `--permanent`, `--always-permanent`, or `--scratch`. No auto-prune of permanent files.

**Merge-time exception:** when Jacob asks to merge a PR that includes a SQLite migration, run `db:backup:prod:always-permanent` first (always a new permanent file, even if one is newer than 24h). Inspect/debug pulls keep the 24h cadence. Do this at merge time, not at PR-open.

**Prod migrate:** do **not** run against live Fly unless Jacob says so. Merge/CI (deploy on `main`) applies in-app schema. After explicit OK for a local copy: `npm run db:backup:prod` then `npm run db:migrate -- --prod --jacob-ok` (restoring onto Fly is a separate approved step).

## Production (Fly.io)

App name and config: `fly.toml` (`freebooters-table`). Volume `freebooters_data` → `/app/data`.

**Pull requests.** Start a feature branch from the latest `origin/main`, push it to GitHub, and open a pull request targeting `main`. Review the diff and checks before merging on GitHub. After the merge, verify the Deploy Fly run for the merged commit and delete the local and remote feature branches.

**CI:** pushes to `main` run `.github/workflows/deploy-fly.yml` on free public GitHub Actions runners (`flyctl deploy --remote-only`). Jacob must set repo secret **`FLY_API_TOKEN`** (Settings → Secrets → Actions; `fly tokens create deploy -a freebooters-table`). Manual / rollback deploys: Actions → Deploy Fly → Run workflow → optional `ref`.

**Local / agent:**

```bash
export FLY_API_TOKEN="$FLY_KEY"   # Cursor Cloud secret name is FLY_KEY; Actions uses FLY_API_TOKEN
npm run fly:deploy-ref -- <branch|tag|sha>   # rollback without changing your checkout
# npm run fly:merge-and-deploy -- <pr#>      # only with Jacob's explicit merge OK
```

Also: `fly releases --app freebooters-table` / `fly releases rollback`.

## SQLite schema / merge

The app applies schema changes on startup in `src/db/client.ts`. See the schema 19 upgrade warning above before deployment.

**Merge-time backup (Jacob asks for merge; not at PR-open):**

1. If the PR includes a SQLite migration (in-app schema or `scripts/migrations`), run the prod backup tool first. That pull is **always permanent**, even if a permanent backup is newer than 24h (`npm run db:backup:prod:always-permanent`).
2. Inspect/debug pulls keep the 24h permanent cadence.
3. **Merge/CI** (deploy on `main`) applies the migration on Fly. Do not run prod migrate by hand unless Jacob says so.
