#!/usr/bin/env bash
# Deploy a specific git ref (branch, tag, or commit SHA) to Fly without touching
# your current working tree. Uses a temporary git worktree + fly deploy --remote-only.
#
# Usage:
#   npm run fly:deploy-ref -- <git-ref>
#   ./scripts/fly-deploy-ref.sh <git-ref>
#
# Examples (rollback):
#   npm run fly:deploy-ref -- main~1
#   npm run fly:deploy-ref -- v0.1.0
#   npm run fly:deploy-ref -- a3b77f7cc7ee393f4b01fd256cbc387850d1aae0
#
# Requires: git, flyctl, FLY_API_TOKEN in the environment.
# App name comes from fly.toml (freebooters-table).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

REF="${1:-}"
if [ -z "$REF" ]; then
  echo "Usage: $0 <git-ref>" >&2
  echo "  Deploy branch, tag, or commit SHA to Fly (temporary worktree; local tree unchanged)." >&2
  exit 1
fi

if [ -z "${FLY_API_TOKEN:-}" ]; then
  echo "error: FLY_API_TOKEN is not set." >&2
  echo "  export FLY_API_TOKEN=…  (or: export FLY_API_TOKEN=\"\$FLY_KEY\" if using the Cursor Cloud secret name)" >&2
  exit 1
fi

if ! command -v flyctl >/dev/null 2>&1 && ! command -v fly >/dev/null 2>&1; then
  echo "error: flyctl not found on PATH" >&2
  exit 1
fi
FLYBIN="$(command -v flyctl 2>/dev/null || command -v fly)"

# Resolve ref (fetch remotes so tags/branches/SHAs from origin are available)
git fetch --quiet origin --tags 2>/dev/null || true
if ! git rev-parse --verify "$REF^{commit}" >/dev/null 2>&1; then
  if git rev-parse --verify "origin/$REF^{commit}" >/dev/null 2>&1; then
    REF="origin/$REF"
  else
    echo "error: cannot resolve git ref: $1" >&2
    exit 1
  fi
fi

SHA="$(git rev-parse --verify "$REF^{commit}")"
SHORT="$(git rev-parse --short "$SHA")"
echo "Deploying $1 ($SHORT) to Fly (remote-only)…"

WORKTREE="$(mktemp -d "${TMPDIR:-/tmp}/fly-deploy-ref.XXXXXX")"
cleanup() {
  git -C "$ROOT" worktree remove --force "$WORKTREE" 2>/dev/null || rm -rf "$WORKTREE"
}
trap cleanup EXIT

git worktree add --detach "$WORKTREE" "$SHA"
(
  cd "$WORKTREE"
  "$FLYBIN" deploy --remote-only
)

echo "Deployed $SHORT to freebooters-table."
