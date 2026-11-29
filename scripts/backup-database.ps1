<#
.SYNOPSIS
  Creates an encrypted, off-provider logical backup of the Hidden Tennessee
  PostgreSQL/PostGIS database (M07-T05, developer decision Z7; Specification 7
  §10.4.1 as amended 2026-11-28).

.DESCRIPTION
  Runs pg_dump inside a pinned, patched PostGIS image (default:
  postgis/postgis:17-3.7 by digest, PostgreSQL 17.12; nothing to install
  locally besides Docker Desktop), writes a custom-format dump encrypted with
  AES-256 (OpenSSL, PBKDF2 with 600,000 iterations), then immediately proves
  the file is usable: it decrypts it and lists its contents with pg_restore.
  A SHA-256 checksum file and a metadata file (<file>.meta.json: source server
  version, pg_dump version, image, time, table count, size, checksum; no host
  or credentials) are written next to it.

  Version guard (M07-T05 Phase 2): the backup is refused if pg_dump is older
  than the source server. An older pg_dump writes options a newer server
  stores (e.g. PostgreSQL 17.12's pg_attver) in a form that older targets
  reject; restore targets must be at least the source version (see
  restore-database.ps1).

  Secrets are read ONLY from environment variables and are never printed,
  logged, or placed on a command line:
    HT_BACKUP_DATABASE_URL   the database connection string. For Neon use the
                             DIRECT (not "-pooler") URL; it must contain
                             sslmode=require.
    HT_BACKUP_PASSPHRASE     the encryption passphrase (16+ characters). Keep
                             it in your password manager: a backup cannot be
                             restored without it.

  Backups contain personal data (account emails, password hashes, sessions).
  Store them on encrypted personal storage, never in the repository, never in
  CI artifacts. This script never deletes backups; keep at least the three
  most recent plus each pre-change backup (see DEPLOYMENT.md).

  Compatible with Windows PowerShell 5.1, including Constrained Language Mode.

.PARAMETER Label
  Why the backup was taken, e.g. monthly, pre-migration, pre-import,
  post-import, pre-deploy. Letters, digits, and hyphens only.

.PARAMETER OutputDirectory
  Where to write the backup (default: Documents\HiddenTennesseeBackups).

.PARAMETER AllowNonTls
  Only for local rehearsals against a local Docker database without TLS.

.EXAMPLE
  $env:HT_BACKUP_DATABASE_URL = "postgresql://...neon.tech/neondb?sslmode=require"
  $env:HT_BACKUP_PASSPHRASE = "<from your password manager>"
  .\scripts\backup-database.ps1 -Label monthly
  Remove-Item Env:HT_BACKUP_DATABASE_URL, Env:HT_BACKUP_PASSPHRASE
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[A-Za-z0-9-]{1,40}$')]
  [string]$Label,

  [string]$OutputDirectory = (Join-Path $HOME "Documents\HiddenTennesseeBackups"),

  # Pinned, patched tools (M07-T05 Phase 2): PostgreSQL 17.12 / PostGIS 3.7.0,
  # verified 2026-11-28. pg_dump must never be older than the source server
  # (the guard below refuses); change this pin deliberately when Neon moves on.
  [string]$Image = "postgis/postgis:17-3.7@sha256:29619efaa36ece13e4e5abf69fe03f49b4f27f64ef01fc4c3f20b4f2228f7418",

  [switch]$AllowNonTls
)

$ErrorActionPreference = "Stop"

function Stop-WithError([string]$Message) {
  Write-Host "ERROR: $Message" -ForegroundColor Red
  exit 1
}

# --- Preconditions (no secret is ever echoed) -------------------------------
if (-not $env:HT_BACKUP_DATABASE_URL) {
  Stop-WithError "Set HT_BACKUP_DATABASE_URL to the database connection string (Neon: the direct, non-pooler URL)."
}
if ($env:HT_BACKUP_DATABASE_URL -notmatch '^postgres(ql)?://') {
  Stop-WithError "HT_BACKUP_DATABASE_URL must start with postgresql://"
}
if (-not $AllowNonTls -and $env:HT_BACKUP_DATABASE_URL -notmatch 'sslmode=(require|verify-ca|verify-full)') {
  Stop-WithError "HT_BACKUP_DATABASE_URL must use TLS (sslmode=require). Use -AllowNonTls only for a local rehearsal."
}
if ($env:HT_BACKUP_DATABASE_URL -match '-pooler\.') {
  Stop-WithError "Use Neon's DIRECT connection string for backups, not the '-pooler' one."
}
if (-not $env:HT_BACKUP_PASSPHRASE -or $env:HT_BACKUP_PASSPHRASE.Length -lt 16) {
  Stop-WithError "Set HT_BACKUP_PASSPHRASE to a passphrase of at least 16 characters (store it in your password manager)."
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-WithError "Docker Desktop is required (https://www.docker.com/products/docker-desktop/)."
}

if (-not (Test-Path $OutputDirectory)) {
  New-Item -ItemType Directory -Path $OutputDirectory | Out-Null
}
$resolvedDirectory = (Resolve-Path $OutputDirectory).Path
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$fileName = "hidden-tennessee-$stamp-$Label.dump.enc"

Write-Host "Backing up to $resolvedDirectory\$fileName"

# --- Dump + encrypt + verify, all inside the container ----------------------
# The secrets reach the container only as environment variables (-e NAME with
# no value copies it from this process), never as arguments.
$script = @'
set -euo pipefail
out="/backup/$HT_FILE"
meta="$out.meta.json"
# Never leave a partial or unverified backup (or a decrypted copy) behind.
trap 'rc=$?; rm -f /tmp/verify.dump; if [ $rc -ne 0 ]; then rm -f "$out" "$out.sha256" "$meta"; fi' EXIT
# "17.12 (...)" -> 170012; fails for anything unparseable.
ver_num() { local m n; m=$(printf '%s' "$1" | sed -nE 's/^([0-9]+)\.([0-9]+).*/\1/p'); n=$(printf '%s' "$1" | sed -nE 's/^([0-9]+)\.([0-9]+).*/\2/p'); [ -n "$m" ] && [ -n "$n" ] && echo $(( m * 10000 + n )); }
# Version guard (M07-T05 Phase 2): pg_dump must not be older than the server.
server_version=$(psql "$HT_BACKUP_DATABASE_URL" -At -c "SHOW server_version")
server_num=$(psql "$HT_BACKUP_DATABASE_URL" -At -c "SHOW server_version_num")
client_version=$(pg_dump --version | sed -E 's/^pg_dump \(PostgreSQL\) //')
client_num=$(ver_num "$client_version") || { echo "VERSION_UNKNOWN: cannot read the pg_dump version" >&2; exit 5; }
echo "SOURCE_SERVER_VERSION: $server_version"
echo "PG_DUMP_VERSION: $client_version"
if [ "$client_num" -lt "$server_num" ]; then echo "VERSION_GUARD: pg_dump $client_version is older than the source server $server_version; use a newer -Image" >&2; exit 5; fi
pg_dump --format=custom --no-owner --no-privileges "$HT_BACKUP_DATABASE_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:HT_BACKUP_PASSPHRASE -out "$out"
# Prove the backup can be decrypted in full and read before calling it done.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:HT_BACKUP_PASSPHRASE -in "$out" -out /tmp/verify.dump
entries=$(pg_restore --list /tmp/verify.dump | grep -c ' TABLE DATA ' || true)
rm -f /tmp/verify.dump
if [ "$entries" -lt 1 ]; then echo "VERIFY_FAILED: no table data found in the backup" >&2; exit 3; fi
(cd /backup && sha256sum "$HT_FILE" > "$HT_FILE.sha256")
size=$(stat -c %s "$out")
sha=$(cut -d' ' -f1 "$out.sha256")
# Metadata (no host, user, or credentials): what produced the backup and from what.
clean() { printf '%s' "$1" | tr -d '"\\' ; }
printf '{\n  "format": 1,\n  "backup_file": "%s",\n  "label": "%s",\n  "created_utc": "%s",\n  "source_server_version": "%s",\n  "source_server_version_num": %s,\n  "pg_dump_version": "%s",\n  "image": "%s",\n  "table_data_entries": %s,\n  "size_bytes": %s,\n  "sha256": "%s"\n}\n' \
  "$(clean "$HT_FILE")" "$(clean "$HT_LABEL")" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(clean "$server_version")" "$server_num" \
  "$(clean "$client_version")" "$(clean "$HT_IMAGE")" "$entries" "$size" "$sha" > "$meta"
echo "VERIFIED: decrypted and listed; table-data entries: $entries"
echo "SIZE_BYTES: $size"
echo "METADATA: $HT_FILE.meta.json"
'@

$env:HT_FILE = $fileName
$env:HT_LABEL = $Label
$env:HT_IMAGE = $Image
# The script is passed as an ASCII file in a read-only mount, not as an argument
# (Windows PowerShell 5.1 does not reliably quote complex native arguments) and
# not on standard input (which may gain a byte-order mark). It holds no secrets.
$scriptDirectory = Join-Path $env:TEMP "ht-backup-$stamp"
New-Item -ItemType Directory -Path $scriptDirectory -Force | Out-Null
Set-Content -LiteralPath (Join-Path $scriptDirectory "backup.sh") -Value ($script -replace "`r", "") -Encoding ascii -NoNewline
docker run --rm `
  -e HT_BACKUP_DATABASE_URL -e HT_BACKUP_PASSPHRASE -e HT_FILE -e HT_LABEL -e HT_IMAGE `
  -v "${resolvedDirectory}:/backup" `
  -v "${scriptDirectory}:/scripts:ro" `
  --add-host=host.docker.internal:host-gateway `
  $Image bash /scripts/backup.sh
$exitCode = $LASTEXITCODE
Remove-Item Env:HT_FILE, Env:HT_LABEL, Env:HT_IMAGE -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $scriptDirectory -Recurse -Force -ErrorAction SilentlyContinue

if ($exitCode -ne 0) {
  Stop-WithError "Backup failed (exit code $exitCode). Nothing was deleted; check the message above."
}

$all = @(Get-ChildItem -Path $resolvedDirectory -Filter "hidden-tennessee-*.dump.enc" | Sort-Object Name -Descending)
Write-Host "Backup complete: $fileName (+ .sha256, + .meta.json)" -ForegroundColor Green
Write-Host "Backups in this folder: $($all.Count). Keep at least the 3 most recent plus each pre-change backup."
if ($all.Count -lt 3) {
  Write-Host "Note: fewer than 3 backups exist yet." -ForegroundColor Yellow
}
Write-Host "Reminder: clear the secrets from this session: Remove-Item Env:HT_BACKUP_DATABASE_URL, Env:HT_BACKUP_PASSPHRASE"
