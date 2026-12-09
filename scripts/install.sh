#!/usr/bin/env bash
set -euo pipefail

# Cadence first-time project installer and permanent shell alias setup.
# Usage: ./scripts/install.sh [--alias <name>] [-h|--help]

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_DIR="$(cd "$SCRIPTS_DIR/.." && pwd)"
SETUP_SCRIPT="$SCRIPTS_DIR/setup.sh"
ALIAS_NAME="${CADENCE_ALIAS:-cadence}"

if [[ -t 1 ]]; then
  RED=$'\033[0;31m'
  GREEN=$'\033[0;32m'
  YELLOW=$'\033[1;33m'
  BLUE=$'\033[0;34m'
  BOLD=$'\033[1m'
  NC=$'\033[0m'
else
  RED='' GREEN='' YELLOW='' BLUE='' BOLD='' NC=''
fi

log_info()  { echo -e "${BLUE}[INFO]${NC} $*"; }
log_ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*" >&2; }

usage() {
  cat <<EOF
${BOLD}Cadence Project Installer${NC}

Installs all workspace dependencies, prepares environment files, builds shared
packages, and permanently adds a shell alias for setup.sh.

Usage:
  $(basename "$0") [options]

Options:
  --alias <name>   Alias name to register for setup.sh (default: cadence)
  -h, --help       Show this help message and exit

Examples:
  $(basename "$0")                  Install packages and register 'cadence' alias
  $(basename "$0") --alias mycad    Install packages and register 'mycad' alias

Alias Commands (once installed):
  cadence api
  cadence api app
  cadence app marketing admin
  cadence all
  cadence help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --alias)
      if [[ $# -lt 2 || -z "$2" ]]; then
        log_error "--alias requires a non-empty name."
        exit 1
      fi
      if [[ ! "$2" =~ ^[a-zA-Z0-9_-]+$ ]]; then
        log_error "Invalid alias name '$2'. Use only letters, numbers, '-' or '_'."
        exit 1
      fi
      ALIAS_NAME="$2"
      shift 2
      ;;
    -h|--help|help)
      usage
      exit 0
      ;;
    *)
      log_error "Unknown option: '$1'"
      usage
      exit 1
      ;;
  esac
done

cd "$SCRIPT_DIR"

# ---------------------------------------------------------------------------
# 1. Check prerequisites
# ---------------------------------------------------------------------------
log_info "Checking prerequisites..."

if ! command -v node >/dev/null 2>&1; then
  log_error "Node.js is not installed. Please install Node.js 18+ (24.x recommended) first."
  exit 1
fi
log_ok "Node.js found: $(node -v)"

if ! command -v pnpm >/dev/null 2>&1; then
  log_warn "pnpm not found. Attempting to install/enable pnpm..."
  if command -v corepack >/dev/null 2>&1; then
    corepack enable >/dev/null 2>&1 || true
    corepack prepare pnpm@9.15.4 --activate >/dev/null 2>&1 || true
  fi
  if ! command -v pnpm >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    npm install -g pnpm@9.15.4
  fi
  if ! command -v pnpm >/dev/null 2>&1; then
    log_error "Failed to install pnpm automatically. Please install pnpm v9+ and re-run."
    exit 1
  fi
fi
log_ok "pnpm found: $(pnpm -v)"

if ! command -v docker >/dev/null 2>&1; then
  log_warn "Docker is not installed. You will need Docker + Docker Compose to run the 'api' database."
else
  log_ok "Docker found: $(docker --version)"
fi

# ---------------------------------------------------------------------------
# 2. Install workspace packages & build shared contracts
# ---------------------------------------------------------------------------
log_info "Installing all monorepo packages via pnpm..."
pnpm install
log_ok "All workspace packages installed."

log_info "Building @repo/shared..."
pnpm --filter @repo/shared build
log_ok "@repo/shared built."

# ---------------------------------------------------------------------------
# 3. Initialize local env files if missing
# ---------------------------------------------------------------------------
if [[ ! -f "$SCRIPT_DIR/.env.local" && -f "$SCRIPT_DIR/.env.example" ]]; then
  cp "$SCRIPT_DIR/.env.example" "$SCRIPT_DIR/.env.local"
  log_ok "Created .env.local from .env.example."
fi

if [[ ! -f "$SCRIPT_DIR/apps/api/.env" && -f "$SCRIPT_DIR/apps/api/.env.example" ]]; then
  cp "$SCRIPT_DIR/apps/api/.env.example" "$SCRIPT_DIR/apps/api/.env"
  log_warn "Created apps/api/.env from apps/api/.env.example — remember to fill in DATABASE_URL and secrets."
fi

# ---------------------------------------------------------------------------
# 4. Ensure setup.sh is executable
# ---------------------------------------------------------------------------
if [[ ! -f "$SETUP_SCRIPT" ]]; then
  log_error "Expected setup script at $SETUP_SCRIPT, but it was not found."
  exit 1
fi
chmod +x "$SETUP_SCRIPT"
chmod +x "$SCRIPTS_DIR/install.sh"
log_ok "Marked setup.sh as executable."

# ---------------------------------------------------------------------------
# 5. Permanently register shell alias
# ---------------------------------------------------------------------------
add_or_update_alias_posix() {
  local rc_file="$1"
  local alias_line="alias ${ALIAS_NAME}='${SETUP_SCRIPT}'"
  local marker="# Cadence setup alias"

  mkdir -p "$(dirname "$rc_file")"
  touch "$rc_file"

  if grep -qF "$marker" "$rc_file" 2>/dev/null; then
    # Update existing managed alias line right after marker or matching alias
    local tmp_file
    tmp_file="$(mktemp)"
    awk -v marker="$marker" -v alias_line="$alias_line" '
      $0 == marker { print; next_is_alias=1; next }
      next_is_alias == 1 { print alias_line; next_is_alias=0; next }
      { print }
    ' "$rc_file" > "$tmp_file"
    mv "$tmp_file" "$rc_file"
    log_ok "Updated alias '$ALIAS_NAME' in $rc_file"
  elif grep -qE "^alias[[:space:]]+${ALIAS_NAME}=" "$rc_file" 2>/dev/null; then
    local tmp_file
    tmp_file="$(mktemp)"
    sed -E "s|^alias[[:space:]]+${ALIAS_NAME}=.*|${alias_line}|" "$rc_file" > "$tmp_file"
    mv "$tmp_file" "$rc_file"
    log_ok "Updated existing alias '$ALIAS_NAME' in $rc_file"
  else
    printf "\n%s\n%s\n" "$marker" "$alias_line" >> "$rc_file"
    log_ok "Added alias '$ALIAS_NAME' to $rc_file"
  fi
}

add_or_update_alias_fish() {
  local fish_config="$1"
  local alias_line="alias ${ALIAS_NAME} '${SETUP_SCRIPT}'"
  local marker="# Cadence setup alias"

  mkdir -p "$(dirname "$fish_config")"
  touch "$fish_config"

  if grep -qF "$marker" "$fish_config" 2>/dev/null; then
    local tmp_file
    tmp_file="$(mktemp)"
    awk -v marker="$marker" -v alias_line="$alias_line" '
      $0 == marker { print; next_is_alias=1; next }
      next_is_alias == 1 { print alias_line; next_is_alias=0; next }
      { print }
    ' "$fish_config" > "$tmp_file"
    mv "$tmp_file" "$fish_config"
    log_ok "Updated alias '$ALIAS_NAME' in $fish_config"
  else
    printf "\n%s\n%s\n" "$marker" "$alias_line" >> "$fish_config"
    log_ok "Added alias '$ALIAS_NAME' to $fish_config"
  fi
}

UPDATED_RCS=()
USER_SHELL="$(basename "${SHELL:-bash}")"

if [[ -f "$HOME/.bashrc" || "$USER_SHELL" == "bash" ]]; then
  add_or_update_alias_posix "$HOME/.bashrc"
  UPDATED_RCS+=("$HOME/.bashrc")
fi

if [[ -f "$HOME/.zshrc" || "$USER_SHELL" == "zsh" ]]; then
  add_or_update_alias_posix "$HOME/.zshrc"
  UPDATED_RCS+=("$HOME/.zshrc")
fi

if [[ -f "$HOME/.config/fish/config.fish" || "$USER_SHELL" == "fish" ]]; then
  add_or_update_alias_fish "$HOME/.config/fish/config.fish"
  UPDATED_RCS+=("$HOME/.config/fish/config.fish")
fi

if [[ ${#UPDATED_RCS[@]} -eq 0 ]]; then
  add_or_update_alias_posix "$HOME/.bashrc"
  UPDATED_RCS+=("$HOME/.bashrc")
fi

echo ""
log_ok "${BOLD}Cadence installation complete!${NC}"
echo "To use the '${ALIAS_NAME}' command in your current terminal, run:"
for rc in "${UPDATED_RCS[@]}"; do
  echo "  source $rc"
done
echo ""
echo "Then start any combination of services with:"
echo "  $ALIAS_NAME api app"
echo "  $ALIAS_NAME marketing admin"
echo "  $ALIAS_NAME all"
