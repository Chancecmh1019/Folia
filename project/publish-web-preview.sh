#!/usr/bin/env bash
# Publishes a verified web-only prerelease. Never creates or uploads desktop installers.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=Chancecmh1019/Folia
tag=${1:-}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+-web\.preview\.[0-9]+$ ]] || {
  echo 'Usage: bash project/publish-web-preview.sh v0.8.4-web.preview.1' >&2
  exit 2
}
[[ $(git remote get-url origin) == "https://github.com/$repo.git" ]]
[[ -z $(git status --porcelain) ]]
head=$(git rev-parse HEAD)
[[ $(gh api "repos/$repo/git/ref/heads/main" --jq '.object.sha') == "$head" ]]
[[ -z $(git ls-remote --tags origin "refs/tags/$tag") ]]
[[ $(gh run list --repo "$repo" --workflow distribution-checks.yml --branch main --commit "$head" \
  --limit 20 --json conclusion,event --jq '[.[]|select(.event == "push" or .event == "workflow_dispatch")][0].conclusion // empty') == success ]]
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node --test project/distribution.test.cjs
FOLIA_COMMIT_NAME_LOOKUP=off npm run build
preview_url=http://127.0.0.1:4187
npm exec -- vite preview --host 127.0.0.1 --port 4187 --strictPort >/dev/null &
preview_pid=$!
work=$(mktemp -d)
trap 'kill "$preview_pid" 2>/dev/null || true; rm -r -- "$work"' EXIT
for i in {1..15}; do
  if curl --fail --silent "$preview_url/guide/" >/dev/null; then break; fi
  sleep 1
done
FOLIA_SMOKE_URL="$preview_url" node project/browser-smoke.mjs
cp LICENSE "$work/LICENSE"
if [[ -f README.md ]]; then cp README.md "$work/README.md"; fi
tar -C "$work" -cf "$work/Folia-web.tar" LICENSE README.md
tar -C "$(pwd)" -rf "$work/Folia-web.tar" dist
gzip -n "$work/Folia-web.tar"
(cd "$work" && sha256sum Folia-web.tar.gz > SHA256SUMS.txt)
{
  printf '# Folia Web Preview / 網頁預覽版\n\n'
  printf 'Source / 對應原始碼：https://github.com/%s/tree/%s\n\n' "$repo" "$head"
  printf 'Web client build only; no native installers or hosted provider services.\n'
  printf '僅包含網頁前端，不含原生安裝檔或音源後端服務。\n'
} > "$work/release.md"
gh release create "$tag" "$work/Folia-web.tar.gz" "$work/SHA256SUMS.txt" \
  --repo "$repo" --target "$head" --title "Folia Web Preview · $tag" --prerelease --notes-file "$work/release.md"
gh release view "$tag" --repo "$repo" --json url,tagName,isPrerelease,assets
