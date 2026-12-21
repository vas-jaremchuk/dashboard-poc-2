# Shared helpers for factory/*.sh (sourced, not run).
need() { command -v "$1" >/dev/null || { echo "Missing: $1 ($2)" >&2; exit 1; }; }
step() { printf '\n== %s\n' "$*"; }
