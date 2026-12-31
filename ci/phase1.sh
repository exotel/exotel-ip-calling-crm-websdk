#!/usr/bin/env bash
# Usage: phase1.sh <base>
#
# Runs the tests at the tip of <base> against the code in HEAD, so a pull
# request cannot break existing behaviour and edit the test that says so.
# HEAD must contain <base>. In CI it is the merge commit of the pull request.
# Skipped when a commit carries 'Statements-Change-Agreed: KEY-123'.
set -euo pipefail

BASE=$1
if ! git merge-base --is-ancestor "$BASE" HEAD; then
  echo "::error::This code does not contain the latest $BASE. Merge $BASE into the branch, then run again."
  exit 1
fi

AGREED=$(git log --format=%B "$BASE..HEAD" \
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
  if git cat-file -e "$BASE:$dir" 2>/dev/null; then
    git archive "$BASE" "$dir" | tar -x -C "$WORK"
  fi
done
ln -s "$PWD/node_modules" "$WORK/node_modules"

if ! (cd "$WORK" && npm test); then
  echo "::error::Tests from $BASE fail on this branch's code. Fix the code. If the behaviour change is agreed on the Jira card, add the commit trailer 'Statements-Change-Agreed: KEY-123'."
  exit 1
fi
