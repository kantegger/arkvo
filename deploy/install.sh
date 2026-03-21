#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Arkvo Installer
#  https://arkvo.app
#
#  Usage:
#    curl -fsSL arkvo.app/install | bash
#    curl -fsSL arkvo.app/install | bash -s -- --port 8080
#    curl -fsSL arkvo.app/install | bash -s -- --url https://my.domain.com
# ─────────────────────────────────────────────────────────────

set -euo pipefail

# ── Brand ──────────────────────────────────────────────────
BRAND="Arkvo"
VERSION="1.0.0"
REPO="kantegger/mogaigongsi"
COMPOSE_URL="https://raw.githubusercontent.com/${REPO}/main/arkvo/deploy/docker-compose.yml"

# ── Defaults ───────────────────────────────────────────────
INSTALL_DIR="${ARKVO_INSTALL_DIR:-$HOME/arkvo}"
PORT="${ARKVO_PORT:-3100}"
PUBLIC_URL=""
IMAGE="${ARKVO_IMAGE:-ghcr.io/kantegger/arkvo:latest}"

# ── Colors ─────────────────────────────────────────────────
if [ -t 1 ]; then
  RED='\033[0;31m'
  GREEN='\033[0;32m'
  YELLOW='\033[0;33m'
  BLUE='\033[0;34m'
  CYAN='\033[0;36m'
  BOLD='\033[1m'
  DIM='\033[2m'
  RESET='\033[0m'
else
  RED='' GREEN='' YELLOW='' BLUE='' CYAN='' BOLD='' DIM='' RESET=''
fi

# ── Helpers ────────────────────────────────────────────────
info()  { printf "${BLUE}[i]${RESET} %s\n" "$*"; }
ok()    { printf "${GREEN}[✓]${RESET} %s\n" "$*"; }
warn()  { printf "${YELLOW}[!]${RESET} %s\n" "$*"; }
fail()  { printf "${RED}[✗]${RESET} %s\n" "$*"; exit 1; }
step()  { printf "${CYAN}[↓]${RESET} %s\n" "$*"; }

banner() {
  printf "${BOLD}${CYAN}"
  cat << 'BANNER'

     _         _
    / \   _ __| | ____   _____
   / _ \ | '__| |/ /\ \ / / _ \
  / ___ \| |  |   <  \ V / (_) |
 /_/   \_\_|  |_|\_\  \_/ \___/

BANNER
  printf " Your AI crew. v%s${RESET}\n\n" "$VERSION"
}

# ── Parse args ─────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port)       PORT="$2"; shift 2 ;;
    --url)        PUBLIC_URL="$2"; shift 2 ;;
    --dir)        INSTALL_DIR="$2"; shift 2 ;;
    --image)      IMAGE="$2"; shift 2 ;;
    --help|-h)
      echo "Usage: install.sh [OPTIONS]"
      echo ""
      echo "Options:"
      echo "  --port PORT    Host port (default: 3100)"
      echo "  --url URL      Public URL (e.g. https://ai.mycompany.com)"
      echo "  --dir DIR      Install directory (default: ~/arkvo)"
      echo "  --image IMAGE  Docker image (default: ghcr.io/kantegger/arkvo:latest)"
      echo "  --help         Show this help"
      exit 0
      ;;
    *) fail "Unknown option: $1" ;;
  esac
done

# ── Checks ─────────────────────────────────────────────────
banner

# OS check
OS="$(uname -s)"
ARCH="$(uname -m)"
case "$OS" in
  Linux)  ok "Linux ${ARCH} detected" ;;
  Darwin) ok "macOS ${ARCH} detected" ;;
  *)      fail "Unsupported OS: ${OS}. Arkvo requires Linux or macOS." ;;
esac

# Docker check
if command -v docker &>/dev/null; then
  DOCKER_VERSION="$(docker --version 2>/dev/null | head -1)"
  ok "Docker detected: ${DOCKER_VERSION}"
else
  warn "Docker not found. Attempting to install..."
  if [ "$OS" = "Linux" ]; then
    if command -v curl &>/dev/null; then
      step "Installing Docker via get.docker.com..."
      curl -fsSL https://get.docker.com | sh
      sudo systemctl enable docker
      sudo systemctl start docker
      # Add current user to docker group
      if ! groups | grep -q docker; then
        sudo usermod -aG docker "$USER"
        warn "Added $USER to docker group. You may need to log out and back in."
      fi
      ok "Docker installed successfully"
    else
      fail "curl is required to install Docker. Please install curl first."
    fi
  elif [ "$OS" = "Darwin" ]; then
    fail "Please install Docker Desktop from https://docker.com/products/docker-desktop and re-run this script."
  fi
fi

# Docker Compose check
if docker compose version &>/dev/null; then
  ok "Docker Compose available"
elif docker-compose version &>/dev/null; then
  warn "Legacy docker-compose detected. Please upgrade to Docker Compose V2."
  # Create alias function for this script
  docker() {
    if [ "$1" = "compose" ]; then
      shift
      command docker-compose "$@"
    else
      command docker "$@"
    fi
  }
else
  fail "Docker Compose not found. Please install Docker Compose."
fi

# ── Generate secrets ───────────────────────────────────────
generate_secret() {
  # Use openssl if available, otherwise /dev/urandom
  if command -v openssl &>/dev/null; then
    openssl rand -base64 32
  else
    head -c 32 /dev/urandom | base64
  fi
}

# ── Setup install directory ────────────────────────────────
if [ -f "${INSTALL_DIR}/.env" ]; then
  warn "Existing installation found at ${INSTALL_DIR}"
  printf "${YELLOW}[?]${RESET} Upgrade existing installation? [Y/n] "
  read -r REPLY
  REPLY="${REPLY:-Y}"
  if [[ ! "$REPLY" =~ ^[Yy]$ ]]; then
    info "Aborted. Existing installation unchanged."
    exit 0
  fi
  info "Upgrading existing installation..."
  UPGRADE=true
else
  UPGRADE=false
fi

step "Setting up ${INSTALL_DIR}"
mkdir -p "${INSTALL_DIR}"

# ── Download docker-compose.yml ────────────────────────────
step "Downloading deployment config..."
if command -v curl &>/dev/null; then
  curl -fsSL "${COMPOSE_URL}" -o "${INSTALL_DIR}/docker-compose.yml"
elif command -v wget &>/dev/null; then
  wget -q "${COMPOSE_URL}" -O "${INSTALL_DIR}/docker-compose.yml"
else
  fail "Neither curl nor wget found. Cannot download config."
fi
ok "docker-compose.yml downloaded"

# ── Generate .env ──────────────────────────────────────────
if [ "$UPGRADE" = true ] && [ -f "${INSTALL_DIR}/.env" ]; then
  info "Keeping existing .env (secrets preserved)"
  # Update image and port if specified via args
  sed -i.bak "s|^ARKVO_IMAGE=.*|ARKVO_IMAGE=${IMAGE}|" "${INSTALL_DIR}/.env" 2>/dev/null || true
  sed -i.bak "s|^ARKVO_PORT=.*|ARKVO_PORT=${PORT}|" "${INSTALL_DIR}/.env" 2>/dev/null || true
  rm -f "${INSTALL_DIR}/.env.bak"
else
  DB_PASSWORD="$(generate_secret)"
  AUTH_SECRET="$(generate_secret)"

  if [ -z "$PUBLIC_URL" ]; then
    PUBLIC_URL="http://localhost:${PORT}"
  fi

  cat > "${INSTALL_DIR}/.env" << EOF
# Arkvo Configuration
# Generated: $(date -u +"%Y-%m-%dT%H:%M:%SZ")

# Docker image
ARKVO_IMAGE=${IMAGE}

# Port
ARKVO_PORT=${PORT}

# Public URL (change if using a domain/reverse proxy)
ARKVO_PUBLIC_URL=${PUBLIC_URL}

# Database password (auto-generated, do not lose)
ARKVO_DB_PASSWORD=${DB_PASSWORD}

# Auth secret (auto-generated, do not lose)
ARKVO_AUTH_SECRET=${AUTH_SECRET}

# AI API Keys (add yours below)
# OPENAI_API_KEY=sk-...
# ANTHROPIC_API_KEY=sk-ant-...
EOF

  chmod 600 "${INSTALL_DIR}/.env"
  ok "Generated secrets and config"
fi

# ── Pull image ─────────────────────────────────────────────
step "Pulling Arkvo image (this may take a few minutes)..."
if docker pull "${IMAGE}" 2>/dev/null; then
  ok "Image pulled: ${IMAGE}"
else
  warn "Could not pull image. Will build from compose if available."
fi

# ── Start services ─────────────────────────────────────────
step "Starting Arkvo..."
cd "${INSTALL_DIR}"
docker compose up -d

# ── Wait for healthy ───────────────────────────────────────
info "Waiting for Arkvo to be ready..."
RETRIES=0
MAX_RETRIES=60
HEALTH_URL="http://localhost:${PORT}/api/health"

while [ $RETRIES -lt $MAX_RETRIES ]; do
  if curl -sf "${HEALTH_URL}" &>/dev/null; then
    break
  fi
  sleep 2
  RETRIES=$((RETRIES + 1))
  printf "."
done
echo ""

if [ $RETRIES -ge $MAX_RETRIES ]; then
  warn "Arkvo is taking longer than expected to start."
  warn "Check logs: cd ${INSTALL_DIR} && docker compose logs -f arkvo"
else
  ok "Arkvo is running!"
fi

# ── Done ───────────────────────────────────────────────────
echo ""
printf "${BOLD}${GREEN}"
cat << 'DONE'
  ┌──────────────────────────────────────────┐
  │         Arkvo is ready!                  │
  └──────────────────────────────────────────┘
DONE
printf "${RESET}"
echo ""
printf "  ${BOLD}Dashboard:${RESET}    %s\n" "http://localhost:${PORT}"
printf "  ${BOLD}Install dir:${RESET}  %s\n" "${INSTALL_DIR}"
echo ""
printf "  ${DIM}Manage:%s\n" "${RESET}"
printf "    cd %s\n" "${INSTALL_DIR}"
printf "    docker compose logs -f     ${DIM}# view logs${RESET}\n"
printf "    docker compose restart     ${DIM}# restart${RESET}\n"
printf "    docker compose down        ${DIM}# stop${RESET}\n"
printf "    docker compose pull && docker compose up -d  ${DIM}# upgrade${RESET}\n"
echo ""
printf "  ${DIM}Add AI keys:${RESET} edit %s/.env\n" "${INSTALL_DIR}"
echo ""
printf "  ${DIM}Docs:${RESET} https://arkvo.app/docs\n"
echo ""
