<#
.SYNOPSIS
  Restores an encrypted Hidden Tennessee backup to a SEPARATE database and
  validates it (M07-T05, developer decision Z7; Specification 7 §10.4.1 as
  amended 2026-11-28).

.DESCRIPTION
  Two modes — neither ever touches the live production database:

  -Mode Rehearsal (default)
    Starts a throwaway local PostGIS 17 container named ht-restore-rehearsal
    on localhost:55432, decrypts the backup, restores it, and runs validation
    queries (migration state, row counts, landmark classification,
    PostGIS_Version()). It then prints how to run the application against the
    restored copy for a smoke test. Remove it afterwards with -Cleanup.

  -Mode Target
    Disaster recovery or a provider move: restores into a NEW, EMPTY database
    given by HT_RESTORE_TARGET_URL (for example a new Neon project; use its
    direct URL with sslmode=require). Refuses to run if that database already
    contains any tables, so it cannot overwrite live data. Afterwards, point
    the application's DATABASE_URL at the new database (see DEPLOYMENT.md).

  Version guard (M07-T05 Phase 2): before anything is restored, the source
  version is read from the DECRYPTED ARCHIVE's own header ("Dumped from
  database version") and compared with the target server; an older target is
  refused (TARGET_TOO_OLD) instead of failing table by table. This works for
  every backup, including those made before metadata files existed. A
  <file>.meta.json next to the backup, when present, is shown for information
  only. The default image is pinned to PostgreSQL 17.12 / PostGIS 3.7.0.

  Secrets are read only from environment variables and never printed:
    HT_BACKUP_PASSPHRASE    the passphrase the backup was encrypted with
    HT_RESTORE_TARGET_URL   (Target mode only) the empty target database

  Compatible with Windows PowerShell 5.1, including Constrained Language Mode.

.EXAMPLE
  $env:HT_BACKUP_PASSPHRASE = "<from your password manager>"
  .\scripts\restore-database.ps1 -BackupFile "$HOME\Documents\HiddenTennesseeBackups\hidden-tennessee-20261201-090000-monthly.dump.enc"
  .\scripts\restore-database.ps1 -Cleanup
#>
[CmdletBinding(DefaultParameterSetName = "Restore")]
param(
  [Parameter(Mandatory = $true, ParameterSetName = "Restore")]
  [string]$BackupFile,

  [Parameter(ParameterSetName = "Restore")]
  [ValidateSet("Rehearsal", "Target")]
  [string]$Mode = "Rehearsal",

  [Parameter(ParameterSetName = "Restore")]
  [switch]$AllowNonTls,

  [Parameter(Mandatory = $true, ParameterSetName = "Cleanup")]
  [switch]$Cleanup,

  # Pinned, patched target (M07-T05 Phase 2): PostgreSQL 17.12 / PostGIS 3.7.0.
  [string]$Image = "postgis/postgis:17-3.7@sha256:29619efaa36ece13e4e5abf69fe03f49b4f27f64ef01fc4c3f20b4f2228f7418"
)

$ErrorActionPreference = "Stop"
$container = "ht-restore-rehearsal"
$rehearsalPort = 55432
$rehearsalDb = "hidden_tennessee_restore"

function Stop-WithError([string]$Message) {
  Write-Host "ERROR: $Message" -ForegroundColor Red
  exit 1
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-WithError "Docker Desktop is required."
}

if ($Cleanup) {
  docker rm -f $container 2>$null | Out-Null
  Write-Host "Removed the rehearsal container $container (its data is gone)." -ForegroundColor Green
  exit 0
}

if (-not (Test-Path $BackupFile)) { Stop-WithError "Backup file not found: $BackupFile" }
if (-not $env:HT_BACKUP_PASSPHRASE) { Stop-WithError "Set HT_BACKUP_PASSPHRASE (the passphrase used for this backup)." }
$backupItem = Get-Item $BackupFile
$backupDir = $backupItem.DirectoryName
$env:HT_FILE = $backupItem.Name

# Integrity: compare with the .sha256 written at backup time, when present.
$checksumFile = "$($backupItem.FullName).sha256"
if (Test-Path $checksumFile) {
  $expected = ((Get-Content $checksumFile -Raw) -split '\s+')[0]
  $actual = (Get-FileHash -Algorithm SHA256 $backupItem.FullName).Hash
  if ($expected -ne $actual) { Stop-WithError "Checksum mismatch: the backup file is damaged or was changed." }
  Write-Host "Checksum verified."
} else {
  Write-Host "No .sha256 file next to the backup; skipping the checksum check." -ForegroundColor Yellow
}

# Metadata (informational only; the version guard reads the archive itself).
$metaFile = "$($backupItem.FullName).meta.json"
if (Test-Path $metaFile) {
  $meta = Get-Content $metaFile -Raw | ConvertFrom-Json
  Write-Host "Metadata: source server $($meta.source_server_version), pg_dump $($meta.pg_dump_version), $($meta.table_data_entries) table-data entries."
} else {
  Write-Host "No metadata file (a backup made before metadata existed); the version is read from the archive header."
}

# Shared by both modes: the source version from the decrypted archive header,
# compared with the target server BEFORE anything is restored.
$versionGuard = @'
ver_num() { local m n; m=$(printf '%s' "$1" | sed -nE 's/^([0-9]+)\.([0-9]+).*/\1/p'); n=$(printf '%s' "$1" | sed -nE 's/^([0-9]+)\.([0-9]+).*/\2/p'); [ -n "$m" ] && [ -n "$n" ] && echo $(( m * 10000 + n )); }
check_versions() {
  local src tgt_ver tgt_num src_num
  src=$(pg_restore --list "$1" | sed -nE 's/^;[[:space:]]*Dumped from database version: (.*)$/\1/p' | head -n 1)
  src_num=$(ver_num "$src") || { echo "VERSION_UNKNOWN: the backup header does not state its source version" >&2; return 7; }
  tgt_ver=$(psql "${@:2}" -At -c "SHOW server_version") || { echo "TARGET_UNREACHABLE" >&2; return 5; }
  tgt_num=$(psql "${@:2}" -At -c "SHOW server_version_num") || { echo "TARGET_UNREACHABLE" >&2; return 5; }
  echo "Versions: backup source $src; target $tgt_ver"
  if [ "$tgt_num" -lt "$src_num" ]; then
    echo "TARGET_TOO_OLD: the backup was dumped from PostgreSQL $src; the target runs $tgt_ver. Restore into $src or newer (e.g. the default -Image)." >&2
    return 8
  fi
}
'@

# Validation queries run against the restored copy.
$validation = @'
SELECT 'migrations_applied' AS check, count(*)::text AS value FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL SELECT 'latest_migration', max(migration_name) FROM _prisma_migrations
UNION ALL SELECT 'landmarks_total', count(*)::text FROM landmarks
UNION ALL SELECT 'landmarks_public_active', count(*)::text FROM landmarks WHERE sensitivity_status = 'PUBLIC' AND is_active
UNION ALL SELECT 'landmarks_with_location', count(*)::text FROM landmarks WHERE location IS NOT NULL
UNION ALL SELECT 'users', count(*)::text FROM users
UNION ALL SELECT 'favorites', count(*)::text FROM favorites
UNION ALL SELECT 'reviews', count(*)::text FROM reviews
UNION ALL SELECT 'trips', count(*)::text FROM trips
UNION ALL SELECT 'postgis_version', PostGIS_Version();
'@
$env:HT_VALIDATION = $validation

# Scripts reach the container as ASCII files (no secrets inside), not as
# arguments (Windows PowerShell 5.1 quoting) or on standard input (which may
# gain a byte-order mark).
$scriptDirectory = Join-Path $env:TEMP ("ht-restore-" + (Get-Date -Format "yyyyMMddHHmmss"))
New-Item -ItemType Directory -Path $scriptDirectory -Force | Out-Null
function Write-ContainerScript([string]$Name, [string]$Content) {
  $path = Join-Path $scriptDirectory $Name
  Set-Content -LiteralPath $path -Value ($Content -replace "`r", "") -Encoding ascii -NoNewline
  return $path
}

if ($Mode -eq "Rehearsal") {
  $existing = docker ps -a --filter "name=^$container$" --format "{{.Names}}"
  if ($existing) { Stop-WithError "A rehearsal container already exists. Run with -Cleanup first." }

  Write-Host "Starting a throwaway PostGIS 17 database on localhost:$rehearsalPort ..."
  docker run -d --name $container -e POSTGRES_PASSWORD=rehearsal -e POSTGRES_DB=$rehearsalDb `
    -p "127.0.0.1:${rehearsalPort}:5432" -v "${backupDir}:/backup:ro" $Image | Out-Null
  if ($LASTEXITCODE -ne 0) { Stop-WithError "Could not start the rehearsal container." }

  # Probe over TCP: during first-start initialisation (PostGIS setup) the server
  # listens on its socket only, so TCP readiness means the final server is up.
  $ready = $false
  for ($i = 0; $i -lt 90; $i++) {
    docker exec $container pg_isready -h 127.0.0.1 -U postgres -d $rehearsalDb 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { Stop-WithError "The rehearsal database did not become ready." }

  $restoreScript = @'
set -uo pipefail
trap 'rm -f /tmp/restore.dump' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:HT_BACKUP_PASSPHRASE -in "/backup/$HT_FILE" -out /tmp/restore.dump || { echo "DECRYPT_FAILED (wrong passphrase or damaged file)" >&2; exit 3; }
check_versions /tmp/restore.dump -U postgres -d "$POSTGRES_DB" || exit $?
# --exit-on-error is not used: the image pre-creates the postgis extension and
# its comment, which a dump may also contain; real problems surface in the
# validation queries below instead.
pg_restore --no-owner --no-privileges -U postgres -d "$POSTGRES_DB" /tmp/restore.dump 2>/tmp/restore.err
status=$?
rm -f /tmp/restore.dump
grep -v -E 'extension "postgis" already exists|COMMENT ON EXTENSION|must be owner of extension|errors ignored on restore' /tmp/restore.err | grep -E 'ERROR' && { echo "RESTORE_FAILED: unexpected errors above" >&2; exit 4; }
psql -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB" -At -F ' = ' -c "$HT_VALIDATION"
'@
  $restorePath = Write-ContainerScript "restore.sh" ($versionGuard + "`n" + $restoreScript)
  docker cp $restorePath "${container}:/tmp/restore.sh" | Out-Null
  docker exec -e HT_BACKUP_PASSPHRASE -e HT_FILE -e HT_VALIDATION $container bash /tmp/restore.sh
  $code = $LASTEXITCODE
  Remove-Item Env:HT_FILE, Env:HT_VALIDATION -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $scriptDirectory -Recurse -Force -ErrorAction SilentlyContinue
  if ($code -ne 0) { Stop-WithError "Restore rehearsal failed (exit $code). Inspect, then run -Cleanup." }

  Write-Host ""
  Write-Host "Restore rehearsal succeeded. Compare the values above with the expected counts (DEPLOYMENT.md)." -ForegroundColor Green
  Write-Host "Optional application smoke test against the restored copy (a separate local server on port 3100):"
  Write-Host '  $env:DATABASE_URL = "postgresql://postgres:rehearsal@localhost:55432/hidden_tennessee_restore"'
  Write-Host '  $env:PORT = "3100"; $env:NODE_ENV = "production"; $env:MAIL_TRANSPORT = "disabled"'
  Write-Host '  $env:BETTER_AUTH_SECRET = "rehearsal-only-secret-0123456789abcdefghijklmnop"; $env:BETTER_AUTH_URL = "http://localhost:3100"'
  Write-Host '  node backend/dist/server.js     # then open http://localhost:3100'
  Write-Host "Afterwards: .\scripts\restore-database.ps1 -Cleanup"
  exit 0
}

# --- Target mode: a NEW, EMPTY database only --------------------------------
if (-not $env:HT_RESTORE_TARGET_URL) { Stop-WithError "Set HT_RESTORE_TARGET_URL to the NEW, EMPTY target database." }
if (-not $AllowNonTls -and $env:HT_RESTORE_TARGET_URL -notmatch 'sslmode=(require|verify-ca|verify-full)') {
  Stop-WithError "HT_RESTORE_TARGET_URL must use TLS (sslmode=require)."
}
if ($env:HT_RESTORE_TARGET_URL -match '-pooler\.') {
  Stop-WithError "Use the target's DIRECT connection string, not the '-pooler' one."
}

$targetScript = @'
set -uo pipefail
trap 'rm -f /tmp/restore.dump' EXIT
tables=$(psql "$HT_RESTORE_TARGET_URL" -At -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'spatial_ref_sys'") || { echo "TARGET_UNREACHABLE" >&2; exit 5; }
if [ "$tables" != "0" ]; then echo "TARGET_NOT_EMPTY: the target already has $tables table(s); refusing to restore over existing data" >&2; exit 6; fi
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:HT_BACKUP_PASSPHRASE -in "/backup/$HT_FILE" -out /tmp/restore.dump || { echo "DECRYPT_FAILED" >&2; exit 3; }
check_versions /tmp/restore.dump "$HT_RESTORE_TARGET_URL" || exit $?
pg_restore --no-owner --no-privileges -d "$HT_RESTORE_TARGET_URL" /tmp/restore.dump 2>/tmp/restore.err
rm -f /tmp/restore.dump
grep -v -E 'extension "postgis" already exists|COMMENT ON EXTENSION|must be owner of extension|errors ignored on restore' /tmp/restore.err | grep -E 'ERROR' && { echo "RESTORE_FAILED: unexpected errors above" >&2; exit 4; }
psql -v ON_ERROR_STOP=1 "$HT_RESTORE_TARGET_URL" -At -F ' = ' -c "$HT_VALIDATION"
'@
Write-ContainerScript "target.sh" ($versionGuard + "`n" + $targetScript) | Out-Null
docker run --rm `
  -e HT_BACKUP_PASSPHRASE -e HT_FILE -e HT_VALIDATION -e HT_RESTORE_TARGET_URL `
  -v "${backupDir}:/backup:ro" -v "${scriptDirectory}:/scripts:ro" `
  --add-host=host.docker.internal:host-gateway $Image bash /scripts/target.sh
$code = $LASTEXITCODE
Remove-Item Env:HT_FILE, Env:HT_VALIDATION -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $scriptDirectory -Recurse -Force -ErrorAction SilentlyContinue
if ($code -ne 0) { Stop-WithError "Restore to the target failed (exit $code). The target was not overwritten if it had tables." }
Write-Host "Restore to the target succeeded. Next: update DATABASE_URL in the hosting settings (DEPLOYMENT.md)." -ForegroundColor Green
