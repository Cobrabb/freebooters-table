#!/usr/bin/env bash
# Merge a GitHub PR with gh. If the merge lands on main, deploy main to Fly.
# If merge fails or the PR base is not main, do not deploy.
#
# Usage:
#   npm run fly:merge-and-deploy -- <pr-number>
#   ./scripts/fly-merge-and-deploy.sh <pr-number>
#
# Requires: gh, git, flyctl, FLY_API_TOKEN; authenticated gh (gh auth status).
# Never run this without Jacob's explicit OK to merge.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PR="${1:-}"
if [ -z "$PR" ] || ! [[ "$PR" =~ ^[0-9]+$ ]]; then
  echo "Usage: $0 <pr-number>" >&2
  exit 1
fi

if [ -z "${FLY_API_TOKEN:-}" ]; then
  echo "error: FLY_API_TOKEN is not set." >&2
  echo "  export FLY_API_TOKEN=…  (or: export FLY_API_TOKEN=\"\$FLY_KEY\" if using the Cursor Cloud secret name)" >&2
  exit 1
fi

if ! command -v gh >/dev/null 2>&1; then
  echo "error: gh not found on PATH" >&2
  exit 1
fi
if ! command -v flyctl >/dev/null 2>&1 && ! command -v fly >/dev/null 2>&1; then
  echo "error: flyctl not found on PATH" >&2
  exit 1
fi
FLYBIN="$(command -v flyctl 2>/dev/null || command -v fly)"

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
BASE="$(gh pr view "$PR" --repo "$REPO" --json baseRefName -q .baseRefName)"
STATE="$(gh pr view "$PR" --repo "$REPO" --json state -q .state)"
MERGEABLE="$(gh pr view "$PR" --repo "$REPO" --json mergeable -q .mergeable)"

if [ "$STATE" != "OPEN" ]; then
  echo "error: PR #$PR is not open (state=$STATE). Not deploying." >&2
  exit 1
fi

if [ "$BASE" != "main" ]; then
  echo "error: PR #$PR base is '$BASE', not main. Refusing to merge/deploy." >&2
  exit 1
fi

if [ "$MERGEABLE" != "MERGEABLE" ]; then
  echo "error: PR #$PR is not mergeable (mergeable=$MERGEABLE). Not deploying." >&2
  exit 1
fi

echo "Merging PR #$PR into main…"
gh pr merge "$PR" --repo "$REPO" --merge --delete-branch=false

# Confirm it landed on main
MERGED_STATE="$(gh pr view "$PR" --repo "$REPO" --json state -q .state)"
if [ "$MERGED_STATE" != "MERGED" ]; then
  echo "error: PR #$PR did not merge (state=$MERGED_STATE). Not deploying." >&2
  exit 1
fi

echo "PR #$PR merged to main. Deploying main…"
git fetch origin main
"$ROOT/scripts/fly-deploy-ref.sh" origin/main
