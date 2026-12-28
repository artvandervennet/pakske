#!/usr/bin/env bash
set -euo pipefail

# Another name is another copy of the site, with its own checkout, settings, builds and pm2 process.
export PAKSKE_SITE="${PAKSKE_SITE:-pakske}"
APP_DIR="${APP_DIR:-$HOME/$PAKSKE_SITE}"
ENV_FILE="${ENV_FILE:-$HOME/.config/$PAKSKE_SITE.env}"
STATE_DIR="${STATE_DIR:-$HOME/.local/share/$PAKSKE_SITE}"
RELEASE="${RELEASE:-}"
# With a branch, every push to it goes live, and no release does.
BRANCH="${BRANCH:-}"
# With SEED=1, a site without a database starts with the example data.
SEED="${SEED:-}"
KEEP_RELEASES=3
FORCE="${1:-}"

mkdir -p "$STATE_DIR/releases" "$STATE_DIR/node"
cd "$APP_DIR"

# One deploy at a time: a build takes longer than the minute between checks. Every copy of the site
# waits for the same lock, because the Pi has no memory for two builds at once.
mkdir -p "$HOME/.local/share/pakske"
exec 9>"$HOME/.local/share/pakske/deploy.lock"
flock -n 9 || exit 0

# --force: a tag that was moved on GitHub moves here too; --prune-tags: a deleted one goes
git fetch --quiet --force --prune --prune-tags --tags origin
if [ -n "$BRANCH" ]; then
  tag="$BRANCH"
  target="$(git rev-parse --verify "refs/remotes/origin/$BRANCH^{commit}")"
else
  tag="${RELEASE:-$(git tag --list 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)}"
  [ -n "$tag" ] || exit 0
  target="$(git rev-parse --verify "$tag^{commit}")"
fi
live="$(basename "$(readlink "$STATE_DIR/current" 2>/dev/null || echo none)")"
if [ "$FORCE" != "--force" ]; then
  # a release folder is named after its commit, with a suffix when --force rebuilt that commit
  [ "${live%%-*}" = "$target" ] && exit 0
  # a release that failed once fails again: wait for the next one instead of rebuilding every minute
  [ "$(cat "$STATE_DIR/failed" 2>/dev/null)" = "$target" ] && exit 0
fi

# The file is emptied and refilled, not replaced, so pakske-deploy.service goes on writing to the same file.
log="$STATE_DIR/deploy.log"
if [ "$(stat -c %s "$log" 2>/dev/null || echo 0)" -gt 1048576 ]; then
  tail -c 524288 "$log" | tail -n +2 > "$log.keep" && cat "$log.keep" > "$log"
  rm -f "$log.keep"
fi

# shellcheck source=deploy/report.sh
. deploy/report.sh

subject="$(git log -1 --format=%s "$target")"
echo "$(date '+%F %T') Deploying $tag (${target:0:7}): $subject"
fail() {
  echo "$(date '+%F %T') FAILED $tag (${target:0:7}): $1. The site stays on ${live:0:7}."
  echo "$target" > "$STATE_DIR/failed"
  report "$PAKSKE_SITE-deploy" fail "$tag (${target:0:7}, $subject): $1. The site stays on ${live:0:7}."
  exit 1
}

[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "the checkout on the Pi has its own changes"
git checkout --quiet --detach "$target"

# Pakske needs a newer Node than the Pi's own, which the other sites use.
read -r node_version node_sha < deploy/node-version
node_home="$STATE_DIR/node/v$node_version"
if [ ! -x "$node_home/bin/node" ]; then
  echo "Installing Node $node_version"
  tarball="node-v$node_version-linux-arm64.tar.xz"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/$tarball" "https://nodejs.org/dist/v$node_version/$tarball" || fail "could not download Node $node_version"
  echo "$node_sha  $tmp/$tarball" | sha256sum -c --quiet || fail "Node $node_version did not match its checksum"
  mkdir -p "$node_home"
  tar -xJf "$tmp/$tarball" -C "$node_home" --strip-components=1
  rm -rf "$tmp"
fi
ln -sfn "$node_home" "$STATE_DIR/node/current"

# pm2 itself keeps running on the Pi's own Node; only the build and the site use Pakske's
system_path="$PATH"
export PATH="$node_home/bin:$PATH"

# pnpm is installed into Pakske's Node: Node 25+ has no corepack.
pnpm_version="$(node -p "require('./package.json').packageManager.split('@')[1]")"
if [ "$(pnpm --version 2>/dev/null)" != "$pnpm_version" ]; then
  npm install --global --silent "pnpm@$pnpm_version"
fi

pnpm install --frozen-lockfile || fail "pnpm install failed"
pnpm build || fail "the build failed"

data_dir="$(sed -n 's/^NUXT_DATA_DIR=//p' "$ENV_FILE")"
if [ -n "$SEED" ] && [ ! -e "$data_dir/pakske.db" ]; then
  node --no-warnings --env-file="$ENV_FILE" scripts/seed/seed.mjs || fail "the example data could not be made"
fi

# What the server reads from disk besides .output: the same files the Dockerfile copies.
release="$STATE_DIR/releases/$target"
# never write into the release the site is running from
[ -e "$release" ] && release="$release-$(date +%s)"
mkdir -p "$release/server/db"
cp -a .output "$release/.output"
cp -a server/db/migrations "$release/server/db/migrations"
cp -a scripts "$release/scripts"

switch_to() {
  ln -sfn "$1" "$STATE_DIR/current.new"
  mv -Tf "$STATE_DIR/current.new" "$STATE_DIR/current"
  PATH="$system_path" pm2 startOrReload deploy/ecosystem.config.cjs --update-env >/dev/null
}
switch_to "$release"

port="$(sed -n 's/^PORT=//p' "$ENV_FILE")"
for _ in $(seq 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${port:-3030}/api/health"; then
    PATH="$system_path" pm2 save >/dev/null
    rm -f "$STATE_DIR/failed"
    ls -1t "$STATE_DIR/releases" | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
      rm -rf "${STATE_DIR:?}/releases/$old"
    done
    echo "$(date '+%F %T') Deployed $tag (${target:0:7})"
    report "$PAKSKE_SITE-deploy" ok "Deployed $tag (${target:0:7}): $subject"
    exit 0
  fi
  sleep 2
done

if [ -d "$STATE_DIR/releases/$live" ]; then
  switch_to "$STATE_DIR/releases/$live"
fi
fail "the new build did not answer on /api/health within a minute"
