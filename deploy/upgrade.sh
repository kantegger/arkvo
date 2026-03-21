#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Arkvo Upgrader
#  https://arkvo.app
#
#  Usage:
#    bash ~/arkvo/upgrade.sh
#    curl -fsSL arkvo.app/upgrade | bash
# ─────────────────────────────────────────────────────────────

set -euo pipefail

# ── Colors ─────────────────────────────────────────────────
if [ -t 1 ]; then
  GREEN='\033[0;32m'
  YELLOW='\033[0;33m'
  CYAN='\033[0;36m'
  BOLD='\033[1m'
  DIM='\033[2m'
  RESET='\033[0m'
else
  GREEN='' YELLOW='' CYAN='' BOLD='' DIM='' RESET=''
fi

info()  { printf "${CYAN}[i]${RESET} %s\n" "$*"; }
ok()    { printf "${GREEN}[✓]${RESET} %s\n" "$*"; }
warn()  { printf "${YELLOW}[!]${RESET} %s\n" "$*"; }
step()  { printf "${CYAN}[↓]${RESET} %s\n" "$*"; }

INSTALL_DIR="${ARKVO_INSTALL_DIR:-$HOME/arkvo}"

echo ""
printf "${BOLD}${CYAN}  Arkvo Upgrade${RESET}\n"
echo ""

if [ ! -f "${INSTALL_DIR}/docker-compose.yml" ]; then
  warn "No Arkvo installation found at ${INSTALL_DIR}"
  warn "Run the installer first: curl -fsSL arkvo.app/install | bash"
  exit 1
fi

cd "${INSTALL_DIR}"

# ── Backup reminder ───────────────────────────────────────
info "Arkvo auto-backs up its database hourly."
info "Backups are inside the arkvo-data Docker volume."

# ── Pull latest ────────────────────────────────────────────
step "Pulling latest image..."
docker compose pull arkvo
ok "Latest image pulled"

# ── Update compose file ────────────────────────────────────
REPO="kantegger/mogaigongsi"
COMPOSE_URL="https://raw.githubusercontent.com/${REPO}/main/arkvo/deploy/docker-compose.yml"

step "Updating docker-compose.yml..."
if curl -fsSL "${COMPOSE_URL}" -o "${INSTALL_DIR}/docker-compose.yml.new" 2>/dev/null; then
  mv "${INSTALL_DIR}/docker-compose.yml.new" "${INSTALL_DIR}/docker-compose.yml"
  ok "docker-compose.yml updated"
else
  rm -f "${INSTALL_DIR}/docker-compose.yml.new"
  warn "Could not fetch latest compose file, keeping current version"
fi

# ── Restart ────────────────────────────────────────────────
step "Restarting Arkvo..."
docker compose up -d
ok "Arkvo upgraded and running!"

# ── Health check ───────────────────────────────────────────
PORT=$(grep -oP 'ARKVO_PORT=\K[0-9]+' "${INSTALL_DIR}/.env" 2>/dev/null || echo "3100")
info "Waiting for health check..."
RETRIES=0
while [ $RETRIES -lt 30 ]; do
  if curl -sf "http://localhost:${PORT}/api/health" &>/dev/null; then
    break
  fi
  sleep 2
  RETRIES=$((RETRIES + 1))
done

if [ $RETRIES -lt 30 ]; then
  ok "Arkvo is healthy!"
else
  warn "Health check timed out. Check logs: docker compose logs -f arkvo"
fi

echo ""
printf "  ${BOLD}Dashboard:${RESET} http://localhost:${PORT}\n"
echo ""
