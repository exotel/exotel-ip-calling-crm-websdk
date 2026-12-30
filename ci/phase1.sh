#!/usr/bin/env bash
# Usage: phase1.sh <base>
#
# Runs the base branch's own tests against this branch's code, so a pull
# request cannot break existing behaviour and edit the test that says so.
# Skipped when a commit carries 'Statements-Change-Agreed: KEY-123'.
set -euo pipefail

BASE=$1
MERGE_BASE=$(git merge-base "$BASE" HEAD) || {
  echo "::error::No common commit between $BASE and HEAD, so the existing tests cannot run."
  exit 1
}

AGREED=$(git log --format=%B "$MERGE_BASE..HEAD" \
  | sed -nE 's/^Statements-Change-Agreed:[[:space:]]*([A-Z][A-Z0-9]+-[0-9]+)[[:space:]]*$/\1/p' | head -n 1)
if [ -n "$AGREED" ]; then
  echo "::warning::Phase 1 skipped: Statements-Change-Agreed: $AGREED. Reviewer: check for 'agreed' on $AGREED."
  exit 0
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git archive HEAD | tar -x -C "$WORK"
rm -rf "$WORK/test" "$WORK/tests"
for dir in test tests; do
  if git cat-file -e "$MERGE_BASE:$dir" 2>/dev/null; then
    git archive "$MERGE_BASE" "$dir" | tar -x -C "$WORK"
  fi
done
ln -s "$PWD/node_modules" "$WORK/node_modules"

if ! (cd "$WORK" && npm test); then
  echo "::error::Tests from $BASE fail on this branch's code. Fix the code. If the behaviour change is agreed on the Jira card, add the commit trailer 'Statements-Change-Agreed: KEY-123'."
  exit 1
fi
