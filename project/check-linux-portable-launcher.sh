#!/usr/bin/env bash
# Exercise the packaged desktop-entry template using a disposable executable.
# No install, database, publishing, upstream download, or real Electron launch.
set -euo pipefail
[[ "$(uname -s)" == Linux ]]
command -v gio >/dev/null
command -v desktop-file-validate >/dev/null
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
export HOME="$temp/home" XDG_CONFIG_HOME="$temp/config" XDG_DATA_HOME="$temp/data"
export XDG_CACHE_HOME="$temp/cache" XDG_STATE_HOME="$temp/state"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME/applications" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
app="$temp/Folia Independent/chancecmh1019-folia"
icon="$temp/Folia Independent/icon.png"
mkdir -p "$(dirname "$app")"
cp "$repo/build/icon.png" "$icon"
export FOLIA_LAUNCHER_RECEIPT="$temp/launched"
cat >"$app" <<'STUB'
#!/bin/sh
set -eu
printf '%s\n%s\n' "$0" "$#" >"$FOLIA_LAUNCHER_RECEIPT".tmp
mv -- "$FOLIA_LAUNCHER_RECEIPT.tmp" "$FOLIA_LAUNCHER_RECEIPT"
STUB
chmod +x "$app"
baseline="$XDG_DATA_HOME/applications/folia-major.desktop"
printf 'original launcher fixture\n' >"$baseline"
launcher="$XDG_DATA_HOME/applications/chancecmh1019-folia.desktop"
sed -e "s|__APP_PATH__|\"$app\"|" -e "s|__ICON_PATH__|$icon|" \
    "$repo/packaging/linux/chancecmh1019-folia.desktop" >"$launcher"
desktop-file-validate "$launcher"
gio launch "$launcher"
for i in {1..30}; do
  if [[ -s "$FOLIA_LAUNCHER_RECEIPT" ]]; then break; fi
  sleep 0.1
done
printf '%s\n0\n' "$app" | cmp - "$FOLIA_LAUNCHER_RECEIPT"
printf 'original launcher fixture\n' | cmp - "$baseline"
echo 'PASS Linux launcher: path with spaces, no unintended arguments, original launcher unchanged'
