#!/usr/bin/env bash
# Hourly backup of the ticket database (cron, as the service user "tickets", see deploy/tickets.cron):
#   0 * * * * tickets /opt/tickets/scripts/backup-tickets.sh >> /var/log/tickets-backup.log 2>&1
# Not as root: SQLite could leave root-owned -wal/-shm files that the app can no longer open.
#
# 1. consistent copy with SQLite's online backup (".backup", safe while the app is running)
#    -> $BACKUP_DIR/tickets_<timestamp>.db, checked with PRAGMA integrity_check
# 2. every table as CSV with header (UTF-8 with BOM, ";" as separator, times as local date/time,
#    so German Excel opens it directly) -> $BACKUP_DIR/csv_<timestamp>/<table>.csv
# 3. deletes backups older than BACKUP_RETENTION_DAYS (14)
# 4. uploads the CSV files to DISCORD_BACKUP_WEBHOOK (if set)
# Any failure, or a missing/empty database file, goes to DISCORD_ALERT_WEBHOOK (if set).
#
# Settings (backend/.env): DB_FILE, BACKUP_DIR, BACKUP_RETENTION_DAYS, DISCORD_BACKUP_WEBHOOK,
# DISCORD_ALERT_WEBHOOK.
set -Eeuo pipefail
umask 077 # the backups contain names and e-mail addresses

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

DB_FILE="$(db_file)"
BACKUP_DIR="$(env_get BACKUP_DIR /var/backups/tickets)"
RETENTION_DAYS="$(env_get BACKUP_RETENTION_DAYS 14)"
BACKUP_WEBHOOK="$(env_get DISCORD_BACKUP_WEBHOOK)"
# Discord accepts at most 10 files per message and 10 MB per upload (free servers)
DISCORD_MAX_FILES=10
DISCORD_MAX_BYTES=$((9 * 1024 * 1024))

TS="$(date '+%Y-%m-%d_%H-%M')"
DB_BACKUP="$BACKUP_DIR/tickets_$TS.db"
CSV_DIR="$BACKUP_DIR/csv_$TS"

on_error() {
  local line="$1" cmd="$2"
  alert "Backup FEHLGESCHLAGEN (Zeile $line: \`$cmd\`). Datenbank: $DB_FILE"
  rm -f "$DB_BACKUP.tmp" "$DB_BACKUP.tmp-wal" "$DB_BACKUP.tmp-shm"
}
trap 'on_error "$LINENO" "$BASH_COMMAND"' ERR

# Never two backups at the same time
exec 9> "/tmp/tickets-backup.lock"
if ! flock -n 9; then
  log "Ein anderes Backup läuft noch – übersprungen."
  exit 0
fi

command -v sqlite3 > /dev/null || { alert "Backup nicht möglich: sqlite3 ist nicht installiert."; exit 1; }
if [[ ! -f "$DB_FILE" ]]; then
  alert "Backup nicht möglich: Datenbankdatei fehlt ($DB_FILE)."
  exit 1
fi
if [[ ! -s "$DB_FILE" ]]; then
  alert "Backup nicht möglich: Datenbankdatei ist leer (0 Bytes): $DB_FILE"
  exit 1
fi

mkdir -p "$BACKUP_DIR"

# 1. Consistent copy (waits up to 30 s if the app is writing), then verify it
log "Backup $DB_FILE -> $DB_BACKUP"
sqlite3 -cmd ".timeout 30000" "$DB_FILE" ".backup '$DB_BACKUP.tmp'"
# a self-contained single file (the copy would otherwise stay in WAL mode with -wal/-shm side files)
sqlite3 "$DB_BACKUP.tmp" 'PRAGMA journal_mode=DELETE;' > /dev/null
rm -f "$DB_BACKUP.tmp-wal" "$DB_BACKUP.tmp-shm"
check="$(sqlite3 "$DB_BACKUP.tmp" 'PRAGMA integrity_check;')"
if [[ "$check" != "ok" ]]; then
  alert "Backup FEHLGESCHLAGEN: integrity_check meldet: ${check:0:500}"
  rm -f "$DB_BACKUP.tmp"
  exit 1
fi
mv "$DB_BACKUP.tmp" "$DB_BACKUP"

tables="$(sqlite3 "$DB_BACKUP" "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;")"
if [[ -z "$tables" ]]; then
  alert "Backup-Warnung: die Datenbank enthält keine Tabellen ($DB_FILE)."
  exit 1
fi

# 2. CSV per table, exported from the copy (same snapshot as the .db file)
mkdir -p "$CSV_DIR"
csv_files=()
while IFS= read -r table; do
  [[ "$table" =~ ^[A-Za-z0-9_]+$ ]] || { log "Tabelle '$table' übersprungen (unerwarteter Name)"; continue; }
  # Hibernate stores timestamps as epoch milliseconds: shown as local date/time for Excel
  columns="$(sqlite3 "$DB_BACKUP" "SELECT group_concat(CASE WHEN lower(type) LIKE 'timestamp%'
      THEN 'strftime(''%Y-%m-%d %H:%M:%S'', \"' || name || '\" / 1000, ''unixepoch'', ''localtime'') AS \"' || name || '\"'
      ELSE '\"' || name || '\"' END, ', ') FROM pragma_table_info('$table');")"
  file="$CSV_DIR/$table.csv"
  printf '\xEF\xBB\xBF' > "$file"
  # -csv first: it resets the header setting
  sqlite3 -csv -header -separator ';' "$DB_BACKUP" "SELECT $columns FROM \"$table\";" >> "$file"
  csv_files+=("$file")
done <<< "$tables"
log "${#csv_files[@]} Tabellen als CSV exportiert nach $CSV_DIR"

# 3. Retention: everything older than RETENTION_DAYS days
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 \( -name 'tickets_*.db' -o -name 'csv_*' \) \
  -mmin "+$((RETENTION_DAYS * 24 * 60))" -exec rm -rf {} +

# 4. Upload the CSV files to Discord (max. 10 per message)
if [[ -n "$BACKUP_WEBHOOK" ]]; then
  db_size="$(du -h "$DB_BACKUP" | cut -f1)"
  orders="$(sqlite3 "$DB_BACKUP" "SELECT count(*) FROM ticket_order;" 2> /dev/null || echo '?')"
  batch=()
  skipped=()
  part=0
  send_batch() {
    ((${#batch[@]})) || return 0
    part=$((part + 1))
    local args=() i=0 f text
    text="💾 **[$HOST_NAME] Ticket-Backup $TS** (Teil $part) – DB $db_size, $orders Bestellungen"
    for f in "${batch[@]}"; do
      args+=(-F "files[$i]=@$f;type=text/csv")
      i=$((i + 1))
    done
    curl --silent --show-error --fail-with-body --max-time 120 --retry 3 --retry-delay 5 \
      --form-string "payload_json={\"content\":$(json_string "$text"),\"allowed_mentions\":{\"parse\":[]}}" \
      "${args[@]}" "$BACKUP_WEBHOOK" > /dev/null
    batch=()
  }
  for f in "${csv_files[@]}"; do
    if (($(stat -c %s "$f" 2> /dev/null || stat -f %z "$f") > DISCORD_MAX_BYTES)); then
      skipped+=("$(basename "$f")")
      continue
    fi
    batch+=("$f")
    ((${#batch[@]} < DISCORD_MAX_FILES)) || send_batch
  done
  send_batch
  if ((${#skipped[@]})); then
    alert "Backup ok, aber zu groß für Discord (nur auf dem Server in $CSV_DIR): ${skipped[*]}"
  fi
  log "CSV-Dateien an Discord gesendet ($part Nachricht(en))"
fi

log "Backup fertig: $DB_BACKUP"
