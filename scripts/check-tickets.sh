#!/usr/bin/env bash
# Watchdog, every 5 minutes (cron, as root):
#   */5 * * * * root /opt/tickets/scripts/check-tickets.sh >> /var/log/tickets-check.log 2>&1
#
# 1. Is the app reachable locally (GET http://127.0.0.1:$PORT/api/health, 3 tries)? If not:
#    restart the systemd service "tickets" and warn on DISCORD_ALERT_WEBHOOK.
#    Right after a (re)start (START_GRACE_SECONDS) it waits instead of restarting again.
# 2. Is there enough free disk space (DISK_MIN_FREE_MB, default 1024) for the database and the backups?
#    Warns at most every DISK_ALERT_EVERY_HOURS (6) hours, and once when it is fine again.
#
# Settings (backend/.env): PORT, HEALTHCHECK_URL, SERVICE_NAME, DB_FILE, BACKUP_DIR, DISK_MIN_FREE_MB,
# DISCORD_ALERT_WEBHOOK.
set -Eeuo pipefail

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

PORT="$(env_get PORT 8080)"
HEALTH_URL="$(env_get HEALTHCHECK_URL "http://127.0.0.1:$PORT/api/health")"
SERVICE="$(env_get SERVICE_NAME tickets)"
MIN_FREE_MB="$(env_get DISK_MIN_FREE_MB 1024)"
DISK_ALERT_EVERY_HOURS="$(env_get DISK_ALERT_EVERY_HOURS 6)"
START_GRACE_SECONDS="$(env_get START_GRACE_SECONDS 180)"
BACKUP_DIR="$(env_get BACKUP_DIR /var/backups/tickets)"
DB_DIR="$(dirname "$(db_file)")"
STATE_DIR="${STATE_DIR:-/var/lib/tickets-watchdog}"

trap 'alert "Watchdog-Skript abgebrochen (Zeile $LINENO: \`$BASH_COMMAND\`)"' ERR

exec 9> "/tmp/tickets-check.lock"
flock -n 9 || exit 0
mkdir -p "$STATE_DIR"

# healthy: true if the health URL answers 2xx within 10 s (3 tries, 5 s apart)
healthy() {
  local i
  for i in 1 2 3; do
    if curl --silent --fail --output /dev/null --max-time 10 "$HEALTH_URL"; then
      return 0
    fi
    ((i == 3)) || sleep 5
  done
  return 1
}

# Seconds since the service last entered "active" (large if unknown)
seconds_since_start() {
  local since
  since="$(systemctl show "$SERVICE" -p ActiveEnterTimestamp --value 2> /dev/null || true)"
  if [[ -z "$since" || "$since" == "n/a" ]]; then
    echo 999999
    return
  fi
  echo $(($(date +%s) - $(date -d "$since" +%s 2> /dev/null || echo 0)))
}

# ---------- 1. App reachable? ----------
if healthy; then
  if [[ -f "$STATE_DIR/app-down" ]]; then
    rm -f "$STATE_DIR/app-down"
    discord_send "$(env_get DISCORD_ALERT_WEBHOOK)" "✅ **[$HOST_NAME] Tickets** – App ist wieder erreichbar ($HEALTH_URL)."
  fi
else
  state="$(systemctl is-active "$SERVICE" 2> /dev/null || true)"
  if [[ "$state" == "activating" || ("$state" == "active" && $(seconds_since_start) -lt $START_GRACE_SECONDS) ]]; then
    log "App antwortet nicht, Service '$SERVICE' startet gerade ($state) – warte bis zum nächsten Lauf."
  else
    log "App antwortet nicht ($HEALTH_URL), Service-Status: ${state:-unbekannt} – starte '$SERVICE' neu"
    touch "$STATE_DIR/app-down"
    if systemctl restart "$SERVICE"; then
      result="Neustart ausgeführt, App antwortet nach 2 Minuten aber noch nicht"
      for _ in $(seq 1 12); do # up to 2 minutes for Quarkus to come up
        sleep 10
        if curl --silent --fail --output /dev/null --max-time 5 "$HEALTH_URL"; then
          result="Neustart erfolgreich, App antwortet wieder"
          rm -f "$STATE_DIR/app-down"
          break
        fi
      done
    else
      result="Neustart FEHLGESCHLAGEN (systemctl restart $SERVICE)"
    fi
    last_log="$(journalctl -u "$SERVICE" -n 5 --no-pager -o cat 2> /dev/null | cut -c1-200 || true)"
    alert "App war nicht erreichbar ($HEALTH_URL, Status: ${state:-unbekannt}). $result.
Letzte Log-Zeilen:
\`\`\`
${last_log:-–}
\`\`\`"
  fi
fi

# ---------- 2. Free disk space ----------
low=()
seen=" " # file systems already checked (DB and backups are usually on the same one)
for dir in "$DB_DIR" "$BACKUP_DIR"; do
  [[ -d "$dir" ]] || continue
  read -r fs avail_kb mount < <(df -Pk "$dir" | awk 'NR == 2 {print $1, $4, $6}')
  [[ "$seen" != *" $fs "* ]] || continue
  seen+="$fs "
  avail_mb=$((avail_kb / 1024))
  if ((avail_mb < MIN_FREE_MB)); then
    low+=("$mount: nur noch ${avail_mb} MB frei")
  fi
done

if ((${#low[@]})); then
  stamp="$STATE_DIR/disk-alert"
  if [[ ! -f "$stamp" || -n "$(find "$stamp" -mmin "+$((DISK_ALERT_EVERY_HOURS * 60))" 2> /dev/null)" ]]; then
    alert "Wenig Speicherplatz (Grenze ${MIN_FREE_MB} MB): ${low[*]}"
    touch "$stamp"
  else
    log "Wenig Speicherplatz (bereits gemeldet): ${low[*]}"
  fi
elif [[ -f "$STATE_DIR/disk-alert" ]]; then
  rm -f "$STATE_DIR/disk-alert"
  discord_send "$(env_get DISCORD_ALERT_WEBHOOK)" "✅ **[$HOST_NAME] Tickets** – wieder genug Speicherplatz frei."
fi
