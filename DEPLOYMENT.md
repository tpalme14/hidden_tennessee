# Deploying Hidden Tennessee

This guide covers the approved **$0 deployment** (M07-T05, developer decisions Z1–Z10, 2026-11-28; ADR-004 and ADR-008 as amended; Specification 7 §10.4.1 as amended):

- **Application:** one [Render](https://render.com) **Free** web service (`render.yaml`). It serves the API, the auth endpoints, and the built React app from one HTTPS origin.
- **Database:** one [Neon](https://neon.tech) **Free** project with PostgreSQL 17 and PostGIS.
- **Password-reset email:** [Brevo](https://www.brevo.com)'s free transactional API, subject to verifying eligibility (§11).
- **Map tiles:** OpenStreetMap's standard tiles. Stadia Maps is a documented fallback that is never switched to automatically (§12).
- **Backups:** encrypted backups stored off the provider, made by the scripts in `scripts/` (§8).

> **Read §1 before creating anything.** Several steps need a separate developer authorization: provisioning, the production import, and opening registration. This document gives the procedure but does not grant those authorizations.

---

## 1. Guardrails

| Rule                                       | Why                                                                                                                                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No payment method on any account**       | Z1 requires $0 recurring cost. Without a card, exceeding a free limit **suspends** the service or database rather than charging you.                                                                                         |
| **Personal accounts, not university ones** | Developer decision; keeps ownership after the course.                                                                                                                                                                        |
| **MFA on every account**                   | These accounts can read the production database and the users' personal data.                                                                                                                                                |
| **Secrets never in the repository**        | Database URLs, `BETTER_AUTH_SECRET`, `BREVO_API_KEY`, and the backup passphrase are kept only in the provider dashboards and your password manager.                                                                          |
| **Deploys are manual**                     | `autoDeployTrigger: "off"`. Every deploy follows §6.                                                                                                                                                                         |
| **Trip sharing stays off**                 | `TRIP_SHARING_ENABLED=false` until the access-log review and a separate approval (ADR-014 decision 10).                                                                                                                      |
| **Registration stays closed**              | `REGISTRATION_ENABLED=false`, enforced on the server (§9a). It opens only after the proxy verification (§9), password-reset delivery (§11), and the release-checklist gates pass, and only with your explicit authorization. |
| **Backups never in git**                   | `.gitignore` excludes `*.dump*` and `HiddenTennesseeBackups/`. Backups contain emails, password hashes, and sessions.                                                                                                        |

**Compute suspension and data loss are different things.** Render Free spins the web service down after 15 idle minutes, and Neon scales compute to zero after 5. Both wake on the next request. Hitting a monthly free limit suspends compute until the next month. None of these deletes data. Neon keeps the data of a suspended project. Specification 7 §10.4.1 allows these temporary suspensions, but requires that data is never expired or deleted. The off-provider backups (§8) are the safeguard if that ever stops being true.

---

## 2. What you need on the workstation

- Git and Node.js 22 (the same major as `NODE_VERSION` in `render.yaml`).
- Docker Desktop. The backup and restore scripts run `pg_dump` and `pg_restore` inside the `postgis/postgis:17-3.5` image, so no local PostgreSQL install is needed.
- Windows PowerShell 5.1 or later.
- A password manager. It holds the database URLs, the backup passphrase, and the Brevo key.

---

## 3. Create the accounts (developer only)

Create these in this order. Use a **personal** email, turn on **MFA**, and **add no card**. Decline optional marketing, analytics, and cookie consents.

1. **Neon** (https://console.neon.tech). The Free plan needs no card.
2. **Render** (https://dashboard.render.com). Sign up with email, or with the personal GitHub account that owns this repository. Connecting GitHub grants Render read access to the repository you choose; give it **only this repository**.
3. **Brevo** (https://app.brevo.com). Before going further, check the eligibility points in §11.
4. _(Optional, only if OpenStreetMap tiles are refused, §12.)_ **Stadia Maps.**

If any sign-up asks for a card, a subscription, or acceptance of paid terms, **stop** and report it. Do not work around it.

---

## 4. Neon: the database

1. Create a project.
   - **Postgres version:** 17.
   - **Region:** AWS US East 2 (Ohio). This sits next to Render's `ohio` region.
   - **Name:** for example `hidden-tennessee`.
2. Keep the default branch (`main`), database (`neondb`), and owner role (`neondb_owner`). The migrations need the owner role, because it can run `CREATE EXTENSION postgis`.
3. Under **Compute**, keep the Free defaults: 0.25 CU, scale to zero.
4. Open **Connect** and copy two connection strings into your password manager:
   - **Direct:** the host has **no** `-pooler`. Used by the application, migrations, backups, and the import.
   - **Pooled:** the host contains `-pooler`. Not used for now; keep it for reference.

   Both must end with `sslmode=require`. **Never paste them into a file inside the repository.**

5. Confirm PostGIS is available. In the Neon SQL editor, run:
   ```sql
   SELECT name, default_version FROM pg_available_extensions WHERE name = 'postgis';
   SHOW server_version;
   ```
   Expect PostGIS 3.5.x and server 17.x. The extension is created by the first migration (§6), not by hand.

---

## 5. Render: the web service

1. In the Render dashboard, choose **New → Blueprint** and pick this repository and the `main` branch. Render reads `render.yaml`.
2. Render asks for the `sync: false` values:

   | Variable          | Value                                                                                                                                                                                                                  |
   | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`    | The Neon **direct** string (`sslmode=require`).                                                                                                                                                                        |
   | `BETTER_AUTH_URL` | The service's public origin, `https://<service-name>.onrender.com`. If Render picks a different subdomain (for example because the name is taken), set this to the URL it shows. Update it and redeploy if it changes. |
   | `MAIL_TRANSPORT`  | `disabled` for the first deploy. Reset requests then answer `503` safely. Change it to `brevo` in §11.                                                                                                                 |
   | `BREVO_API_KEY`   | Leave empty until §11.                                                                                                                                                                                                 |
   | `MAIL_FROM`       | Leave empty until §11.                                                                                                                                                                                                 |

   `BETTER_AUTH_SECRET` is generated by Render. Do not copy it anywhere. Rotating it signs every user out.

3. Confirm the plan shows **Free** and that no payment step appears. **Before the first deploy, apply the migrations (§6).** The application expects the schema to exist.
4. Deploy manually: **Manual Deploy → Deploy latest commit**. The build runs `npm ci --include=dev`, `prisma generate`, and both builds. The service starts `node backend/dist/server.js` on Render's `PORT`.
5. With no `healthCheckPath`, Render checks only that the port accepts TCP connections, so the check never wakes Neon. `GET /health` still answers `{"status":"ok"}` without touching the database.

---

## 6. Every schema change or deploy: backup → migrate → deploy

Render Free cannot run a `preDeployCommand`, so migrations run from the workstation. Follow this order every time:

```powershell
# 1. Backup first (§8) — label it pre-migration or pre-deploy.
$env:HT_BACKUP_DATABASE_URL = "<Neon DIRECT url from your password manager>"
$env:HT_BACKUP_PASSPHRASE  = "<backup passphrase from your password manager>"
.\scripts\backup-database.ps1 -Label pre-deploy

# 2. Check which database Prisma will touch and what is pending.
#    DATABASE_URL set in the session takes precedence over backend\.env (dotenv never overrides).
$env:DATABASE_URL = $env:HT_BACKUP_DATABASE_URL
cd backend
node ..\node_modules\prisma\build\index.js migrate status
#    Read the output: the host must be your Neon host and the database neondb.

# 3. Apply committed migrations only (never "migrate dev" or "db push" against Neon).
node ..\node_modules\prisma\build\index.js migrate deploy
cd ..

# 4. Clear the secrets from the session.
Remove-Item Env:DATABASE_URL, Env:HT_BACKUP_DATABASE_URL, Env:HT_BACKUP_PASSPHRASE
```

5. Deploy in Render: **Manual Deploy → Deploy latest commit**.
6. Smoke-test: `/health`, the map, a landmark profile, search, and nearby.

Deploy only commits whose CI passed. If a migration fails, **do not deploy**. Restore the pre-migration backup to a new database (§8, Target mode) or fix forward, and report it.

---

## 7. Production data: the guarded GPX import

> **Needs a separate execution authorization (Z4).** This section is the plan; do not run it until that authorization is given.

The production database gets **only** the GPX-derived landmarks. It gets no development accounts, favorites, reviews, trips, or test fixtures, and none are ever copied from `landmarks_dev`.

1. Verify the database identity and migration state: `migrate status` (§6), plus `SELECT current_database(), inet_server_addr();` in the Neon SQL editor.
2. Take a **baseline backup** (`-Label pre-import`).
3. Run the importer's preflight against Neon. It writes a preview file and changes nothing. Review the preview: 1,692 landmarks expected, with no retirements.
4. Apply with `--apply --preview=<file>` and only the `--approve-*` flags the preview requires.
5. Take a **post-import backup** (`-Label post-import`).
6. Verify:
   - 1,692 landmarks, all `PUBLIC` and active, all with a location;
   - the category classification matches the local data;
   - `near` and `bbox` queries return the same results as locally;
   - source attribution appears on landmark profiles.

The exact commands, including how the importer's process gets its required environment without the repository's `.env`, are written up and rehearsed against a local database as part of that authorization.

---

## 8. Backups and restore (Z7)

### Policy

- **When:** at least **monthly**, and before every migration, import, or deploy that changes data handling.
- **Where:** off the provider, on encrypted personal storage. The default folder is `Documents\HiddenTennesseeBackups`. Keep a second copy on another encrypted device or personal cloud drive.
- **Retention:** keep at least the **3 most recent** backups, plus every pre-change backup until the change is proven good. The script never deletes anything; prune by hand.
- **Never** commit a backup, attach one to an issue, or upload one to CI.
- Neon Free keeps only about 6 hours of history and makes no scheduled backups. **Do not rely on provider recovery.**

### Making a backup

```powershell
$env:HT_BACKUP_DATABASE_URL = "<Neon DIRECT url>"   # must include sslmode=require; "-pooler" is refused
$env:HT_BACKUP_PASSPHRASE  = "<16+ character passphrase>"
.\scripts\backup-database.ps1 -Label monthly
Remove-Item Env:HT_BACKUP_DATABASE_URL, Env:HT_BACKUP_PASSPHRASE
```

The script:

1. Runs `pg_dump --format=custom` with PostgreSQL 17 in Docker.
2. Encrypts the dump with AES-256 (OpenSSL with PBKDF2, 600,000 iterations).
3. Proves the backup is usable: it decrypts the whole file and lists it with `pg_restore`.
4. Writes `<file>.sha256`.

A failed run leaves no partial file. **Losing the passphrase makes the backups unrecoverable.**

### Restore rehearsal (a release gate)

The rehearsal restores into a throwaway local database and never touches Neon:

```powershell
$env:HT_BACKUP_PASSPHRASE = "<passphrase>"
.\scripts\restore-database.ps1 -BackupFile "$HOME\Documents\HiddenTennesseeBackups\<file>.dump.enc"
```

It verifies the checksum, starts a container on `localhost:55432`, restores, and prints the validation values. For production after the import, expect:

- `migrations_applied` equal to the number of folders in `backend/prisma/migrations` (5 at the time of writing);
- `landmarks_total`, `landmarks_public_active` and `landmarks_with_location` all 1692;
- `postgis_version` 3.5.

The script then prints how to run the application against the restored copy on port 3100 for a smoke test. Remove the container afterwards:

```powershell
.\scripts\restore-database.ps1 -Cleanup
```

### Restoring for real, or moving provider

`-Mode Target` restores into a **new, empty** database given by `HT_RESTORE_TARGET_URL` (TLS, direct URL). It refuses to run if that database already has tables. Afterwards, point `DATABASE_URL` in Render at the new database and redeploy.

### Limitations

- A backup is only as recent as its timestamp. Changes made after it are lost on restore.
- Backups capture the database only. Render's environment variables live in the dashboard and your password manager, so record any changes there too.
- The `postgis` extension is recreated on the target. The restore filters only the expected "already exists" and ownership messages; any other error fails the run.

---

## 9. Client IP and rate limits (Z10): before opening registration

The service ships with `AUTH_TRUSTED_PROXY_HOPS=0`. That setting can only **under-count**: every user may share the proxy's bucket. It cannot let a client choose its own identity. The correct value must come from evidence, never assumption.

The procedure is documented in `backend/src/auth/client-ip.ts`.

1. Deploy with a candidate hop count. On Render, the first test value is `1`.
2. From a machine whose public IP you know, make one sign-in attempt with an unknown email:
   - (a) with no extra headers;
   - (b) with a spoofed header, `-H "X-Forwarded-For: 203.0.113.9"`.
3. In the Neon SQL editor, read the newest rows of `rate_limits`. Both attempts must be keyed `<your public IP>|/sign-in/email`:
   - The proxy's address means the hop count is too low.
   - `203.0.113.9` means it is too high; set it back to `0` immediately.
4. Repeat from a second network, such as a phone hotspot. The buckets must be independent.
5. Record the result and the chosen value in the release checklist. Delete the test rows.

Reading the production `rate_limits` table is production database access; it is covered by the Increment 2 authorization.

---

## 9a. Opening or closing registration (`REGISTRATION_ENABLED`)

`render.yaml` sets `REGISTRATION_ENABLED=false`.

- **While it is closed:**
  - the server refuses every sign-up, including direct API requests, with `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`, and writes nothing;
  - the register page shows "Registration is closed right now…";
  - existing accounts sign in, sign out, reset passwords, and use favorites, reviews, and trips as normal;
  - public discovery and offline use are unaffected.

**It stays closed** until §9 (proxy hops), §11 (password-reset delivery), and the applicable release-checklist gates pass, **and** you explicitly authorize opening it.

**To change it:**

1. In Render, open **the service → Environment** and set `REGISTRATION_ENABLED` to `true` (open) or `false` (closed).
2. Choose **Save, rebuild, and deploy**, or **Save and deploy**. An environment change takes effect only after the service restarts.
3. Verify from the workstation:

   ```powershell
   curl.exe -s -X POST https://<service>.onrender.com/api/auth/sign-up/email -H "Content-Type: application/json" -H "Origin: https://<service>.onrender.com" -d '{\"name\":\"\",\"email\":\"probe@example.test\",\"password\":\"probe-password-123\"}'
   ```

   - **Closed:** expect `{"code":"EMAIL_PASSWORD_SIGN_UP_DISABLED",…}`.
   - **Open:** expect a `200`. This creates a real account, so delete the probe afterwards with the developer's database access.

**Your own accounts before launch.** While registration is closed, nobody can create an account through the site, including you. The test accounts for §11's password-reset check and for the deployed smoke tests therefore need a **short, explicitly authorized window**:

1. Set the value to `true` and redeploy.
2. Register the account(s).
3. Set it back to `false` and redeploy.
4. Run the "closed" check above.

Record the window in the release checklist. Until §9 passes, the shared rate-limit bucket still caps sign-ups during the window at 5 per 10 minutes.

**Values:** `true`/`1` opens it and `false`/`0` closes it. An empty value means closed in production. Anything else stops the server at startup, deliberately.

---

## 10. Response headers: HSTS, compression, caching (Z6, Z8)

Check these after the first deploy, from the workstation:

```powershell
curl.exe -sI https://<service>.onrender.com/                       # look for Strict-Transport-Security
curl.exe -sI -H "Accept-Encoding: br, gzip" https://<service>.onrender.com/assets/<hashed>.js
curl.exe -sI https://<service>.onrender.com/sw.js
curl.exe -sI https://<service>.onrender.com/api/v1/landmarks?limit=1
```

- **HSTS:** if Render already sends `Strict-Transport-Security`, add nothing. If it does not, a production-only header is added in a follow-up change: `max-age` without `preload`, and never sent over local HTTP. Never send duplicate or conflicting values.
- **Compression:** Render's proxy is expected to compress responses (Brotli or gzip). The application adds no compression dependency. Record what was observed.
- **Caching** (one policy in `backend/src/static-cache-policy.ts`, used by `backend/src/app.ts` and the e2e update server):
  - Only content-hashed files under `/assets/` get `Cache-Control: public, max-age=31536000, immutable`.
  - Every other build file gets `public, max-age=0`.
  - The API, auth, and the shared-trip page keep their `no-store` policies.
  - Covered locally by `backend/tests/asset-caching.integration.test.ts` and by the "production caching" test in `e2e/sw/update-lifecycle.spec.ts`. That test checks an update under these headers: only changed files are downloaded again, the update is applied, and the app keeps working offline afterwards.
  - **Still to do on the deployed site:** confirm the headers match. Then confirm a real update: deploy a change, see the "new version" notice, choose **Update now**, check that the new version loads, then go offline and reload.

---

## 11. Password-reset email via Brevo (Z5)

Password recovery is **required**. Turning it off needs a separate developer approval.

1. **Check eligibility before relying on Brevo.** Confirm all of these from Brevo's own pages or dashboard and record them:
   - the free plan needs no card;
   - transactional email over the API is included;
   - the daily or monthly free quota;
   - whether a single verified **personal** sender address is accepted without a domain;
   - whether Brevo adds branding.

   If anything blocks this use, stop and report it. Alternatives are investigated next; do not buy a domain.

2. Verify a sender: **Senders, domains & dedicated IPs → Senders → Add a sender**, using a personal address you control. Click the verification link.
3. Create an API key under **SMTP & API → API keys**. Name it `hidden-tennessee-render` and copy it into your password manager.
4. In Render, set these, then save and redeploy:
   - `MAIL_TRANSPORT=brevo`
   - `BREVO_API_KEY=<key>`
   - `MAIL_FROM=Hidden Tennessee <your-verified-address>`
5. Verify the **whole workflow** on the deployed site:
   - Create a test account with an inbox you control. Registration is closed, so this needs the authorized window in §9a.
   - Request a reset. The answer must be the same generic response as for an unknown email.
   - Receive the plain-text email (check spam).
   - Use the link once: the password changes and other sessions end.
   - Reusing the link must fail, and an expired link must fail.
   - The Render logs must show no address, token, or key.

   Delete the test account afterwards.

The transport (`backend/src/mail/brevo-transport.ts`) posts to `https://api.brevo.com/v3/smtp/email` with the key only in the `api-key` header. It sends plain text only, caps concurrent sends at 10, enforces a deadline, and logs codes only.

---

## 12. Map tiles (Z9)

- **Default:** `https://tile.openstreetmap.org/{z}/{x}/{y}.png` with the OpenStreetMap attribution. This is used under the [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/):
  - interactive viewing only;
  - no prefetching, bulk downloading, or offline tile storage (the service worker does not cache tiles);
  - the browser's normal `Referer` is kept;
  - visible attribution.

  OSM may block heavy or non-compliant use without notice.

- **Fallback (manual, never automatic):** if OSM refuses the site, check Stadia Maps' free-tier terms for this use and register the onrender.com domain there. Then set these **build-time** variables in Render and redeploy:
  - `VITE_TILE_URL`, for example `https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.png`;
  - `VITE_TILE_ATTRIBUTION`, which must credit Stadia, OpenMapTiles, and OpenStreetMap.

  `frontend/src/map/tile-config.ts` rejects non-HTTPS URLs, unknown placeholders, and attribution without OpenStreetMap credit, and falls back to OSM if either value is rejected.

---

## 13. The domain and the PWA

Service workers, the installed app, cached pages, and the offline library (IndexedDB) all belong to the **exact origin**, for example `https://hidden-tennessee.onrender.com`.

If the domain ever changes, to a custom domain or another Render name:

- Installed copies of the app (including iPhone home-screen installs) keep pointing at the old origin and must be reinstalled.
- Each user's saved offline landmarks and offline trips stay behind in the old origin's storage. They are **not** migrated, and sign-in sessions do not carry over.
- `BETTER_AUTH_URL` must be updated, and the old origin should redirect to the new one.

Announce any such change in advance so users can reconnect and re-save what they need.

---

## 14. Free-tier limits and monitoring

| Limit             | Render Free web service                                                   | Neon Free                                                      |
| ----------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Idle behaviour    | Spins down after 15 min; the first request takes about a minute           | Compute scales to zero after 5 min; wakes in under a second    |
| Monthly allowance | 750 instance-hours, 5 GB bandwidth, 500 build minutes                     | 100 CU-hours; 1 GB storage per project (as checked 2026-11-28) |
| At the limit      | The service is suspended until the month resets (no card means no charge) | Compute is suspended; data is kept                             |
| Other             | No SMTP ports; no pre-deploy command; one instance; 512 MB RAM            | About 6 h of restore history; no scheduled backups             |

Local measurements:

- Production-shaped database: about 19 MB.
- Encrypted backup: about 120 KB to 330 KB.
- Peak server memory: about 157 MB.

Check both dashboards' usage pages monthly, when you take the monthly backup.

---

## 15. Moving off a provider

Everything is portable: standard Node.js, standard PostgreSQL 17 with PostGIS, and no provider SDK.

1. Take a backup (§8).
2. Create the new database and restore with `-Mode Target`.
3. Create the new web service with the same build and start commands and environment variables.
4. Apply §6 and §9–§11 again.
5. Change the domain only if unavoidable (§13).

---

## 16. Release gates still open after deployment

These remain on `docs/RELEASE_CHECKLIST.md` and are not satisfied by deploying:

- Hosted verification: HSTS, compression and caching (§10); proxy hops (§9); Brevo delivery (§11).
- The production import, then post-import backups and a restore rehearsal with real data (§7, §8).
- iPhone installation, compatibility, offline, and performance verification on the deployed origin.
- Screen-reader (NVDA, VoiceOver) and cross-browser (Firefox, Safari) checks.
- The dependency-audit dispositions recorded in the checklist.
- Trip sharing: the access-log review and a separate approval before `TRIP_SHARING_ENABLED=true`.
