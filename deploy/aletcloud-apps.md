# Deploying LENS on AletCloud app hosting (no server)

Each repo becomes its own AletCloud **app**. AletCloud builds the repo's Dockerfile, runs it and serves it over HTTPS. There is no VPS, Caddy or `deploy.sh` to look after. (For running everything on one VPS instead, see [README.md](README.md).)

| App name (use these exactly) | Repo | Address | Type |
|---|---|---|---|
| `lenscofe-api` | backend | `https://lenscofe-api.app.aletcloud.com` | Web service |
| `lenscofeweb` | lenscofeweb | `https://lenscofeweb.app.aletcloud.com` | Web service |
| `lenscofe-admin` | admin | `https://lenscofe-admin.app.aletcloud.com` | Web service |
| `lenscofe-tg` | miniapp | `https://lenscofe-tg.app.aletcloud.com` | Web service |

**Why the names matter:** the frontends' Dockerfiles have these addresses built in as defaults. If a name is taken, or AletCloud gives an app a different address, change the defaults in that repo's Dockerfile (`NEXT_PUBLIC_*` / `VITE_*`) and the matching variables below, then redeploy.

**For every app:**
- Route path: `/`.
- Don't link a database except where stated.
- No port setting is needed. Every image listens on the `PORT` AletCloud sets.
- AletCloud detects the Dockerfile and uses it in place of buildpacks. If the form still says "Cloud Native Buildpacks", choose the Dockerfile under **Advanced**.

## 1. Database and bucket

1. **Database:** create a PostgreSQL database (latest version) named `lens-db`.
   - The free *Solo* plan works to start. It has no backups and a 10-connection limit.
   - *Pro* (150 ETB/month) adds backups.
2. **Bucket:** create a bucket, e.g. `lens-media`, with **Public read** turned on. AletCloud may add a prefix to the name; that's fine.

## 2. API: `lenscofe-api`

1. **New app:** create it from the `lenscofe/backend` repo, as a web service.
2. **Link:** link `lens-db`, which sets `DATABASE_URL`. Link the bucket, which sets `AWS_*` and `S3_BUCKET`; the API reads those names directly.
3. **Environment variables:** generate the two secrets on your computer with `openssl rand -base64 32` and `openssl rand -hex 24`.

   ```
   PUBLIC_API_URL=https://lenscofe-api.app.aletcloud.com
   WEB_URL=https://lenscofeweb.app.aletcloud.com
   ADMIN_URL=https://lenscofe-admin.app.aletcloud.com
   MINIAPP_URL=https://lenscofe-tg.app.aletcloud.com
   WEB_REVALIDATE_URL=https://lenscofeweb.app.aletcloud.com/api/revalidate
   BETTER_AUTH_SECRET=<openssl rand -base64 32>
   REVALIDATE_SECRET=<openssl rand -hex 24>     # the website needs the same value
   DATABASE_SSL=prefer                          # TLS when the database offers it
   DATABASE_POOL_MAX=5                          # the Solo database allows 10 connections
   SEED_ON_START=true                           # first deploy only, see step 4
   SEED_ADMIN_EMAIL=<owner's email>
   SEED_ADMIN_PASSWORD=<a long temporary password>
   ```
4. **Deploy.** On start, the container:
   - applies database migrations (every deploy)
   - because of `SEED_ON_START=true`: adds the starter coffees, homepage, shop settings and owner account, skipping anything that exists
   - tries to set the bucket's CORS rule, so the admin can upload images
5. **Check:** open `https://lenscofe-api.app.aletcloud.com/health`. It should show `{"status":"ok",…}`.
6. **After the first successful deploy:** delete `SEED_ADMIN_PASSWORD` and set `SEED_ON_START=false`.

**Image uploads.** If the API log says the CORS rule could not be applied, add it in the bucket's settings, or ask AletCloud support to:
```json
[{ "AllowedOrigins": ["https://lenscofe-admin.app.aletcloud.com"], "AllowedMethods": ["POST", "GET"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600 }]
```

**Images upload but don't show.** The bucket's public address is assumed to be `<endpoint>/<bucket>`, e.g. `https://s3.aletcloud.com/lens-media`. If AletCloud shows a different public URL, set `S3_PUBLIC_URL` to it.

## 3. Website: `lenscofeweb`

1. **New app:** create it from `lenscofe/lenscofeweb`, as a web service.
2. **Environment variables:**
   ```
   API_URL=https://lenscofe-api.app.aletcloud.com
   REVALIDATE_SECRET=<same value as the API>
   ```
3. **Deploy.**
4. **Check:**
   - `https://lenscofeweb.app.aletcloud.com` shows the coffees.
   - Hiding a coffee in the admin removes it from the homepage within a second or two.

## 4. Admin: `lenscofe-admin`, and Mini App: `lenscofe-tg`

1. **New apps:** create one from `lenscofe/admin` and one from `lenscofe/miniapp`. No environment variables are needed.
2. **Admin:** open `https://lenscofe-admin.app.aletcloud.com`, sign in with the seed account, then change the password (see step 6).
3. **Optional, Mini App:** if product photos come from a different host than `https://s3.aletcloud.com`, set `CSP_IMG_SRC` to that host.

## 5. Telegram

1. **Create the bot:** in @BotFather, use `/newbot`.
2. **Mini App URL:** under Bot Settings → Configure Mini App, set it to `https://lenscofe-tg.app.aletcloud.com`.
3. **API settings:** add these to `lenscofe-api` and redeploy:
   ```
   TELEGRAM_BOT_TOKEN=<from BotFather>
   TELEGRAM_WEBHOOK_SECRET=<openssl rand -hex 32>
   ```
4. **Register the webhook** from your computer, in the backend folder:
   ```bash
   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... \
   PUBLIC_API_URL=https://lenscofe-api.app.aletcloud.com MINIAPP_URL=https://lenscofe-tg.app.aletcloud.com \
   npm run bot:webhook
   ```
5. **Staff group:** add the bot to the staff group and send `/chatid`. Put the number in `TELEGRAM_STAFF_CHAT_ID` on the API and redeploy.
6. **Bot username:** if the bot's username isn't `lens_coffee_bot`, change the default `VITE_TELEGRAM_BOT_USERNAME` (miniapp Dockerfile) and `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` (web Dockerfile), then redeploy both.

## 6. Staff accounts and passwords

App hosting has no shell, so run the staff tool from your computer against the database:

1. In the database settings, turn on **public access**, and copy the external connection string.
2. In the backend folder, run:
   ```bash
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- reset-password <owner email>
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- add hana@example.com "Hana Bekele"
   ```
3. Turn public access off again.

## Releases

- **Automatic deploys:** pushing to `main` on GitHub redeploys that app, if auto-deploy is on in the app settings. Otherwise press **Deploy**.
- **Migrations:** they run automatically when the new API version starts. Keep schema changes additive, because the old version keeps serving until the new one is healthy.
- **Rollback:** redeploy the previous commit from the app's deploy history.

## Custom domain: lenscofe.com

The domain is **lenscofe.com** (bought December 2026). Nothing below has been done yet: do it
when the AletCloud deploy is healthy, one app at a time, and check each before the next.

| Address | App | Notes |
|---|---|---|
| `lenscofe.com` | `lenscofeweb` | The website |
| `www.lenscofe.com` | `lenscofeweb` | Same app; it should send visitors on to `lenscofe.com` |
| `api.lenscofe.com` | `lenscofe-api` | Orders, admin data, Telegram webhook |
| `admin.lenscofe.com` | `lenscofe-admin` | Staff dashboard |
| `tg.lenscofe.com` | `lenscofe-tg` | Telegram Mini App |

1. **Add the domains:** in each app's settings, add its address from the table, then create the
   TXT (ownership) and A or CNAME records AletCloud shows, at the registrar where lenscofe.com is
   managed. Wait until AletCloud shows each certificate as issued.
2. **Update the API's variables** (`lenscofe-api`), then redeploy it:
   ```
   PUBLIC_API_URL=https://api.lenscofe.com
   WEB_URL=https://lenscofe.com
   ADMIN_URL=https://admin.lenscofe.com
   MINIAPP_URL=https://tg.lenscofe.com
   WEB_REVALIDATE_URL=https://lenscofe.com/api/revalidate
   ```
3. **Update the frontends** and redeploy each:
   - website (`lenscofeweb`): `NEXT_PUBLIC_SITE_URL=https://lenscofe.com`,
     `NEXT_PUBLIC_API_URL=https://api.lenscofe.com`, `API_URL=https://api.lenscofe.com`
   - admin (`lenscofe-admin`): `VITE_API_URL=https://api.lenscofe.com`, `VITE_WEB_URL=https://lenscofe.com`
   - Mini App (`lenscofe-tg`): `VITE_API_URL=https://api.lenscofe.com`, `VITE_WEB_URL=https://lenscofe.com`
   The Dockerfiles' address defaults still point at the `*.app.aletcloud.com` addresses; change
   them in the same release, so a later deploy without the variables can't fall back to them.
4. **Bucket CORS:** add `https://admin.lenscofe.com` to `AllowedOrigins` (keep the old admin
   address until the switch is done), so staff can still upload photos.
5. **Telegram:** in BotFather set the Mini App URL to `https://tg.lenscofe.com`, then re-run
   `npm run bot:webhook` so the webhook points at `https://api.lenscofe.com`.
6. **Check:** `https://api.lenscofe.com/health`, the website, an admin sign-in and a test order.
   Keep the old `*.app.aletcloud.com` addresses working until everything above passes.

## Costs (AletCloud list prices, before VAT)

| | Plan | ETB/month |
|---|---|---|
| One app (the admin gets the least traffic) | Solo | free |
| Three apps | Pro, 360 each | 1,080 |
| Database | Solo / Pro (with backups) | free / 150 |
| Bucket, 5 GB | | 50 |
| **Total** | | **≈ 1,130 to 1,280** |

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| API log: `Invalid environment variables` | A variable from step 2 is missing; the log names it |
| API log: connection or TLS errors | Check the database is linked; `DATABASE_SSL=prefer` falls back to a plain connection inside AletCloud's network |
| `too many connections` | Lower `DATABASE_POOL_MAX`, or move to the Pro database |
| Website says "We'll be right back" | The API is down, or `API_URL` is wrong |
| Admin login works but the next page asks you to sign in again | `ADMIN_URL` on the API doesn't match the admin's real address |
| Website changes appear late | `REVALIDATE_SECRET` differs between the API and the website, or `WEB_REVALIDATE_URL` is wrong |
