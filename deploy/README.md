# Deploying LENS on AletCloud

This guide takes the four LENS apps from zero to live on [AletCloud](https://aletcloud.com) (ALET Technologies, Addis Ababa). The data stays in Ethiopia, and billing is in birr.

> **No server?** AletCloud app hosting runs each repo as its own app, with no VPS to manage. Follow [aletcloud-apps.md](aletcloud-apps.md) instead. This guide covers running everything on one VPS.

```
                    ┌────────────────────── AletCloud VPS ──────────────────────┐
lenscoffee.et ────► │                    ┌─► web      (Next.js, :3000)          │
admin.lenscoffee.et►│  Caddy (HTTPS) ────┼─► admin    (static, :80)             │
tg.lenscoffee.et ──►│   :80 / :443       ├─► miniapp  (static, :80)             │
api.lenscoffee.et ─►│                    └─► api      (Hono, :4000) ──┐         │
                    └─────────────────────────────────────────────────┼─────────┘
                                 AletCloud managed PostgreSQL ◄────────┤
                                 AletCloud object storage (S3) ◄───────┘
                                 api.telegram.org ◄──── bot notifications (outbound HTTPS)
```

| Piece | AletCloud product | Notes |
|---|---|---|
| Apps | **Cloud VPS**, Ubuntu 24.04. 2 vCPU / 4 GB recommended; 1 vCPU / 2 GB works but builds are slow | Docker runs all four apps and Caddy |
| Database | **Managed PostgreSQL** 15+ | Daily snapshots by AletCloud, plus our own nightly dump |
| Images | **Object storage** (S3-compatible), one public-read bucket | Staff upload product and homepage images straight from the admin |
| Domain | Any registrar | For example `lenscoffee.et`, with the subdomains `www`, `api`, `admin` and `tg` |

**Confirm with AletCloud support first:**
1. Outbound HTTPS to `api.telegram.org` is allowed. The bot needs it.
2. The managed Postgres version and connection limit, and whether connections go through a pooler. If they do, set `DATABASE_PREPARED_STATEMENTS=false`.
3. The object storage endpoint URL, whether it needs path-style URLs, how to make a bucket publicly readable, and whether bucket CORS rules are supported.

---

## 1. Create the services

### 1.1 PostgreSQL
1. Create a managed PostgreSQL database named `lens`.
2. Allow connections only from the VPS. Use the private network if AletCloud offers one.
3. Copy the connection string, e.g. `postgres://USER:PASSWORD@HOST:5432/lens`. If you connect over the public internet, use `DATABASE_SSL=require`.

### 1.2 Object storage
1. Create a bucket named `lens-media`, and an access key restricted to that bucket.
2. Note the **endpoint** (e.g. `https://s3.aletcloud.com`) and the **public URL** of the bucket's objects (e.g. `https://s3.aletcloud.com/lens-media`).
3. Allow uploads from the admin (CORS). The admin uploads images straight from the browser. `./deploy.sh --seed` applies this rule automatically; if AletCloud only accepts CORS rules in its console, add it there:
   ```json
   [{ "AllowedOrigins": ["https://admin.lenscoffee.et"], "AllowedMethods": ["POST", "GET"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600 }]
   ```
4. Make objects publicly readable. `./deploy.sh --seed` applies a public-read policy; if AletCloud manages this in the console, set it there instead.

### 1.3 VPS and DNS
1. Create an Ubuntu 24.04 VPS and add your SSH key. In the firewall, open only ports 22, 80 and 443.
2. Point the DNS records at the VPS's public IP:
   ```
   A  lenscoffee.et        → <VPS IP>
   A  www.lenscoffee.et    → <VPS IP>
   A  api.lenscoffee.et    → <VPS IP>
   A  admin.lenscoffee.et  → <VPS IP>
   A  tg.lenscoffee.et     → <VPS IP>
   ```

## 2. Prepare the server

```bash
ssh root@<VPS IP>
curl -fsSL https://get.docker.com | sh                                  # Docker Engine + Compose
adduser --disabled-password --gecos "" lens && usermod -aG docker lens  # deploy user
mkdir -p /srv/lens/backups && chown -R lens:lens /srv/lens
apt-get install -y unattended-upgrades git && dpkg-reconfigure -f noninteractive unattended-upgrades
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config && systemctl reload ssh
```

Clone the four repos side by side, as the `lens` user:

```bash
su - lens
cd /srv/lens
git clone https://github.com/lenscofe/backend.git
git clone https://github.com/lenscofe/lenscofeweb.git web
git clone https://github.com/lenscofe/admin.git
git clone https://github.com/lenscofe/miniapp.git
```

The website repo must be cloned into a folder named `web`, because the compose file looks for `../../web`.

## 3. Configure

```bash
cd /srv/lens/backend/deploy
cp lens.env.example lens.env && chmod 600 lens.env
nano lens.env
```

Fill in every value. Generate the secrets on the server:

```bash
openssl rand -base64 32   # BETTER_AUTH_SECRET
openssl rand -hex 24      # REVALIDATE_SECRET
openssl rand -hex 32      # TELEGRAM_WEBHOOK_SECRET
```

`DOMAIN`, `S3_PUBLIC_URL` and `TELEGRAM_BOT_USERNAME` are built into the frontends, so changing them requires `./deploy.sh` to rebuild.

## 4. First deploy

```bash
./deploy.sh --seed
```

The script runs these steps in order:
1. Builds the four images. Secrets are never stored in an image, because the frontends only receive public URLs.
2. Applies database migrations.
3. Seeds the catalogue, homepage, settings and owner account, and applies the bucket policy and the CORS rule for admin uploads.
4. Starts everything. Caddy obtains HTTPS certificates for all five hostnames.
5. Waits until every service is healthy.

Then:
1. Open `https://admin.lenscoffee.et` and sign in with the seed account.
2. Rotate that password right away:
   ```bash
   docker compose --env-file lens.env run --rm --no-deps api node dist/scripts/staff.js reset-password owner@lenscoffee.et
   ```
3. Delete `SEED_ADMIN_PASSWORD` from `lens.env`.

## 5. Telegram

1. **Create the bot:**
   - In Telegram, message **@BotFather**, send `/newbot`, and pick a name such as `LENS Coffee` / `lens_coffee_bot`.
   - Put the token in `TELEGRAM_BOT_TOKEN`.
2. **Set the Mini App URL:** in BotFather go to `/mybots` → your bot → **Bot Settings** → **Configure Mini App**, and set the URL to `https://tg.lenscoffee.et`.
3. **Apply the change:** run `./deploy.sh` (it restarts the API with the token), then register the webhook and the "Shop" menu button:
   ```bash
   docker compose --env-file lens.env run --rm --no-deps api node dist/scripts/set-telegram-webhook.js
   ```
4. **Set up the staff group:**
   - Create a group such as "LENS Orders" and add the bot.
   - Send `/chatid` in the group. Copy the number into `TELEGRAM_STAFF_CHAT_ID`.
   - Restart the API: `docker compose --env-file lens.env up -d api`.
5. **Test it:**
   - Open the bot, tap **Open the shop** (or the **Shop** menu button) and place a pickup order.
   - The order should appear in the staff group with action buttons, and in the admin.
   - Cancel it from the admin. The customer receives the update in Telegram.

## 6. Staff accounts

```bash
alias lens-api='docker compose --env-file /srv/lens/backend/deploy/lens.env -f /srv/lens/backend/deploy/docker-compose.yml run --rm --no-deps api'
lens-api node dist/scripts/staff.js add hana@lenscoffee.et "Hana Bekele"         # role: staff
lens-api node dist/scripts/staff.js add owner2@lenscoffee.et "Owner Name" owner
lens-api node dist/scripts/staff.js list
lens-api node dist/scripts/staff.js reset-password hana@lenscoffee.et            # also signs them out everywhere
lens-api node dist/scripts/staff.js remove hana@lenscoffee.et
```

`add` and `reset-password` print a random password once. Share it privately.

## 7. Releases and rollback

```bash
cd /srv/lens/backend/deploy
./deploy.sh --pull
```

What happens:
- All four repos are pulled, images are rebuilt, and migrations run.
- Each container is replaced, so expect a few seconds of downtime per app.
- In-flight orders finish first, thanks to the 30-second grace period.

**Rollback:**
1. In the affected repo, run `git checkout <previous tag or commit>`.
2. Run `./deploy.sh` again.

Migrations only move forward. Keep schema changes compatible with the previous release: add columns first, and remove them in a later release.

**Tag releases** in each repo (`git tag v1.2.0 && git push --tags`), so a rollback target is always one command away.

## 8. Backups and monitoring

**Database:**
- Turn on AletCloud's daily snapshots.
- Keep our own nightly dump as well:
  ```bash
  crontab -e   # as the lens user
  15 3 * * *  /srv/lens/backend/deploy/backup-db.sh >> /srv/lens/backups/backup.log 2>&1
  ```
- Copy `/srv/lens/backups` off the server weekly.
- Test a restore into a scratch database before you need it:
  ```bash
  gunzip -c /srv/lens/backups/lens-YYYY-MM-DD.sql.gz | psql "$SCRATCH_DATABASE_URL"
  ```

**Images:** turn on bucket versioning if AletCloud offers it.

**Uptime:** monitor both URLs with UptimeRobot or Better Stack:
- `https://api.lenscoffee.et/health` returns 503 if the database is unreachable.
- `https://lenscoffee.et/api/health`.

**Logs:**
```bash
docker compose --env-file lens.env logs -f api      # JSON, one line per request
docker compose --env-file lens.env logs -f web
docker compose --env-file lens.env logs -f caddy    # access log
```
Logs rotate at 10 MB × 5 files per container.

## 9. Security checklist

- [ ] `lens.env` is `chmod 600`, owned by `lens`, and not in git.
- [ ] The seed password was rotated and removed from `lens.env`.
- [ ] The firewall allows only ports 22, 80 and 443, and SSH accepts keys only.
- [ ] The database accepts connections only from the VPS.
- [ ] The storage key is limited to the `lens-media` bucket, and bucket CORS allows only the admin domain.
- [ ] `TELEGRAM_WEBHOOK_SECRET` and `TELEGRAM_STAFF_CHAT_ID` are set.
- [ ] Uptime monitoring and nightly backups are on, and a restore has been tested.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| The API exits at start with `Invalid environment variables` | A value in `lens.env` is missing or malformed. The log names it |
| The website shows "We'll be right back" | The API is down or can't reach the database. Check `logs api` and `/health` |
| The admin login works but every page asks you to sign in again | `DOMAIN` doesn't match the hostnames you use, so the cookie is set for another site |
| Admin image upload fails | Bucket CORS is missing `https://admin.DOMAIN`, or the key lacks `PutObject` |
| Images upload but don't show | The bucket isn't public-read, or `S3_PUBLIC_URL` is wrong. Fixing it requires a rebuild |
| Website changes appear late | `REVALIDATE_SECRET` differs between API and web, or the web container was renamed. Check for `website revalidate` warnings in the API log |
| The bot doesn't answer | Re-run `set-telegram-webhook.js`, and check `curl -I https://api.telegram.org` from the server |
| Status buttons say "Not allowed here." | `TELEGRAM_STAFF_CHAT_ID` doesn't match. A group upgraded to a supergroup gets a new ID |
| `prepared statement … does not exist` | There is a pooler in front of the database. Set `DATABASE_PREPARED_STATEMENTS=false` |
