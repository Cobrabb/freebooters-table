# Freebooters Table

Shared multiplayer game table for **Freebooters on the Frontier** (2e Basic Rules playtest).

Stack: **Node.js + TypeScript**, HTTP (Express), native **WebSocket** (scaffold), **SQLite**, static frontend.

**Local-first:** develop and validate on localhost. Cheap PaaS deploy (Fly.io / Railway) comes only after local multi-browser acceptance.

## Status (scaffold-local)

This slice provides:

- App layout ready to grow into REST + WebSocket + SQLite + static UI
- SQLite file under `./data/app.db` (gitignored)
- Env-based `SITE_PIN` config stub (auth/session **not** enforced yet)
- One-command local run via `npm` or Docker Compose
- Minimal health/placeholder page at `/`

Not in this slice: PIN sessions, table UI, dice, sheets, or chargen.

## Quick start (npm)

Requires Node.js 20+.

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Health JSON: [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health).

Production-ish local run:

```bash
npm run build
npm start
```

## Quick start (Docker Compose)

```bash
cp .env.example .env   # optional; compose has defaults
docker compose up --build
```

App binds to `127.0.0.1:3000` on the host. SQLite persists in `./data`.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` inside Docker) |
| `DATA_DIR` | `./data` | Data directory |
| `DATABASE_PATH` | `./data/app.db` | SQLite file |
| `SITE_PIN` | `123456` | Must be **6 digits**. Loaded and validated at boot; **request auth is next slice** |
| `SESSION_SECRET` | (dev placeholder) | Reserved for signed session cookies |

See `.env.example`. Do not commit `.env` or `*.db`.

### PIN stub (intentional)

`SITE_PIN` is required config so later auth work has a single place to read from. The scaffold does **not** gate pages or APIs. Wrong/missing shape fails process start; correct PIN is not checked on HTTP yet.

## Layout

```
src/
  config/env.ts      # env + SITE_PIN parsing
  db/client.ts       # SQLite open + minimal schema
  ws/placeholder.ts  # /ws upgrade stub
  app.ts             # Express + /health + static
  index.ts           # process entry
public/              # placeholder UI
assets/template/     # Roll20 Freebooters.html/css for later sheet-adapt
vendor/              # FotF2e Basic Rules PDF reference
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

1. **pin-session** — hash PIN, rate limits, HttpOnly cookie, gate REST + WebSocket  
2. **table-shell** — blank table, presence chrome, tabs  
3. **realtime-presence-dice** — shared dice + presence  
4. **sheet-adapt** / **chargen-flow** — character sheet + Basic Rules creation  
5. **local-acceptance** then **paas-deploy**
