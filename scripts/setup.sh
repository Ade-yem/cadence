#!/usr/bin/env bash
set -euo pipefail

# Cadence one-command development environment launcher.
# Usage: ./scripts/setup.sh [options...] <api|app|marketing|admin|all|down>

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$SCRIPT_DIR"

# Colors (disabled if stdout is not a tty)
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
${BOLD}Cadence Dev Setup & Launcher${NC}

Usage:
  $(basename "$0") [options] <target...>
  cadence [options] <target...>        (when aliased via install.sh)

Targets (specify one or more):
  api           Start PostgreSQL via Docker Compose, then launch the NestJS API
  app           Launch the main operational web app (@repo/app)
  marketing     Launch the marketing website (marketing)
  admin         Launch the admin web app (@repo/admin)
  all           Launch all of the above (api, app, marketing, admin)
  down          Stop all running Cadence processes and Docker Compose services
  help          Show this help message and exit

Options:
  -h, --help    Show this help message and exit

Behavior:
  - Checks for missing node_modules, @repo/shared build, or .env files and
    automatically sets them up before launching.
  - Skips any target whose server is already running.
  - Opens each server in a separate OS terminal window (override with \$TERMINAL).

Alias Setup:
  Run ./scripts/install.sh once to register the permanent 'cadence' alias (or pass
  --alias <name> to use a custom command name).

Examples:
  ./scripts/$(basename "$0") api
  ./scripts/$(basename "$0") api app
  ./scripts/$(basename "$0") app marketing admin
  ./scripts/$(basename "$0") all
  ./scripts/$(basename "$0") down
  ./scripts/$(basename "$0") help

Alias Examples (after running ./scripts/install.sh):
  cadence api
  cadence api app
  cadence app marketing admin
  cadence all
  cadence down
  cadence help
EOF
}

# Parse arguments
TARGETS=()
DO_DOWN=0
if [[ $# -eq 0 ]]; then
  usage
  exit 1
fi

add_target() {
  local t="$1"
  local existing
  for existing in "${TARGETS[@]:-}"; do
    if [[ "$existing" == "$t" ]]; then
      return 0
    fi
  done
  TARGETS+=("$t")
}

for arg in "$@"; do
  case "$arg" in
    -h|--help|help)
      usage
      exit 0
      ;;
    down)
      DO_DOWN=1
      ;;
    api|app|marketing|admin)
      add_target "$arg"
      ;;
    all)
      add_target "api"
      add_target "app"
      add_target "marketing"
      add_target "admin"
      ;;
    *)
      log_error "Unknown option or target: '$arg'"
      echo ""
      usage
      exit 1
      ;;
  esac
done

if [[ $DO_DOWN -eq 0 && ${#TARGETS[@]} -eq 0 ]]; then
  log_error "No valid targets specified."
  usage
  exit 1
fi

# ---------------------------------------------------------------------------
# 1. Verify prerequisites & repair project setup if needed
# ---------------------------------------------------------------------------
ensure_project_setup() {
  if ! command -v node >/dev/null 2>&1; then
    log_error "Node.js is not installed. Please install Node.js 18+ (24.x recommended) and try again."
    exit 1
  fi

  if ! command -v pnpm >/dev/null 2>&1; then
    log_warn "pnpm is not installed. Attempting to enable via corepack..."
    if command -v corepack >/dev/null 2>&1; then
      corepack enable >/dev/null 2>&1 || true
    fi
    if ! command -v pnpm >/dev/null 2>&1; then
      log_error "pnpm is required but could not be enabled. Install it with: npm install -g pnpm"
      exit 1
    fi
  fi

  local needs_install=0
  local required_dirs=(
    "node_modules"
    "packages/shared/node_modules"
    "packages/ui/node_modules"
    "apps/api/node_modules"
    "apps/app/node_modules"
    "apps/marketing/node_modules"
    "apps/admin/node_modules"
  )

  for dir in "${required_dirs[@]}"; do
    if [[ ! -d "$SCRIPT_DIR/$dir" ]]; then
      log_warn "Missing $dir"
      needs_install=1
    fi
  done

  if [[ $needs_install -eq 1 ]]; then
    log_info "Dependencies are missing. Running 'pnpm install'..."
    pnpm install
    log_ok "Dependencies installed."
  fi

  if [[ ! -d "$SCRIPT_DIR/packages/shared/dist" ]]; then
    log_info "Building @repo/shared (missing dist/)..."
    pnpm --filter @repo/shared build
    log_ok "@repo/shared built."
  fi

  if [[ ! -f "$SCRIPT_DIR/.env.local" && -f "$SCRIPT_DIR/.env.example" ]]; then
    cp "$SCRIPT_DIR/.env.example" "$SCRIPT_DIR/.env.local"
    log_warn "Created .env.local from .env.example — review values if needed."
  fi

  if [[ ! -f "$SCRIPT_DIR/apps/api/.env" && -f "$SCRIPT_DIR/apps/api/.env.example" ]]; then
    cp "$SCRIPT_DIR/apps/api/.env.example" "$SCRIPT_DIR/apps/api/.env"
    log_warn "Created apps/api/.env from apps/api/.env.example — ensure DATABASE_URL and secrets are configured."
  fi
}

# ---------------------------------------------------------------------------
# 2. Docker Compose DB setup for `api`
# ---------------------------------------------------------------------------
get_compose_cmd() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    echo "docker compose"
  elif command -v docker-compose >/dev/null 2>&1; then
    echo "docker-compose"
  else
    echo ""
  fi
}

setup_database() {
  local compose_cmd
  compose_cmd="$(get_compose_cmd)"
  if [[ -z "$compose_cmd" ]]; then
    log_error "Docker Compose is not available. Please install Docker and Docker Compose."
    exit 1
  fi

  if ! docker info >/dev/null 2>&1; then
    log_error "Docker daemon is not running. Start Docker and try again."
    exit 1
  fi

  log_info "Starting database via Docker Compose..."
  $compose_cmd -f "$SCRIPT_DIR/docker-compose.yml" up -d

  log_info "Waiting for PostgreSQL to become ready..."
  local retries=30
  local ready=0
  for ((i = 1; i <= retries; i++)); do
    if $compose_cmd -f "$SCRIPT_DIR/docker-compose.yml" exec -T db pg_isready -U postgres >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done

  if [[ $ready -eq 1 ]]; then
    log_ok "PostgreSQL is ready."
    local app_pass="${CADENCE_APP_DB_PASSWORD:-cadence_app_dev_password}"
    local escaped_pass="${app_pass//\'/\'\'}"
    $compose_cmd -f "$SCRIPT_DIR/docker-compose.yml" exec -T db psql -U postgres -d tallybakery -c "
      DO \$\$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cadence_app') THEN
          EXECUTE 'CREATE ROLE cadence_app WITH LOGIN PASSWORD ''${escaped_pass}'' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS';
        END IF;
      END \$\$;
    " >/dev/null 2>&1 || true
  else
    log_warn "Timed out waiting for pg_isready; proceeding to start API anyway."
  fi
}

# ---------------------------------------------------------------------------
# 3. Check if a target server is already running
# ---------------------------------------------------------------------------
is_port_listening() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn 2>/dev/null | grep -qE "[:.]${port}[[:space:]]"
    return $?
  elif command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$port" -sTCP:LISTEN -P -n >/dev/null 2>&1
    return $?
  fi
  return 1
}

get_api_port() {
  local port="3000"
  if [[ -f "$SCRIPT_DIR/apps/api/.env" ]]; then
    local env_port
    env_port="$(grep -E '^PORT=' "$SCRIPT_DIR/apps/api/.env" | tail -n1 | cut -d'=' -f2- | tr -d '[:space:]"'\''')" || true
    if [[ -n "$env_port" && "$env_port" =~ ^[0-9]+$ ]]; then
      port="$env_port"
    fi
  fi
  echo "$port"
}

# Checks /proc/<pid>/cwd for running node/vite/nest processes inside apps/<target>
# and falls back to matching pnpm filter commands.
is_target_running() {
  local target="$1"
  local app_dir="$SCRIPT_DIR/apps/$target"

  # Check if any process has its working directory inside apps/<target> running vite or nest
  if [[ -d /proc ]]; then
    local pid cwd cmd
    for pid in $(pgrep -f "(vite|nest)" 2>/dev/null || true); do
      [[ "$pid" == "$$" ]] && continue
      cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
      if [[ "$cwd" == "$app_dir" || "$cwd" == "$app_dir/"* ]]; then
        return 0
      fi
    done
  fi

  # Check pnpm dev process cmdline for this target
  if pgrep -f "pnpm.*dev:${target}" >/dev/null 2>&1; then
    return 0
  fi

  # Extra port check for API
  if [[ "$target" == "api" ]]; then
    local api_port
    api_port="$(get_api_port)"
    if is_port_listening "$api_port"; then
      return 0
    fi
  fi

  return 1
}

# ---------------------------------------------------------------------------
# 4. Terminal detection & launching
# ---------------------------------------------------------------------------
detect_terminal() {
  # Honor $TERMINAL if set and available
  if [[ -n "${TERMINAL:-}" ]] && command -v "$TERMINAL" >/dev/null 2>&1; then
    basename "$TERMINAL"
    return 0
  fi

  local candidates=(
    ptyxis
    gnome-terminal
    konsole
    xfce4-terminal
    kitty
    alacritty
    wezterm
    foot
    tilix
    terminator
    mate-terminal
    lxterminal
    urxvt
    xterm
    x-terminal-emulator
  )

  local term
  for term in "${candidates[@]}"; do
    if command -v "$term" >/dev/null 2>&1; then
      echo "$term"
      return 0
    fi
  done

  # Fallback for headless/terminal multiplexer sessions
  if [[ -n "${TMUX:-}" ]] && command -v tmux >/dev/null 2>&1; then
    echo "tmux"
    return 0
  fi

  echo ""
  return 1
}

launch_in_terminal() {
  local terminal="$1"
  local title="$2"
  local run_cmd="$3"
  local shell_cmd="cd '$SCRIPT_DIR' && echo -e '\033[1;34m=== $title ===\033[0m' && $run_cmd; echo ''; echo 'Process exited. Press Enter or close this window.'; exec bash"

  case "$terminal" in
    ptyxis)
      ptyxis --title="$title" --working-directory="$SCRIPT_DIR" --new-window -- bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    gnome-terminal)
      gnome-terminal --title="$title" -- bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    konsole)
      konsole -p "tabtitle=$title" -e bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    xfce4-terminal)
      xfce4-terminal --title="$title" --command="bash -c \"$shell_cmd\"" >/dev/null 2>&1 &
      ;;
    kitty)
      kitty --title "$title" bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    alacritty)
      alacritty --title "$title" -e bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    wezterm)
      wezterm start --cwd "$SCRIPT_DIR" -- bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    foot)
      foot --title="$title" bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    tilix)
      tilix -t "$title" -e "bash -c \"$shell_cmd\"" >/dev/null 2>&1 &
      ;;
    terminator)
      terminator -T "$title" -e "bash -c \"$shell_cmd\"" >/dev/null 2>&1 &
      ;;
    mate-terminal)
      mate-terminal --title="$title" -e "bash -c \"$shell_cmd\"" >/dev/null 2>&1 &
      ;;
    lxterminal)
      lxterminal --title="$title" -e "bash -c \"$shell_cmd\"" >/dev/null 2>&1 &
      ;;
    urxvt|xterm|x-terminal-emulator)
      "$terminal" -T "$title" -e bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
    tmux)
      tmux new-window -n "$title" "bash -c \"$shell_cmd\""
      ;;
    *)
      # Generic fallback for custom $TERMINAL
      "$terminal" -e bash -c "$shell_cmd" >/dev/null 2>&1 &
      ;;
  esac
}

# ---------------------------------------------------------------------------
# Shutdown helper (`down`)
# ---------------------------------------------------------------------------
stop_target_processes() {
  local target="$1"
  local app_dir="$SCRIPT_DIR/apps/$target"
  local pids=()

  if [[ -d /proc ]]; then
    local pid cwd
    for pid in $(pgrep -f "(vite|nest|node)" 2>/dev/null || true); do
      [[ "$pid" == "$$" || "$pid" == "$PPID" ]] && continue
      cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
      if [[ "$cwd" == "$app_dir" || "$cwd" == "$app_dir/"* ]]; then
        pids+=("$pid")
      fi
    done
  fi

  local pnpm_pid
  for pnpm_pid in $(pgrep -f "pnpm.*dev:${target}" 2>/dev/null || true); do
    [[ "$pnpm_pid" == "$$" || "$pnpm_pid" == "$PPID" ]] && continue
    pids+=("$pnpm_pid")
  done

  if [[ ${#pids[@]} -eq 0 ]]; then
    log_info "No running processes found for $target."
    return 0
  fi

  # Deduplicate PIDs
  local unique_pids=()
  local seen=" "
  local p
  for p in "${pids[@]}"; do
    if [[ "$seen" != *" $p "* ]]; then
      seen+="$p "
      unique_pids+=("$p")
    fi
  done

  log_info "Stopping $target processes: ${unique_pids[*]}"
  kill -TERM "${unique_pids[@]}" 2>/dev/null || true

  local i still_alive
  for ((i = 0; i < 10; i++)); do
    still_alive=()
    for p in "${unique_pids[@]}"; do
      if kill -0 "$p" 2>/dev/null; then
        still_alive+=("$p")
      fi
    done
    if [[ ${#still_alive[@]} -eq 0 ]]; then
      break
    fi
    sleep 0.3
  done

  if [[ ${#still_alive[@]} -gt 0 ]]; then
    log_warn "Force-stopping remaining $target processes: ${still_alive[*]}"
    kill -KILL "${still_alive[@]}" 2>/dev/null || true
  fi

  log_ok "Stopped $target."
}

shutdown_all() {
  log_info "Shutting down Cadence processes..."
  local target
  for target in api app marketing admin; do
    stop_target_processes "$target"
  done

  local compose_cmd
  compose_cmd="$(get_compose_cmd)"
  if [[ -n "$compose_cmd" && -f "$SCRIPT_DIR/docker-compose.yml" ]]; then
    if docker info >/dev/null 2>&1; then
      log_info "Stopping Docker Compose services..."
      $compose_cmd -f "$SCRIPT_DIR/docker-compose.yml" down
      log_ok "Docker Compose services stopped."
    else
      log_warn "Docker daemon is not running — skipping Docker Compose shutdown."
    fi
  else
    log_warn "Docker Compose or docker-compose.yml not found — skipping Docker shutdown."
  fi

  log_ok "Cadence shutdown complete."
}

# ---------------------------------------------------------------------------
# Main execution
# ---------------------------------------------------------------------------
if [[ $DO_DOWN -eq 1 ]]; then
  shutdown_all
  exit 0
fi

ensure_project_setup

TERMINAL_BIN="$(detect_terminal || true)"
if [[ -z "$TERMINAL_BIN" ]]; then
  log_error "No supported terminal emulator found on this OS."
  log_error "Install one (e.g. gnome-terminal, konsole, xfce4-terminal, kitty, alacritty, xterm) or set \$TERMINAL."
  exit 1
fi

log_info "Using terminal: $TERMINAL_BIN"

for target in "${TARGETS[@]}"; do
  if [[ "$target" == "api" ]]; then
    setup_database
  fi

  if is_target_running "$target"; then
    log_warn "$target is already running — skipping."
    continue
  fi

  case "$target" in
    api)
      log_info "Launching API server in a new $TERMINAL_BIN instance..."
      launch_in_terminal "$TERMINAL_BIN" "Cadence API" "pnpm run dev:api"
      ;;
    app)
      log_info "Launching main app in a new $TERMINAL_BIN instance..."
      launch_in_terminal "$TERMINAL_BIN" "Cadence App" "pnpm run dev:app"
      ;;
    marketing)
      log_info "Launching marketing site in a new $TERMINAL_BIN instance..."
      launch_in_terminal "$TERMINAL_BIN" "Cadence Marketing" "pnpm run dev:marketing"
      ;;
    admin)
      log_info "Launching admin app in a new $TERMINAL_BIN instance..."
      launch_in_terminal "$TERMINAL_BIN" "Cadence Admin" "pnpm run dev:admin"
      ;;
  esac
  log_ok "Started $target."
done
