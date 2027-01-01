# Shared helpers for backup-tickets.sh and check-tickets.sh (sourced, not executed).
#
# Settings come from backend/.env (or the file in ENV_FILE). The file is NOT sourced as shell code:
# values may contain spaces (e.g. BALL_BANK_RECIPIENT=Maturaball HTL Leonding) and must never be
# executed. A variable that is already set in the environment wins over the file.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[1]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"
ENV_FILE="${ENV_FILE:-$BACKEND_DIR/.env}"
HOST_NAME="$(hostname 2>/dev/null || echo tickets)"

# env_get KEY [DEFAULT]: value from the environment, else the last KEY=... line of $ENV_FILE, else DEFAULT.
env_get() {
  local key="$1" default="${2-}" value=""
  if [[ -n "${!key-}" ]]; then
    printf '%s' "${!key}"
    return
  fi
  if [[ -r "$ENV_FILE" ]]; then
    value="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" "$ENV_FILE" | tail -n 1 \
      | sed -E "s/^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=[[:space:]]*//; s/[[:space:]]+$//; s/\r$//")" || true
    # surrounding quotes are optional
    if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
  fi
  printf '%s' "${value:-$default}"
}

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

# JSON string literal (without a JSON tool on the server).
json_string() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/}"
  s="${s//$'\t'/\\t}"
  printf '"%s"' "$s"
}

# discord_send WEBHOOK MESSAGE: plain text message (Discord allows 2000 characters).
discord_send() {
  local webhook="$1" message="$2"
  [[ -n "$webhook" ]] || return 0
  message="${message:0:1900}"
  curl --silent --show-error --fail-with-body --max-time 30 --retry 3 --retry-delay 5 \
    -H 'Content-Type: application/json' \
    --data-binary "{\"content\":$(json_string "$message"),\"allowed_mentions\":{\"parse\":[]}}" \
    "$webhook" > /dev/null || log "WARN: Discord-Nachricht konnte nicht gesendet werden"
}

# alert MESSAGE: warning to DISCORD_ALERT_WEBHOOK (if set) and to the log.
alert() {
  log "ALERT: $1"
  discord_send "$(env_get DISCORD_ALERT_WEBHOOK)" "🚨 **[$HOST_NAME] Tickets** – $1"
}

# DB_FILE from .env; a relative path is relative to backend/ (the app's working directory).
db_file() {
  local f
  f="$(env_get DB_FILE data/tickets.db)"
  [[ "$f" = /* ]] || f="$BACKEND_DIR/$f"
  printf '%s' "$f"
}
