#!/usr/bin/env bash
# Decide whether Netlify should build this commit.
# Exit 0 skips the build. Exit 1 runs it.
# Any other exit code fails the deploy before npm starts, which is what kept
# production on the November site. This script therefore always ends in 0 or 1.
set +e

paths=(
  src
  public
  index.html
  package.json
  package-lock.json
  vite.config.ts
  tsconfig.json
  tsconfig.app.json
  tsconfig.node.json
  tailwind.config.js
  netlify.toml
  scripts/verify-pwa.mjs
  scripts/netlify-ignore.sh
  views
)

# Netlify sometimes sets both refs to the commit being built (especially after
# "Failed to fetch cache"). Those two SHAs matching is not evidence that
# production already has this site, so build.
if [ -z "${CACHED_COMMIT_REF}" ] || [ -z "${COMMIT_REF}" ]; then
  exit 1
fi
cached="$(git rev-parse --verify "${CACHED_COMMIT_REF}^{commit}" 2>/dev/null)"
commit="$(git rev-parse --verify "${COMMIT_REF}^{commit}" 2>/dev/null)"
if [ -z "$cached" ] || [ -z "$commit" ] || [ "$cached" = "$commit" ]; then
  exit 1
fi

if ! git cat-file -e "${CACHED_COMMIT_REF}^{commit}" >/dev/null 2>&1; then
  # Bound the fetch. A hung remote must still end in "build", never a stuck deploy.
  GIT_TERMINAL_PROMPT=0 git fetch --depth=200 origin "$CACHED_COMMIT_REF" >/dev/null 2>&1 &
  fetch_pid=$!
  waited=0
  while kill -0 "$fetch_pid" 2>/dev/null; do
    if [ "$waited" -ge 12 ]; then
      kill "$fetch_pid" 2>/dev/null
      break
    fi
    sleep 1
    waited=$((waited + 1))
  done
  wait "$fetch_pid" 2>/dev/null
fi

git diff --quiet "$CACHED_COMMIT_REF" "$COMMIT_REF" -- "${paths[@]}"
if [ $? -eq 0 ]; then
  exit 0
fi
exit 1
