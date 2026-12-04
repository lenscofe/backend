# LENS API

The backend for **LENS Coffee**, a roaster in Addis Ababa that sells whole roasted beans. One API serves the three LENS frontends:

| Repo | What | Talks to the API |
|---|---|---|
| [lenscofeweb](https://github.com/lenscofe/lenscofeweb) | Public website, `lenscoffee.et` | Server-side reads (cached), browser checkout and bulk form |
| [miniapp](https://github.com/lenscofe/miniapp) | Telegram Mini App | Catalogue reads and orders signed with Telegram `initData` |
| [admin](https://github.com/lenscofe/admin) | Staff dashboard, `admin.lenscoffee.et` | Everything under `/v1/admin`, with a session cookie |

This repo owns:
- the database: schema, migrations and seed data
- every write: orders, stock, content and settings
- staff authentication
- the Telegram bot
- image upload tickets

## Stack

| | |
|---|---|
| Runtime | Node.js 22.12+ (24 in Docker), TypeScript, ESM |
| HTTP | [Hono](https://hono.dev) 4 with `@hono/zod-openapi`. Every route is validated with Zod and listed in the OpenAPI document |
| Database | PostgreSQL 17, Drizzle ORM 0.45, SQL migrations in `src/db/migrations` |
| Auth | Better Auth 1.7: email and password, sign-up disabled, sessions in Postgres |
| Telegram | grammY 1.48 (webhook bot), server-side `initData` HMAC verification |
| Storage | S3 API with presigned POST uploads. RustFS locally, AletCloud object storage in production |
| Tests | Vitest |

## Quick start

Requirements: Node.js 22.12+ and Docker.

```bash
cp .env.example .env     # set BETTER_AUTH_SECRET and REVALIDATE_SECRET
npm install
npm run setup            # Postgres + storage containers, migrations, bucket, seed data
npm run dev              # http://localhost:4000
```

- **Endpoint explorer:** http://localhost:4000/docs
- **API contract:** http://localhost:4000/openapi.json
- **Staff login:** `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`, used through the admin app.

## API overview

| Path | Auth | Purpose |
|---|---|---|
| `GET /health` | | Liveness and database check (200, or 503 when the database is down) |
| `GET /v1/catalog`, `/v1/products/{slug}` | | Active coffees. Stock is shown as in or out only |
| `GET /v1/pages`, `/v1/pages/{page}`, `/v1/settings` | | Published custom pages (menu, sitemap); sections of `home` or a custom page such as `story` (absolute image URLs); shop details |
| `POST /v1/orders` | rate limit | Website checkout. Idempotent on `idempotencyKey` |
| `GET /v1/orders/{code}` | | Customer status page data. No phone number or address |
| `POST /v1/bulk-requests` | rate limit | Café and office enquiries (with a honeypot field) |
| `POST/GET /v1/tg/orders` | `Authorization: tma <initData>` | Mini App checkout and "My orders" |
| `/api/auth/*` | | Staff sign-in and sign-out (Better Auth) |
| `/v1/admin/*` | staff session cookie | Orders, products (with story, flavour profile, brew guide and gallery), custom pages, website sections per page (draft and publish), settings, bulk requests, uploads |
| `POST /telegram/webhook` | Telegram secret header | Bot updates and staff status buttons |

**Error format** (all endpoints):

```json
{ "error": { "code": "out_of_stock", "message": "Sorry, Guji (250g) just sold out.", "fields": { "phone": "…" } } }
```

**Money** is always an integer number of santim (1 ETB = 100 santim).

### Contract for the frontends

`openapi.json` is committed. After changing a route, run `npm run openapi` and commit the result; CI fails if it is stale. Each frontend generates its types from this file with `npm run api:types`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | API with reload on change |
| `npm run check` | Typecheck, lint and tests |
| `npm run build` / `start` | Bundle to `dist/` / migrate, then run the bundle (`docker-entrypoint.sh`) |
| `npm run openapi` | Regenerate `openapi.json` |
| `npm run db:generate` | Create a SQL migration after changing `src/db/schema` |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Seed catalogue, homepage, settings and the owner account. Safe to re-run |
| `npm run staff -- list \| add \| reset-password \| remove` | Manage staff logins |
| `npm run storage:setup` | Create the media bucket with a public-read policy and the CORS rule for admin uploads |
| `npm run bot:webhook` | Register the Telegram webhook and the menu button |

In the production image, run the same scripts with `node dist/scripts/<name>.js`, for example `node dist/scripts/migrate.js` or `node dist/scripts/staff.js list`.

## Project layout

```
src/
  index.ts            server start and graceful shutdown
  app.ts              middleware, route mounting, OpenAPI document, error handler
  env.ts              environment validation (fails fast)
  routes/             HTTP layer: public, telegram (Mini App + webhook), admin/*
  middleware/         staff session, Telegram initData, per-IP rate limits
  services/           domain logic: orders, catalog, content, auth, storage, telegram, revalidate
  lib/                pure logic: pricing, order status flow, validation, section schemas
  openapi/            response schemas and route helpers
  db/                 Drizzle schema and SQL migrations
scripts/              migrate, seed, staff, storage, webhook, openapi export
deploy/               production stack for AletCloud (compose, Caddy, deploy + backup scripts, guide)
```

## How the important parts work

- **Placing an order:**
  - In one transaction, prices are read from the database (never from the client), and stock is reserved with `UPDATE … WHERE stock >= n`, so two customers can't buy the last bag.
  - Totals and the delivery fee are computed from shop settings.
  - Sending the same idempotency key again returns the same order.
  - The staff Telegram group is notified after the response is sent. A Telegram outage never blocks an order.
- **Status changes** lock the order row and follow the transition table in `src/lib/orders/status.ts`. The admin and the Telegram buttons share the same rules. Cancelling returns the stock.
- **Website cache:** the website caches the catalogue, homepage and settings. When one of them changes, this API calls the website's `POST /api/revalidate` with `REVALIDATE_SECRET` and the affected tags (`catalog`, `site-content`, `shop-settings`).
- **Background work:** notifications run after the response and are tracked. On `SIGTERM`, the server stops accepting connections, waits for those tasks, then closes the database pool.
- **Single instance:** rate limits are kept in memory. Run one API container, or move rate limiting to Postgres or Redis before scaling out.

## Security

- **Secrets:** validated at startup, read only from the environment, and never stored in the image.
- **Staff accounts:** created only with `npm run staff`.
  - Passwords are hashed with scrypt.
  - Sign-in is limited to 5 attempts per minute.
  - Sessions last 14 days, and a password reset ends every session.
- **CORS** allows only `WEB_URL`, `ADMIN_URL` and `MINIAPP_URL`. Only the admin sends cookies.
- **Mini App identity** comes only from `initData` whose signature checks out and which is less than 24 hours old.
- **Telegram webhook:** requests must carry the secret header. Status buttons work only in the configured staff chat.
- **Request limits:** request bodies are capped at 256 KB, and checkout and the bulk form are rate limited per IP.
- **Headers:** security headers on every response.
- **Database:** queries are parameterised, and check constraints guard stock, prices and delivery addresses.

## Deploy

Two ways to run LENS on AletCloud:
- **App hosting, no server:** each repo is its own AletCloud app. See [deploy/aletcloud-apps.md](deploy/aletcloud-apps.md). The container applies migrations on start, and `SEED_ON_START=true` seeds a fresh database.
- **One VPS:** [`deploy/`](deploy/README.md) contains the production setup for the **whole LENS stack** on one server:
- the compose file for the API, website, admin, Mini App and Caddy (automatic HTTPS)
- `deploy.sh` for releases
- nightly database backups
- a step-by-step AletCloud guide
