#!/usr/bin/env bash
# Build the app and publish it to the gh-pages branch.
#
# GitHub Actions is unavailable on this account (billing lock), so the site is
# built locally and pushed as files. GitHub Pages serves a branch directly and
# needs no Actions minutes for that.
#
#   npm run deploy
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE="${PAGES_REMOTE:-fork}"
INDEX="$(mktemp -t paygate-pages-index)"

cd "$ROOT"

echo "Building…"
npm --prefix app run build

touch app/dist/.nojekyll

echo "Writing the gh-pages tree…"
rm -f "$INDEX"
GIT_INDEX_FILE="$INDEX" git --work-tree=app/dist add -A .
TREE="$(GIT_INDEX_FILE="$INDEX" git write-tree)"
rm -f "$INDEX"

COMMIT="$(git commit-tree "$TREE" -m "deploy: built demo site ($(date -u +%Y-%m-%dT%H:%M:%SZ))")"
git update-ref refs/heads/gh-pages "$COMMIT"
git push -f "$REMOTE" gh-pages

echo
echo "Published. Asking GitHub to rebuild Pages…"
gh api -X POST "repos/$(gh repo view "$REMOTE" --json nameWithOwner --jq .nameWithOwner 2>/dev/null || echo Abdol164/Paygate-Fork)/pages/builds" >/dev/null 2>&1 || true
echo "https://abdol164.github.io/Paygate-Fork/"
