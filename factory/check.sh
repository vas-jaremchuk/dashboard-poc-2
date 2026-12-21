#!/usr/bin/env bash
# The checks every factory task must pass (also run by GitHub CI).
#   factory/check.sh            all checks
#   factory/check.sh lint|types|test|build
set -euo pipefail
cd "$(dirname "$0")/.."
. factory/lib.sh
what=${1:-all}
export NEXT_TELEMETRY_DISABLED=1

check_lint()  { step "lint (Biome)";        pnpm run lint; }
check_types() { step "typecheck";           pnpm run typecheck; }
check_test()  { step "unit tests (Vitest)"; pnpm run test; }
check_build() { step "build (next build)";  pnpm run build; }

case "$what" in
  all) check_lint; check_types; check_test; check_build ;;
  lint) check_lint ;; types) check_types ;; test) check_test ;; build) check_build ;;
  *) echo "usage: $0 [all|lint|types|test|build]" >&2; exit 2 ;;
esac
echo
echo "All checks passed."
