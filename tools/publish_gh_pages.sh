#!/usr/bin/env bash
# Publish the contents of _site/ to the gh-pages branch (GitHub Pages serves it).
set -euo pipefail
git config user.name >/dev/null 2>&1 || git config user.name "github-actions[bot]"
git config user.email >/dev/null 2>&1 || git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
rm -rf /tmp/ghp
git worktree prune
if git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
  git fetch -q origin gh-pages
  git worktree add -q -B gh-pages /tmp/ghp origin/gh-pages
else
  git worktree add -q --detach /tmp/ghp HEAD
  (cd /tmp/ghp && git checkout -q --orphan gh-pages && git rm -rfq . >/dev/null 2>&1 || true)
fi
if [ "${ONLY_TRACK:-0}" = "1" ] && [ -f /tmp/ghp/index.html ]; then
  # Loop updates: replace only the flight data, never the page files,
  # so a newer page published from main is not overwritten by an older run.
  cp _site/track.json /tmp/ghp/track.json
else
  find /tmp/ghp -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  cp -R _site/. /tmp/ghp/
fi
touch /tmp/ghp/.nojekyll
(
  cd /tmp/ghp
  git add -A
  if git diff --cached --quiet; then
    echo "gh-pages already up to date"
  else
    git commit -qm "Publish site and flight track"
    git push -q origin HEAD:gh-pages
    echo "gh-pages updated"
  fi
)
git worktree remove --force /tmp/ghp || true
