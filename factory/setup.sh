#!/usr/bin/env bash
# Brings the local environment to the state of the checked-out branch. Safe to re-run.
# Used by factory/run.py before every issue and by GitHub CI.
set -euo pipefail
cd "$(dirname "$0")/.."
. factory/lib.sh
need node "Node >= 22 (24 recommended, see .nvmrc)"
need pnpm "corepack enable"

step "pnpm install"
pnpm install --frozen-lockfile

# Local settings (git-ignored); created from the example once.
[ -f .env.local ] || cp .env.example .env.local
echo "Ready."
