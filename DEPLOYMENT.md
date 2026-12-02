# Deploying Hidden Tennessee

This guide covers the approved **$0 deployment** (M07-T05, developer decisions Z1–Z10, 2026-11-28; ADR-004 and ADR-008 as amended; Specification 7 §10.4.1 as amended):

- **Application:** one [Render](https://render.com) **Free** web service (`render.yaml`). It serves the API, the auth endpoints, and the built React app from one HTTPS origin.
- **Database:** one [Neon](https://neon.tech) **Free** project with PostgreSQL 17 and PostGIS.
- **Password-reset email:** the **Gmail API** over HTTPS, sending as a dedicated personal Gmail account through a Google "Personal mode" OAuth client (§11). Brevo was considered and rejected: its onboarding requires a physical address that appears in outgoing emails.
- **Map tiles:** OpenStreetMap's standard tiles. Stadia Maps is a documented fallback that is never switched to automatically (§12).
- **Backups:** encrypted backups stored off the provider, made by the scripts in `scripts/` (§8).

> **Read §1 before creating anything.** Several steps need a separate developer authorization: provisioning, the production import, and opening registration. This document gives the procedure but does not grant those authorizations.

---

## 1. Guardrails

| Rule                                       | Why                                                                                                                                                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No payment method on any account**       | Z1 requires $0 recurring cost. Without a card, exceeding a free limit **suspends** the service or database rather than charging you.                                                                                  |
| **Personal accounts, not university ones** | Developer decision; keeps ownership after the course.                                                                                                                                                                 |
| **MFA on every account**                   | These accounts can read the production database and the users' personal data.                                                                                                                                         |
| **Secrets never in the repository**        | Database URLs, `BETTER_AUTH_SECRET`, the Gmail OAuth client secret and refresh token, the downloaded OAuth client file, and the backup passphrase are kept only in the provider dashboards and your password manager. |
| **Deploys are manual**                     | `autoDeployTrigger: "off"`. Every deploy follows §6.                                                                                                                                                                  |
| **Trip sharing is on by approval**         | `TRIP_SHARING_ENABLED=true` since 2026-11-29, after the access-log review found no share token in the inspected Render logs (ADR-014 decision 10). Set `false` to turn it off.                                        |
| **Registration is open by approval**       | `REGISTRATION_ENABLED=true` since 2026-11-29, after the client-IP retest (§9) and password-reset checks (§11) passed. Set `false` to close it, enforced on the server (§9a).                                          |
| **Backups never in git**                   | `.gitignore` excludes `*.dump*` and `HiddenTennesseeBackups/`. Backups contain emails, password hashes, and sessions.                                                                                                 |

**Compute suspension and data loss are different things.** Render Free spins the web service down after 15 idle minutes, and Neon scales compute to zero after 5. Both wake on the next request. Hitting a monthly free limit suspends compute until the next month. None of these deletes data. Neon keeps the data of a suspended project. Specification 7 §10.4.1 allows these temporary suspensions, but requires that data is never expired or deleted. The off-provider backups (§8) are the safeguard if that ever stops being true.

---

## 2. What you need on the workstation

- Git and Node.js 22 (the same major as `NODE_VERSION` in `render.yaml`).
- Docker Desktop. The backup and restore scripts run `pg_dump` and `pg_restore` inside the `postgis/postgis:17-3.5` image, so no local PostgreSQL install is needed.
- Windows PowerShell 5.1 or later.
- A password manager. It holds the database URLs, the backup passphrase, the Gmail account's password, and the Gmail OAuth client secret and refresh token.

---

## 3. Create the accounts (developer only)

Create these in this order. Use a **personal** email, turn on **MFA**, and **add no card**. Decline optional marketing, analytics, and cookie consents.

1. **Neon** (https://console.neon.tech). The Free plan needs no card.
2. **Render** (https://dashboard.render.com). Sign up with email, or with the personal GitHub account that owns this repository. Connecting GitHub grants Render read access to the repository you choose; give it **only this repository**.
3. **A dedicated Gmail account** for the application's mail. Turn on 2-Step Verification. Then, in Google Cloud, complete the **Personal mode** onboarding: a `personal-mode-app` project, a **Desktop app** OAuth client, and the **Gmail API** enabled. No billing account. See §11.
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

   | Variable                                                        | Value                                                                                                                                                                                                                  |
   | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`                                                  | The Neon **direct** string (`sslmode=require`).                                                                                                                                                                        |
   | `BETTER_AUTH_URL`                                               | The service's public origin, `https://<service-name>.onrender.com`. If Render picks a different subdomain (for example because the name is taken), set this to the URL it shows. Update it and redeploy if it changes. |
   | `MAIL_TRANSPORT`                                                | `disabled` for the first deploy. Reset requests then answer `503` safely. Change it to `gmail` in §11.                                                                                                                 |
   | `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | Leave empty until §11.                                                                                                                                                                                                 |
   | `MAIL_FROM`                                                     | Leave empty until §11.                                                                                                                                                                                                 |

   `BETTER_AUTH_SECRET` is generated by Render. Do not copy it anywhere. Rotating it signs every user out.

3. Confirm the plan shows **Free** and that no payment step appears. **Before the first deploy, apply the migrations (§6).** The application expects the schema to exist.
4. Deploy manually: **Manual Deploy → Deploy latest commit**. The build runs `npm ci --include=dev`, `prisma generate`, and both builds. The service starts `node backend/dist/server.js` on Render's `PORT`.
5. With no `healthCheckPath`, Render checks only that the port accepts TCP connections, so the check never wakes Neon. `GET /health` still answers `{"status":"ok"}` without touching the database.

---

## 6. Every schema change or deploy: backup → migrate → deploy

Render Free cannot run a `preDeployCommand`, so migrations run from the workstation. Follow this order every time:

> **One-time exception: initial provisioning only** (developer decision, 2026-11-28). The very first migration of the **verified empty** production database is not preceded by a backup. The backup script deliberately refuses a database with no table data, and an empty database holds nothing to protect. All of these conditions apply:
>
> 1. The developer has recorded the read-only **empty-baseline evidence** from the Neon SQL Editor:
>    - database `neondb`;
>    - the expected owner role;
>    - PostgreSQL 17.x;
>    - 0 user tables;
>    - no unexpected extensions;
>    - PostGIS not installed, with 3.5.7 available.
> 2. The intended **project, branch, and database** are confirmed before migrating, and the host shown by `migrate status` matches the Neon console.
> 3. The **first encrypted backup is taken and verified immediately after** the migrations succeed.
> 4. A **local restore rehearsal** of that backup is completed **before the first Render deployment**.
> 5. **The exception does not repeat.** Every later migration needs a pre-migration backup, as below. The backup script is unchanged.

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

### Exact procedure (developer-run; all secrets stay in your session)

Run from the repository root in **one** PowerShell window, with Docker Desktop running. The importer is started with `tsx` directly, **not** `npm run import:gpx`, so `backend\.env` (the development database) is never loaded. The application's configuration module needs `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` to be present; the importer uses neither, so placeholders are used.

```powershell
# A. Session secrets (from your password manager)
$env:HT_BACKUP_DATABASE_URL = "<Neon DIRECT url, sslmode=require>"
$env:HT_BACKUP_PASSPHRASE   = "<backup passphrase>"
$env:DATABASE_URL           = $env:HT_BACKUP_DATABASE_URL
$env:BETTER_AUTH_SECRET     = "import-process-placeholder-not-used-0000"
$env:BETTER_AUTH_URL        = "http://localhost"

# B. Identity and migration state: expect your Neon host, database neondb, 5 migrations, none pending.
cd backend; node ..\node_modules\prisma\build\index.js migrate status; cd ..

# C. Pre-import backup: expect versions 17.12/17.12 and a .meta.json file.
.\scripts\backup-database.ps1 -Label pre-import

# D. Preflight (read-only): writes backend\import-previews\<file>.json and prints the summary.
cd backend; node ..\node_modules\tsx\dist\cli.mjs src\import\cli.ts
```

- **Check the preflight:** 1,692 insertions, **0 retirements**, 0 updates. Note the `--approve-*` flags it says are required (on an empty table, expect `insertions`). **If anything else appears, stop and report it.**

```powershell
# E. Apply, with ONLY the approval flags the preflight printed.
node ..\node_modules\tsx\dist\cli.mjs src\import\cli.ts --apply --preview=<path printed by D> --approve-insertions
cd ..

# F. Post-import backup.
.\scripts\backup-database.ps1 -Label post-import

# G. Restore rehearsal of the post-import backup into a throwaway local container.
.\scripts\restore-database.ps1 -BackupFile "$HOME\Documents\HiddenTennesseeBackups\<post-import file>.dump.enc"
#    Expect: migrations_applied 5; landmarks_total, landmarks_public_active, landmarks_with_location all 1692.
.\scripts\restore-database.ps1 -Cleanup

# H. Clear secrets.
Remove-Item Env:DATABASE_URL, Env:HT_BACKUP_DATABASE_URL, Env:HT_BACKUP_PASSPHRASE, Env:BETTER_AUTH_SECRET, Env:BETTER_AUTH_URL
```

**Verify in the Neon SQL Editor (read-only):**

```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE is_active) AS active,
       count(*) FILTER (WHERE sensitivity_status = 'PUBLIC') AS public,
       count(*) FILTER (WHERE location IS NOT NULL) AS located
FROM landmarks;                                             -- expect 1692 in all four
SELECT category, count(*) FROM landmarks GROUP BY 1 ORDER BY 1;     -- compare with the preview
SELECT source_file, count(*) FROM landmarks GROUP BY 1 ORDER BY 1;  -- 8 source files
```

**Smoke test on the deployed site** (no redeploy is needed for a data-only change): the map shows markers; search and the category filters return results; a landmark profile shows its source attribution; "Nearby" returns results.

**If something fails:**

- **Preflight is unexpected, or apply errors:** stop and report the message. Do not add approval flags beyond those printed.
- **Verification is wrong after apply:** stop and report. The pre-import backup (C) is the recovery point (§8, Target mode).
- **Steps F–G fail:** the import itself still stands. Report it; a verified post-import backup is required before any further change.

---

## 8. Backups and restore (Z7)

### Policy

- **When:** at least **monthly**, and before every migration, import, or deploy that changes data handling. The single exception is the first migration of the verified empty production database (§6). Its first backup is taken immediately after that migration.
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

1. Uses a **pinned, patched image** by default: `postgis/postgis:17-3.7@sha256:29619efa…8f7418`, which is PostgreSQL **17.12**, PostGIS 3.7.0, verified 2026-11-28.
2. **Version guard:** it refuses (`VERSION_GUARD`) if `pg_dump` is older than the source server. It prints both versions.
   - An older `pg_dump` writes PostgreSQL 17.12's internal `pg_attver` column options as ordinary statements, which older targets reject.
   - The 17.12 `pg_dump` writes none (observed).
3. Runs `pg_dump --format=custom`.
4. Encrypts the dump with AES-256 (OpenSSL with PBKDF2, 600,000 iterations).
5. Proves the backup is usable: it decrypts the whole file and lists it with `pg_restore`.
6. Writes `<file>.sha256` and **`<file>.meta.json`**. The metadata holds the source server version, the `pg_dump` version, the image, the time, the table-data count, the size, and the checksum. **No host, user, or credentials.**

A failed run leaves no partial or decrypted file. **Losing the passphrase makes the backups unrecoverable.** When Neon moves to a newer PostgreSQL minor version, update the pinned image deliberately; the guard will refuse until you do.

### Monthly routine: backup plus a password-reset delivery check

Do both together, once a month:

1. Take the `monthly` backup above.
2. On the deployed site, request a password reset for **your own test account** (an inbox you control).
3. Confirm the email arrives (check spam), then simply ignore it. The link expires in 30 minutes and is single-use; you do not need to change the password.
4. If it does not arrive, or the request answers "Password reset is temporarily unavailable" (503), follow §11 "Recovery". The Render logs show `MAIL_TRANSPORT_UNAVAILABLE` with an OAuth code such as `invalid_grant`.

The check also keeps the Gmail refresh token in use. Google invalidates one that goes **six months** unused.

### Restore rehearsal (a release gate)

The rehearsal restores into a throwaway local database and never touches Neon:

```powershell
$env:HT_BACKUP_PASSPHRASE = "<passphrase>"
.\scripts\restore-database.ps1 -BackupFile "$HOME\Documents\HiddenTennesseeBackups\<file>.dump.enc"
```

> **The restore target must run a PostgreSQL minor version at least as new as the backup's source.**
>
> - **Why:** Neon runs PostgreSQL 17.12, whose CVE-2026-6460 fix stores an internal `pg_attver` column option. A 17.5 target rejects it, which also rolls back every table definition (the first rehearsal on 2026-11-28 failed this way).
> - **Default image:** pinned to PostgreSQL 17.12 (`postgis/postgis:17-3.7` by digest), so no `-Image` is needed.
> - **Version guard:** before anything is restored, the script reads the source version from the **decrypted backup's own header** ("Dumped from database version"). If the target is older, it refuses with `TARGET_TOO_OLD`, instead of failing table by table.
>   - This works for **every** backup, including those made before metadata files existed, such as `hidden-tennessee-20261128-180412-post-migration.dump.enc`.
>   - The guard is verified with synthetic data in both modes.
> - **Metadata:** a `<file>.meta.json`, when present, is shown for information only.
>
> **Initial rehearsal: PASSED 2026-11-28** (backup `hidden-tennessee-20261128-180412-post-migration.dump.enc`, with the then-required `-Image postgis/postgis:17-3.7`): the full schema, 0 application rows, five smoke tests passed, and cleanup verified.

It verifies the checksum, starts a container on `localhost:55432`, restores, and prints the validation values. For production after the import, expect:

- `migrations_applied` equal to the number of folders in `backend/prisma/migrations` (5 at the time of writing);
- `landmarks_total`, `landmarks_public_active` and `landmarks_with_location` all 1692;
- `postgis_version` 3.7 (the pinned restore image; Neon itself runs 3.5.7).

The script then prints how to run the application against the restored copy on port 3100 for a smoke test. Remove the container afterwards:

```powershell
.\scripts\restore-database.ps1 -Cleanup
```

### Restoring for real, or moving provider

`-Mode Target` restores into a **new, empty** database given by `HT_RESTORE_TARGET_URL` (TLS, direct URL). It refuses to run if that database already has tables, **or if it runs an older PostgreSQL than the backup's source** (`TARGET_TOO_OLD`). Afterwards, point `DATABASE_URL` in Render at the new database and redeploy.

### Limitations

- A backup is only as recent as its timestamp. Changes made after it are lost on restore.
- Backups capture the database only. Render's environment variables live in the dashboard and your password manager, so record any changes there too.
- The `postgis` extension is recreated on the target. The restore filters only the expected "already exists" and ownership messages; any other error fails the run.

---

## 9. Client IP and rate limits (Z10): before opening registration

**Current design (M07-T05 Phase 2):** `AUTH_TRUSTED_PROXY_HOPS=0` plus `AUTH_CLIENT_IP_HEADER=cf-connecting-ip`, both set in `render.yaml`.

**Why not a hop count.** The measurement on 2026-11-28 found:

- with hops `0`, every client shared one bucket keyed by a proxy's IPv6 address. Better Auth reduces IPv6 to its /64 network, which turned that address into all zeros;
- hop `1` gave Render's internal load balancer, whose address **varies**;
- hop `2` gave a **different public address per request**, consistent with Cloudflare's egress.

The chain is undocumented and its intermediate addresses change, so no hop count is reliable. Full record: the implementation plan, M07-T05 Phase 1.

**How the header mode works** (`backend/src/auth/client-ip.ts`):

- The client address comes from `CF-Connecting-IP` **only** if the header occurs **exactly once** and holds **one valid IP literal**: no list, port, zone, whitespace, or overlong value.
- Otherwise, when the header is missing, malformed, multi-valued, or duplicated, the address is the **socket peer**. On Render that is a proxy, so all such requests share **one bucket**: it fails safe. `X-Forwarded-For` and every other forwarding header are **never** consulted, and a code-only warning, `AUTH_CLIENT_IP_HEADER_UNAVAILABLE`, is logged once.
- Any inbound copy of the private header `x-app-client-ip` is always discarded.
- Better Auth then groups IPv6 clients by /64.
- Unsupported values for `AUTH_CLIENT_IP_HEADER`, or combining it with hops other than `0`, stop the server at startup.

**Trust boundary and assumptions:**

- **Public requests** reach the service through Cloudflare. According to Render's documentation ("Host PocketBase on Render"), Cloudflare sets `CF-Connecting-IP` and **rejects** requests that try to supply it (HTTP 403, Cloudflare error 1000). **This is verified only on the deployed service; local tests cannot prove it.**
- **Render's private network** bypasses Cloudflare, so a caller there could set any value. This workspace has **no other services**. Adding one, especially one that calls this service privately, requires revisiting this setting.
- **Direct access:** the service is assumed reachable publicly only through `onrender.com`, which is fronted by Cloudflare. If that ever changes, revisit.
- **Changing it:** in Render → Environment, set `AUTH_CLIENT_IP_HEADER` to `""` and save. The change applies **only after the restart or redeploy** that Render performs. This reverts to the shared bucket. With Blueprint **Auto Sync on**, the next push re-applies `render.yaml`, so make the reversion permanent there too.

**Hosted verification** (after the Phase 3 deploy; read the rows **within 10 minutes**, because Better Auth prunes rows idle longer than its longest window, 600 s):

1. **A plain `GET /api/auth/get-session`** is keyed to **your own public address**. Classify the address privately in the Neon SQL Editor and never report it.
2. **The same request with `-H "CF-Connecting-IP: 203.0.113.9"`** is answered **403 by Cloudflare** (error 1000) and never reaches the app, so no `203.0.113.9` row appears.
3. **The same request with `-H "X-Forwarded-For: 203.0.113.9"`** lands on your own key: its counter rises, and no new row appears.
4. **From a second network** (a phone hotspot), the request gets a **separate** key.
5. **The runtime log** shows no `AUTH_CLIENT_IP_HEADER_UNAVAILABLE` for these requests.

**Hosted result (2026-11-28, commit `26a2671`): NOT PASSED.**

- `/health` returned 200. The plain request returned 200, the spoofed `CF-Connecting-IP` request **403** (Cloudflare), and the spoofed `X-Forwarded-For` request 200.
- The database inspection **did not establish** the expected per-client bucket with count 2. The spoofed address was absent.
- Step 4 (a second network) was skipped.
- `AUTH_CLIENT_IP_HEADER` was **reverted to empty** in Render and redeployed. `render.yaml` now keeps it empty.
- Per-client rate limiting is **unresolved and recorded as future work**. All clients share one fail-safe bucket, and registration stays closed.

**Final retest (2026-11-29, commit `2dba646`): PASSED** (developer-run). Failed sign-ins (`/sign-in/email`) from the normal network and a phone hotspot produced two separate rows, each keyed to that network's own address; the spoofed `CF-Connecting-IP` was rejected by Cloudflare (403); the spoofed `X-Forwarded-For` landed on the caller's own row; no `203.0.113.9`, `no-trusted-ip`, or proxy address appeared; and neither fallback warning was logged. `AUTH_CLIENT_IP_HEADER=cf-connecting-ip` is retained by developer approval and set in `render.yaml`.

If a later check ever reaches the app with a spoofed header, or is inconclusive: set `AUTH_CLIENT_IP_HEADER` to `""` (shared bucket), redeploy, and consider closing registration (§9a).

Reading the production `rate_limits` table is production database access, covered by the Increment 2 authorization. Test rows are not deleted.

---

## 9a. Opening or closing registration (`REGISTRATION_ENABLED`)

`render.yaml` sets `REGISTRATION_ENABLED=true` (opened by developer approval 2026-11-29). The closed behaviour below applies whenever it is set back to `false`.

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

- **HSTS:** Render does **not** send `Strict-Transport-Security` (verified 2026-11-28), so the application sends `Strict-Transport-Security: max-age=31536000`.
  - It is sent **only** when `NODE_ENV=production` **and** `BETTER_AUTH_URL` is `https://`, so local and rehearsal HTTP servers never send it.
  - It is set once, on every response; tests check for exactly one header.
  - Deliberately no `includeSubDomains` and no `preload`.
  - **Hosted result (2026-11-28, commit `26a2671`): ABSENT** on both HEAD and GET, although the local tests pass. The cause has not been investigated. **Unresolved; recorded as future work** under the scope freeze. It does not block the landmark import or the application's functionality.
  - **Hosted result (2026-11-30, commit `a403de1`): still ABSENT** on the developer-supplied production HEAD response. **Accepted by the developer as a documented release limitation**; no further investigation is authorized.
- **Compression:** Render's proxy compresses responses; the application adds no compression dependency. **Hosted result (2026-11-28, developer-verified, Step 8 A2): Brotli observed**; the bundle is 855,558 bytes uncompressed and 260,821 bytes transferred. Not repeated on later deployments.
- **Caching** (one policy in `backend/src/static-cache-policy.ts`, used by `backend/src/app.ts` and the e2e update server):
  - Only content-hashed files under `/assets/` get `Cache-Control: public, max-age=31536000, immutable`.
  - Every other build file gets `public, max-age=0`.
  - The API, auth, and the shared-trip page keep their `no-store` policies.
  - Covered locally by `backend/tests/asset-caching.integration.test.ts` and by the "production caching" test in `e2e/sw/update-lifecycle.spec.ts`. That test checks an update under these headers: only changed files are downloaded again, the update is applied, and the app keeps working offline afterwards.
  - **Hosted result (2026-11-28, developer-verified, Step 8 A2): headers match.** The hashed bundle is `public, max-age=31536000, immutable`; `/`, `/trips`, `/sw.js`, and the manifest are `public, max-age=0`; public landmarks have no `Cache-Control` (by design); favorites 401 is `private, no-store`. Not repeated on later deployments.
  - ~~**Still to do on the deployed site:** confirm a real update.~~ **Done 2026-11-30 (commit `a403de1`, developer-verified):** after the deploy, the open app offered the new version, **Update now** loaded it, and offline access afterwards worked (2 of 2 checks).
- **Header evidence on the latest deployment (2026-11-30, `a403de1`):** a developer-supplied production HEAD response for one page returned HTTP 200 over HTTPS with `Cache-Control: public, max-age=0`, `Content-Security-Policy: frame-ancestors 'none'`, `Referrer-Policy: strict-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Vary: Accept-Encoding`, and **no** `Strict-Transport-Security`. A HEAD request does not show compression, so compression was **not** reverified; the hashed-asset caching was not re-checked either. Both rest on the 2026-11-28 results above.

---

## 11. Password-reset email via the Gmail API (Z5, as amended)

Password recovery is **required**. Turning it off needs a separate developer approval.

**Status (2026-11-28):**

- **Done:** Google "Personal mode" onboarding: the dedicated Gmail account, the `personal-mode-app` project, a **Desktop** OAuth client, and the Gmail API enabled, with no billing.
- **Not yet done or verified:** the OAuth authorization (below), the Render configuration, and actual delivery of a reset email.

**How it works.** `backend/src/mail/gmail-transport.ts`:

- exchanges a long-lived **refresh token** for one-hour access tokens at `https://oauth2.googleapis.com/token`;
- sends each message with `POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send`, as the dedicated account;
- accepts only the `gmail.send` scope and refuses a token that grants anything more;
- sends plain text only, caps concurrent sends at 10, and enforces a deadline;
- logs only codes (an HTTP status or an OAuth code such as `invalid_grant`), never the secret, the tokens, the recipient, or the reset link;
- needs no physical address, domain, or payment.

Personal mode means only the dedicated account can authorize the client, Google requires no app verification, and the 7-day "Testing" token expiry does not apply.

### Step 1: authorize, once, privately on your computer

1. **The client file.** In Google Cloud → **Google Auth Platform → Clients**, download the Desktop client's JSON. Save it **outside the repository**, for example `Documents\HiddenTennesseeSecrets\`.
   - The script refuses a client file inside the project folder.
   - `.gitignore` also ignores `client_secret*.json`.
   - If you never downloaded the JSON and the secret is no longer shown, add a new client secret in the console (or type the existing ID and secret at the script's prompts; the secret prompt hides input).
2. **Run the script** from the repository folder, in a normal PowerShell window (not through any AI tool):

   ```powershell
   node scripts/gmail-authorize.mjs
   ```

3. **When asked, type the path** to the client JSON file.
4. **In the browser that opens:** sign in as the **dedicated Gmail account**, and allow **"Send email on your behalf"**, which is the only permission requested. If no browser opens, paste the printed address into one on the same computer. It redirects to `http://127.0.0.1:<port>/` on this machine only.
5. **The script then:**
   - checks the request's `state` and PKCE;
   - confirms Google granted exactly `gmail.send`;
   - renews the token once to prove it works (**no email is sent**);
   - copies the **refresh token to your clipboard**, showing only a masked form;
   - prints the client ID.

   It never prints the client secret or the full token.

6. **Immediately:**
   - paste the token into your password manager and into Render as `GMAIL_REFRESH_TOKEN`;
   - clear the clipboard (copy something else; on Windows, also clear **Win+V** history if it is on);
   - if your client JSON sits in a synced folder, consider deleting it after you have stored the secret in your password manager.

### Step 2: Render environment variables

Set these in **Render → hidden-tennessee → Environment**, then **Save and deploy**:

| Variable              | Value                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `MAIL_TRANSPORT`      | `gmail`                                                                                  |
| `GMAIL_CLIENT_ID`     | The Desktop client ID (ends in `.apps.googleusercontent.com`)                            |
| `GMAIL_CLIENT_SECRET` | The Desktop client secret (secret)                                                       |
| `GMAIL_REFRESH_TOKEN` | From Step 1 (secret)                                                                     |
| `MAIL_FROM`           | `Hidden Tennessee <your-dedicated-address@gmail.com>`; it must be the authorized account |

`REGISTRATION_ENABLED` and `TRIP_SHARING_ENABLED` stay `false`. If any `GMAIL_*` value is missing while `MAIL_TRANSPORT=gmail`, the service refuses to start, which is deliberate.

### Step 3: verify the whole workflow on the deployed site (Increment 2)

1. **Use an account you control.** Registration is closed, so creating it needs the authorized window in §9a.
2. **Request a reset.** The answer must be the same generic response as for an unknown email.
3. **Receive the plain-text email.** Check spam. Confirm the sender is the dedicated address and that no postal address appears.
4. **Use the link once.** The password changes and other sessions end.
5. **Try to break it.** Reusing the link must fail, and an expired link must fail.
6. **Check the logs.** The Render logs must show no address, token, link, or secret.

Keep this one account for the monthly check (§8).

### Limits

- Consumer Gmail sends to at most **500 recipients a day**. Over that, Gmail pauses sending for up to 24 hours.
- The Gmail API allows about 60 `send` calls a minute per user.
- Both are far above this application's needs. Gmail forbids spam and unsolicited commercial mail; password resets are neither.

### When the token stops working, and recovery

Google invalidates the refresh token when:

- the dedicated account's **password is changed**;
- access is removed at https://myaccount.google.com/permissions;
- the token goes **six months unused** (the monthly check in §8 prevents this);
- more than 100 tokens are issued for the same client.

**Symptoms:**

- reset requests answer `503 RESET_UNAVAILABLE` ("temporarily unavailable");
- the Render logs show `MAIL_TRANSPORT_UNAVAILABLE` with `invalid_grant`.

No reset link is lost or leaked. Requests are refused before anything is created.

**Recovery:**

1. Run `node scripts/gmail-authorize.mjs` again (Step 1).
2. Replace `GMAIL_REFRESH_TOKEN` in Render and your password manager.
3. Save and deploy, then run the monthly check.

If the script reports no refresh token, remove the app at https://myaccount.google.com/permissions and run it again.

**Rotating the client secret:** add a new secret in the console, update `GMAIL_CLIENT_SECRET`, and redeploy. Re-running the script with the new client file also issues a fresh refresh token.

**Planned password changes:** change the dedicated account's password only when you are ready to re-run Step 1 straight away.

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

  `frontend/src/map/tile-config.ts` rejects non-HTTPS URLs, unknown placeholders, and attribution without OpenStreetMap credit, and falls back to OSM if either value is rejected. The fallback affects only the Street layer.

- **Satellite / Aerial and Topographic** (ADR-004 amendment 2026-11-29): USGS The National Map `USGSImageryOnly` and `USGSTopo` (`https://basemap.nationalmap.gov/arcgis/rest/services/<service>/MapServer/tile/{z}/{y}/{x}`).
  - **Where (refinements 2026-11-29):** the discovery, landmark profile, private trip, and shared trip maps default to Topographic and offer Street, Satellite / Aerial, and Topographic. The Nearby maps and favorite previews use Street only.
  - **Terms:** public domain, with no key, account, or payment. There is no published rate limit and no availability guarantee.
  - **Zoom:** tiles exist to zoom 16 and are upscaled beyond it.
  - **Configuration:** none.
  - **If USGS is unavailable:** those layers show the existing "Map tiles are having trouble loading" notice, and Street keeps working.
- **Saved-copy overview images:** an explicit save or refresh composes one static `USGSTopo` image of up to 12 tiles in the browser and stores it in IndexedDB with the copy (Specification 6 §7.5). No tile is cached. If USGS fails, the copy is saved without an image.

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

- **Final hosted verification (2026-11-30, `a403de1`): closed.** All 33 developer-run functional and configuration checks passed, including the deployed application-update check (§10) and the installed iPhone PWA with authenticated offline access.
- **HSTS:** absent on the hosted origin (2026-11-28 and 2026-11-30); **accepted as a documented release limitation** (developer, 2026-11-30).
- Verified earlier, not repeated on the latest deployment: compression and hashed-asset caching (§10, 2026-11-28). The client-IP retest (§9) and the Gmail reset checks (§11) passed 2026-11-29.
- ~~The production import, then post-import backups and a restore rehearsal with real data (§7, §8).~~ Done 2026-11-28: 1,692 landmarks imported, post-import backup written, and its restore rehearsal passed (`docs/IMPLEMENTATION_PLAN.md`).
- iPhone: installation, authenticated offline access, offline sign-out, and reconnection **passed 2026-11-30** (8 of 8, developer-run). Physical-device performance was not measured.
- Screen-reader (NVDA, VoiceOver) and cross-browser (Firefox, desktop Safari) checks: not performed.
- The dependency-audit dispositions recorded in the checklist.
- Trip sharing: the access-log review passed (no share token in the inspected Render logs) and sharing was approved 2026-11-29.
