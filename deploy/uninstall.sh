#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Arkvo Uninstaller
#  https://arkvo.app
#
#  Usage:
#    curl -fsSL arkvo.app/uninstall | bash
#    bash ~/arkvo/uninstall.sh
# ─────────────────────────────────────────────────────────────

set -euo pipefail

# ── Colors ─────────────────────────────────────────────────
if [ -t 1 ]; then
  RED='\033[0;31m'
  GREEN='\033[0;32m'
  YELLOW='\033[0;33m'
  CYAN='\033[0;36m'
  BOLD='\033[1m'
  RESET='\033[0m'
else
  RED='' GREEN='' YELLOW='' CYAN='' BOLD='' RESET=''
fi

info()  { printf "${CYAN}[i]${RESET} %s\n" "$*"; }
ok()    { printf "${GREEN}[✓]${RESET} %s\n" "$*"; }
warn()  { printf "${YELLOW}[!]${RESET} %s\n" "$*"; }
fail()  { printf "${RED}[✗]${RESET} %s\n" "$*"; exit 1; }

INSTALL_DIR="${ARKVO_INSTALL_DIR:-$HOME/arkvo}"

echo ""
printf "${BOLD}${RED}  Arkvo Uninstaller${RESET}\n"
echo ""

if [ ! -d "$INSTALL_DIR" ]; then
  fail "No Arkvo installation found at ${INSTALL_DIR}"
fi

# ── Confirm ────────────────────────────────────────────────
warn "This will:"
echo "  1. Stop all Arkvo containers"
echo "  2. Remove containers and networks"
echo "  3. Optionally delete all data (database, files, secrets)"
echo ""
printf "${RED}[?]${RESET} Are you sure? Type ${BOLD}yes${RESET} to confirm: "
read -r REPLY

if [ "$REPLY" != "yes" ]; then
  info "Aborted."
  exit 0
fi

# ── Stop containers ────────────────────────────────────────
info "Stopping Arkvo..."
cd "${INSTALL_DIR}"
if [ -f docker-compose.yml ]; then
  docker compose down 2>/dev/null || docker-compose down 2>/dev/null || true
  ok "Containers stopped and removed"
else
  warn "No docker-compose.yml found, skipping container cleanup"
fi

# ── Ask about data ─────────────────────────────────────────
echo ""
printf "${YELLOW}[?]${RESET} Delete all data (database, uploads, secrets)? [y/N] "
read -r DELETE_DATA
DELETE_DATA="${DELETE_DATA:-N}"

if [[ "$DELETE_DATA" =~ ^[Yy]$ ]]; then
  # Remove named volumes
  docker volume rm "$(basename "${INSTALL_DIR}")_pgdata" 2>/dev/null || true
  docker volume rm "$(basename "${INSTALL_DIR}")_arkvo-data" 2>/dev/null || true
  # Also try with directory name variants
  docker volume rm arkvo_pgdata 2>/dev/null || true
  docker volume rm arkvo_arkvo-data 2>/dev/null || true
  ok "Docker volumes removed"

  rm -rf "${INSTALL_DIR}"
  ok "Install directory removed: ${INSTALL_DIR}"
else
  # Keep data, just remove compose and scripts
  rm -f "${INSTALL_DIR}/docker-compose.yml"
  info "Data preserved at ${INSTALL_DIR}"
  info "To fully remove later: rm -rf ${INSTALL_DIR}"
fi

echo ""
ok "Arkvo has been uninstalled."
echo ""
