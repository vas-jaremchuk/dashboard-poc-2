#!/usr/bin/env bash
# Puts the code of the previous version (dashboard-poc) into .factory/previous/ as reference for the
# agents. .factory/ is git-ignored, so the old code is never committed, linted, tested or built here.
# Run by factory/run.py before every issue. Safe to re-run. What to reuse: factory/previous.md.
#   PREVIOUS_REPO   local clone of the previous version (default: ../dashboard-poc); "none" turns it off
#   PREVIOUS_REF    commit to use (default: the last commit of the previous version, RD-14)
set -euo pipefail
cd "$(dirname "$0")/.."
. factory/lib.sh
repo=${PREVIOUS_REPO:-../dashboard-poc}
ref=${PREVIOUS_REF:-daca4412aaf20194cf4bb8dbe75ba118b9456c03}
out=.factory/previous

step "previous version ($repo)"
if [ "$repo" = none ]; then
  rm -rf "$out"
  echo "Turned off (PREVIOUS_REPO=none)."
  exit 0
fi
if ! git -C "$repo" cat-file -e "$ref^{commit}" 2>/dev/null; then
  echo "Commit $ref not found in $repo. Set PREVIOUS_REPO in factory/.env to a clone of dashboard-poc," >&2
  echo "or PREVIOUS_REPO=none to work without the previous version." >&2
  exit 1
fi
rm -rf "$out"
mkdir -p "$out"
git -C "$repo" archive "$ref" src | tar -x -C "$out"
echo "Ready: $out/src ($(git -C "$repo" log -1 --format='%h %s' "$ref"))"
