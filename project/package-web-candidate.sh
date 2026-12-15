#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
sha=${1:-}
out=${2:-}
[[ "$sha" =~ ^[0-9a-f]{40}$ && -n "$out" && "$(git rev-parse HEAD)" == "$sha" ]]
[[ -z "$(git status --porcelain --untracked-files=no)" ]]
[[ -s dist/index.html && -s LICENSE && -s README.md ]]
# These generated files are kept outside version control. No symlinks or native files in the Web artifact.
[[ -z "$(find dist ! -type f ! -type d -print -quit)" ]]
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?$ ]]
archive="Folia-${version}-web.tar.gz"
mkdir -- "$out"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/Folia-web"
cp -a dist LICENSE README.md "$work/Folia-web"
printf '%s\n' "$sha" >"$work/Folia-web/SOURCE_COMMIT"
printf '%s\n' "$sha" >"$out/SOURCE_COMMIT"
tar -C "$work" --sort=name --owner=0 --group=0 --numeric-owner \
  --mtime="@$(git show -s --format=%ct "$sha")" -cf - Folia-web | gzip -n >"$out/$archive"
(
  cd "$out"
  sha256sum "$archive" SOURCE_COMMIT >SHA256SUMS.txt
  sha256sum --check SHA256SUMS.txt
  test "$(tar -xOf "$archive" Folia-web/SOURCE_COMMIT)" = "$sha"
  test -n "$(tar -xOf "$archive" Folia-web/dist/index.html)"
)
