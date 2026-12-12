# Freebooters Table

Shared multiplayer game table for **Freebooters on the Frontier** (2e Basic Rules playtest).

Stack: **Node.js + TypeScript**, HTTP (Express), native **WebSocket**, **SQLite**, static frontend.

**Local-first:** develop and validate on localhost. Cheap PaaS deploy (Fly.io / Railway) comes only after local multi-browser acceptance.

## Status

**Done:** `scaffold-local`, `pin-session`, `table-shell`

- Node/TS app with SQLite under `./data/app.db` (gitignored)
- 6-digit PIN auth: scrypt-hashed PIN, rate limits, HttpOnly session cookie
- REST under `/api/*` and WebSocket `/ws` require a valid session
- Post-auth **game table shell**: blank personal surface, presence list chrome (stub until realtime), tab chrome with viewport-scaled max tabs, one document on the table at a time
- One-command local run via `npm` or Docker Compose

Not yet: live presence/dice, real sheets, chargen, PaaS deploy.

## Quick start (npm)

Requires Node.js 20+.

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Enter PIN `123456` (default) to reach the table. Health (public): [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health).

### View the table shell

1. `npm run dev` → open `http://127.0.0.1:3000`
2. Unlock with the site PIN
3. You should see the blank felt surface, **At the table** presence chrome, and tab bar
4. Click **Open sample sheet** to place a stub document on *your* surface; switch/close tabs — only one document shows at a time; tab limit shrinks on narrower windows

## Verify PIN session locally

Unauthorized gated API:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/api/ping
# → 401
```

Unlock with PIN, then retry with the session cookie:

```bash
curl -s -c /tmp/ft-cookies -H 'Content-Type: application/json' \
  -d '{"pin":"123456"}' http://127.0.0.1:3000/auth/pin
curl -s -b /tmp/ft-cookies http://127.0.0.1:3000/api/ping
# → {"ok":true,"pong":true,"sessionId":"…"}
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
| `SITE_PIN` | 6 digits; hashed with **scrypt** at boot (plaintext discarded) |
| `SITE_PIN_HASH` | Optional precomputed `scrypt$…` hash instead of plaintext PIN |
| `POST /auth/pin` | Validates PIN; sets **HttpOnly** `ft_session` cookie (`Secure` in production) |
| Rate limit | Failed PIN attempts per IP → 429 + `Retry-After` after threshold |
| `GET /auth/me`, `/api/*` | Require session |
| `GET /ws` | WebSocket upgrade requires session cookie |
| `GET /health`, static `/` | Public |

Never log the PIN. Clubhouse lock + rate limits — not bank-grade auth.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` inside Docker) |
| `DATA_DIR` | `./data` | Data directory |
| `DATABASE_PATH` | `./data/app.db` | SQLite file |
| `SITE_PIN` | `123456` | 6 digits (or set `SITE_PIN_HASH`) |
| `SESSION_SECRET` | (dev placeholder) | Signs session cookies |
| `SESSION_TTL_SEC` | `604800` | Cookie / DB session lifetime |
| `PIN_MAX_FAILURES` | `5` | Failures before lockout |
| `PIN_WINDOW_MS` | `900000` | Failure window |
| `PIN_LOCKOUT_MS` | `900000` | Lockout duration |

See `.env.example`. Do not commit `.env` or `*.db`.

## Layout

```
src/
  auth/              # PIN hash, rate limit, sessions, routes, middleware
  config/env.ts
  db/client.ts       # SQLite + sessions table
  ws/placeholder.ts  # gated /ws
  app.ts
  index.ts
public/              # PIN gate + post-auth table shell (app.js, table.js)
assets/template/     # Roll20 sheet for later sheet-adapt
vendor/              # FotF2e Basic Rules PDF
data/                # SQLite (gitignored contents)
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | TypeScript watch server (`tsx`) |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run compiled server |
| `npm run typecheck` | `tsc --noEmit` |

## Next slices

1. **realtime-presence-dice** — shared dice + live presence on this shell  
2. **sheet-adapt** / **chargen-flow**  
3. **local-acceptance** then **paas-deploy**
