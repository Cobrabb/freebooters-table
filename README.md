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

By default, sync publishes `name`. For a private name, add `common_name: Salted Tombs`
to publish only the common name or leave `common_name:` blank to publish just the type.
Sync again after editing. Keep secrets out of drawn text, tags and descriptions.
Anyone at the table can select a location and click the pencil beside its name
to edit the current name in place (up to 60 characters). Press Enter or click ✓ to save,
or press Escape or click × to cancel. The shared name survives
syncs by `poi_id`. Clear it to restore the published label. To adopt a name permanently,
copy it into `common_name` and sync. The death form and death log editor suggest current
map names and accept free text. Saved entries retain their wording after renames.

**Fallen here** lists the newest deaths at a location using the name, class and level
recorded at death. Up to five appear. For six or more, the first four appear with a
count of the rest. Map selections link by stable location ID, even across renames.
The Judge can move a death by choosing another location in the log. Restoring a PC
removes the latest death. Deleting a sheet leaves its history intact.

The first startup with this feature creates `death_places` and links existing records
by unique published name or shared name, ignoring case and extra whitespace.
Jacob identified historical “Ancient Temple” entries as Dark Pyramid. Original text
is preserved. Unmatched or ambiguous text remains in the death log for Judge review.

## Table features

- Create characters with guided rolls (no rerolls) or choices, manage gear and treasure, and browse other players' Roll20-adapted sheets read-only.
- See who's online, roll custom dice (2–1000 sides) in the shared feed, shop and explore the map.
- Share notes and whiteboards with private, public or open access. Suggest improvements and vote on cards.
- Judges can roll dice and generate treasure, dungeons and monsters on desktop or phone. Generator results download as Markdown.
- At `/ring-puzzle`, the first Inward move locks control. The judge can reset the puzzle.
## Quick start (npm)

Requires Node.js 20+.

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Enter player PIN `665544` (default) or judge PIN `787878` to reach the table. Health (public): [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health).

With `GOOGLE_CLIENT_ID` and `GOOGLE_JUDGE_EMAIL` configured, select **Guest List** on the desktop table as Judge. The list shows allowed Google players, including `GOOGLE_PLAYER_EMAILS`, and excludes the Judge. Expand **Invite Player**, save a Gmail or Google Workspace address, then copy and send the invitation privately. The link points to the current server.

**Revoke** blocks Google login and ends the player's Google sessions and live connections. The first removal also signs out older Google player sessions that lack an email. PIN access and saved documents are unaffected. Changes persist in SQLite across restarts and override configured player addresses until you invite them again. Treat backups as containing private addresses and review access after restoring an older database.

PIN access remains independent. Before disabling it, check character and document ownership under each Google login, which has a separate player ID. Review existing sessions as well.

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

### Feedback / suggestions tables

- `suggestions` — `id`, `author_id`, `author_name`, `body`, `plus_count`, `created_at`, `updated_at`
- `suggestion_votes` — `(suggestion_id, voter_id)` PK, `created_at`

Routes: `GET /api/suggestions`, judge `DELETE /api/suggestions/:id`, judge `DELETE /api/suggestions` (mass-clear).

### Feedback and GitHub Issues

Use Node 22, `JUDGE_PIN` and an authenticated `gh` session. GitHub Issues are the durable record. Each issue body lists the linked suggestion IDs. Pulling leaves site cards intact. **Completing an issue deletes every linked card.**

```bash
npm run feedback:smoke                                    # classify/report only
npm run feedback:pull                                     # one Issue per unmapped card (+ archive)
npm run feedback:create -- --title "Player Notes" <id> <id…>  # one feature ← several cards
npm run feedback:link -- <issue#> <id> [id…]              # attach more ids onto an open Issue
npm run feedback:complete -- <issue#>                     # close + DELETE every linked id
```

Re-pulls skip IDs on open `from-feedback` issues. Mark loose or borderline ideas with `[Needs definition]` and the `needs-definition` label.

### Shops

- `shops` — `id`, `name`, `active`, `document_json` (items with optional `silver` sell price), `revision`, timestamps
- Blank/`null` silver = not listed for sale. Only **active** shops are open to players.
- Fresh DB seeds FotF Marketplace catalogs (one shop per item type) from Basic Rules (3-13-2019).
- Routes: `GET/POST /api/shops`, `GET/PATCH/DELETE /api/shops/:id`, `POST /api/shops/:id/buy`

### Whiteboards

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

## Project references

See [table rulings](docs/RULE_RULINGS.md), [sheet provenance](assets/template/SOURCE.md) and the [refactor backlog](REFACTOR_PLAN.md).

## Architecture

The desktop and mobile clients in `public/` share one server in `src/`. Feature modules handle HTTP requests and persist state in SQLite. The server rolls dice in `src/dice/roll.ts` and broadcasts rolls, presence and table changes through `src/ws/tableRealtime.ts`. The Turning Vault in `src/ringPuzzle/` is specific to that puzzle.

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

Run the two-browser checks above for multiplayer changes alongside the automated scenarios.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | TypeScript watch server (`tsx`) |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run compiled server |
| `npm run typecheck` | `tsc --noEmit` |
| [Database commands](#backups-and-migrations) | Snapshots, retention and migration safeguards |
| `npm run fly:deploy-ref -- <ref>` | Deploy a git ref to Fly (temp worktree; local tree unchanged) |
| `npm run fly:merge-and-deploy -- <pr#>` | Merge PR onto main (if mergeable), then deploy main |
| [Feedback commands](#feedback-and-github-issues) | Review suggestions and manage linked issues |

### Backups and migrations

Keep all snapshots under `data/backups/`. Never create root backup folders. Use `scratch/` for disposable pulls, `permanent/` for recovery snapshots and dated or schema-specific folders under `archive/` for historical sets. Keep SQLite sidecars with their database.

Review archives after 30 days. Retire snapshots only with maintainer approval and verified recovery coverage. Never auto-prune permanent or production backups.

```bash
npm run db:backup                            # local ./data/app.db
npm run db:backup:prod                       # pull for inspection
npm run db:migrate                           # local only; backs up first
npm run db:migrate -- --list
```

**Routine backups.** Keep a permanent copy when none exists or the last is older than 24 hours. Otherwise use scratch. Check for an identical local snapshot before keeping another. The local helper reuses the latest byte-identical standalone snapshot when a permanent copy is due. Use `--permanent`, `--always-permanent` (distinct checkpoint) or `--scratch` to override the default.

**Before merging a migration PR.** When Jacob approves that specific merge, first run `npm run db:backup:prod:always-permanent` for any in-app schema change or migration in `scripts/migrations`. Always create a fresh permanent production snapshot, even within 24 hours. This step is due at merge time, not when opening the PR.

**Deployment.** Merging to main triggers Fly deployment. On startup `src/db/client.ts` applies schema changes. Read the [schema 19 rollback warning](#diagnostic-edit-log-schema_version-19) before deploying. Manual live migrations require Jacob's explicit approval.

**Local production copy.** With explicit approval, run `npm run db:backup:prod` then `npm run db:migrate -- --prod --jacob-ok`. Restoring to Fly requires separate approval.

## Production (Fly.io)

Check the [migration and backup requirements](#backups-and-migrations) before merging or deploying.

App name and config: `fly.toml` (`freebooters-table`). Volume `freebooters_data` → `/app/data`.

**CI:** pushes to `main` run `.github/workflows/deploy-fly.yml` on free public GitHub Actions runners (`flyctl deploy --remote-only`). Jacob must set repo secret **`FLY_API_TOKEN`** (Settings → Secrets → Actions; `fly tokens create deploy -a freebooters-table`). Manual / rollback deploys: Actions → Deploy Fly → Run workflow → optional `ref`.

**Local / agent:**

```bash
export FLY_API_TOKEN="$FLY_KEY"   # Cursor Cloud secret name is FLY_KEY; Actions uses FLY_API_TOKEN
npm run fly:deploy-ref -- <branch|tag|sha>   # rollback without changing your checkout
# npm run fly:merge-and-deploy -- <pr#>      # only with Jacob's explicit merge OK
```

Also: `fly releases --app freebooters-table` / `fly releases rollback`.
