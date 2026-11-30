#!/usr/bin/env bash
# Makes a release: writes what changed to CHANGELOG.md, tags main with the next version and
# puts a release page on GitHub that says the same. The Pi deploys the newest release within
# a few minutes (deploy/deploy.sh); nothing else goes live.
#
#   deploy/release.sh patch    v1.2.3 to v1.2.4: fixes
#   deploy/release.sh minor    v1.2.3 to v1.3.0: something new
#   deploy/release.sh major    v1.2.3 to v2.0.0: a change in how the site is used
#   deploy/release.sh v1.0.0   exactly that version, for the first release
#
# Run it from the main branch, with everything committed and pushed. It puts the release on
# top of CHANGELOG.md, a line per commit since the last release, and asks before it goes on:
# change the wording in the file first if you like. What the file says when you answer is
# what the release page says. The changelog is committed and pushed to main as
# "chore: release v1.2.4", and that commit gets the tag.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

want="${1:-}"
if [ -z "$want" ]; then sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 1; fi

# a release is exactly what is on GitHub's main
[ "$(git branch --show-current)" = main ] || { echo "Releases are made from main."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "There are changes that aren't committed."; exit 1; }
git fetch --quiet --tags origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main here is not main on GitHub: push or pull first."; exit 1; }

# only tags that deploy.sh deploys count: vMAJOR.MINOR.PATCH and nothing after it
last="$(git tag --list 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)"
if [[ "$want" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  next="$want"
elif [ -z "$last" ]; then
  echo "There is no release yet: name the first version, as in deploy/release.sh v1.0.0"; exit 1
else
  IFS=. read -r major minor patch <<< "${last#v}"
  case "$want" in
    major) next="v$((major + 1)).0.0" ;;
    minor) next="v$major.$((minor + 1)).0" ;;
    patch) next="v$major.$minor.$((patch + 1))" ;;
    *) echo "Unknown: $want. Give patch, minor, major or a version such as v1.0.0."; exit 1 ;;
  esac
fi
if git rev-parse --quiet --verify "refs/tags/$next" > /dev/null; then echo "$next exists already."; exit 1; fi
# the Pi deploys the highest version, so a lower one would never go live
if [ -n "$last" ] && [ "$(printf '%s\n' "$last" "$next" | sort -V | tail -n 1)" != "$next" ]; then
  echo "$next is not higher than $last."; exit 1
fi

if [ -n "$last" ]; then
  [ "$(git rev-list --count "$last..HEAD")" -gt 0 ] || { echo "Nothing new since $last."; exit 1; }
  changes="$(git log --reverse --no-merges --format='- %s' "$last..HEAD")"
  compare="All changes: $(gh repo view --json url --jq .url)/compare/$last...$next"
else
  changes="The first release."
  compare=""
fi

# The changelog: the release goes on top, above the one before it. Until the answer below is
# yes nothing is committed, and whatever stops the script puts the file back as it was.
restore() {
  if git cat-file -e HEAD:CHANGELOG.md 2> /dev/null; then git checkout --quiet -- CHANGELOG.md; else rm -f CHANGELOG.md; fi
  rm -f CHANGELOG.md.new
}
trap restore EXIT
version="${next#v}"
section="## $version — $(date +%F)"$'\n\n'"$changes"
if [ -f CHANGELOG.md ]; then
  SECTION="$section" awk '
    !placed && /^## / { print ENVIRON["SECTION"] "\n"; placed = 1 }
    { print }
    END { if (!placed) print "\n" ENVIRON["SECTION"] }
  ' CHANGELOG.md > CHANGELOG.md.new
  mv CHANGELOG.md.new CHANGELOG.md
else
  printf '# Changelog\n\n%s\n' "$section" > CHANGELOG.md
fi

echo "$next${last:+, after $last}, now on top of CHANGELOG.md:"
echo "$changes"
read -r -p "Release $next? Change the wording in CHANGELOG.md first if you like. [y/N] " answer
[ "$answer" = y ] || { echo "Nothing was tagged."; exit 1; }

# what the file says about this release now: from its heading to the next one
notes="$(awk -v version="$version" '
  index($0, "## " version " ") == 1 { on = 1; next }
  on && /^## / { exit }
  on && (started || NF) { started = 1; print }
' CHANGELOG.md)"
[ -n "$notes" ] || { echo "CHANGELOG.md says nothing about $version. Nothing was tagged."; exit 1; }
if [ -n "$compare" ]; then notes="$notes"$'\n\n'"$compare"; fi

git add CHANGELOG.md
git commit --quiet --message "chore: release $next"
trap - EXIT
if ! git push --quiet origin main; then
  # take the changelog's commit back, so main here is main on GitHub again
  git reset --quiet --hard HEAD~1
  echo "GitHub didn't take the push to main. Nothing was tagged."; exit 1
fi
git tag --annotate "$next" --message "$next"
git push --quiet origin "refs/tags/$next"
gh release create "$next" --verify-tag --title "$next" --notes "$notes"
echo "Released $next. The Pi deploys it within a few minutes."
