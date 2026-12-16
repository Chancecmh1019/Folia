#!/usr/bin/env bash
# Engineering evidence only. Do not suppress prompts or modify trust settings.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${GITHUB_REPOSITORY:-}" = Chancecmh1019/Folia
test "${GITHUB_REF:-}" = refs/heads/engineering/macos-download-trust-probe
test "$(uname -s)" = Darwin
file=${1:?verified DMG required}
digest=${2:?expected SHA256 required}
[[ "$digest" =~ ^[a-f0-9]{64}$ ]]
printf '%s  %s\n' "$digest" "$file" | shasum -a 256 --check
spctl --status | grep -Fx 'assessments enabled'
dir="$(mktemp -d "$RUNNER_TEMP/folia-first-open.XXXXXX")"
mount="$dir/mount"
mkdir "$mount"
download="$HOME/Downloads/Folia-Download-Probe.dmg"
application="$HOME/Applications/Folia Independent.app"
test ! -e "$download" && test ! -L "$download"
test ! -e "$application" && test ! -L "$application"
python3 project/macos-fixtures/serve-qualification-dmg.py "$file" 48173 >"$dir/http.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; hdiutil detach "$mount" >/dev/null 2>&1 || true' EXIT
ready=false
for ((i=0; i<12; i++)); do
    if curl -fsS --max-time 1 'http://127.0.0.1:48173/ready' >/dev/null 2>&1; then ready=true; break; fi
    sleep 0.25
done
test "$ready" = true
open -a Safari 'http://127.0.0.1:48173/candidate.dmg'
for ((i=0; i<45; i++)); do
    if [[ -f "$download" && ! -L "$download" ]] && xattr -p com.apple.quarantine "$download" >/dev/null 2>&1; then
        downloaded="$(shasum -a 256 "$download" | awk '{print $1}')"
        if [[ "$downloaded" == "$digest" ]]; then break; fi
    fi
    sleep 1
done
if [[ "${downloaded:-}" != "$digest" ]]; then
    echo 'No complete Safari download with its original quarantine attribute; first-open inconclusive.'
    exit 1
fi
echo 'Safari downloaded exact bytes and macOS attached quarantine provenance.'
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$download"
bundle="$mount/Folia Independent.app"
test -d "$bundle" && test ! -L "$bundle"
mkdir -p "$HOME/Applications"
ditto "$bundle" "$application"
if ! xattr -p com.apple.quarantine "$application" >/dev/null 2>&1; then
    echo 'The copied app did not retain quarantine; cannot test a quarantined app through this path.'
    exit 1
fi
info="$application/Contents/Info.plist"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$info")" = io.github.chancecmh1019.folia
name="$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$info")"
test "$(basename "$name")" = "$name"
codesign --verify --deep --strict "$application"
if output="$(spctl --assess --type execute --verbose=2 "$application" 2>&1)"; then
    printf 'Operating-system execution assessment: %s\n' "$output"
else
    printf 'Operating-system execution assessment rejected: %s\n' "$output"
fi
# LaunchServices, not the executable directly. If a dialog blocks it, report
# that the runner could not confirm first launch; never accept it automatically.
open -a "$application"
for ((i=0; i<20; i++)); do
    if ps -ax -o command= | grep -F -- "$application/Contents/MacOS/$name" | grep -v '[g]rep' >/dev/null; then
        echo 'Expected application executable started via LaunchServices with quarantine present.'
        exit 0
    fi
    sleep 1
done
echo 'Normal LaunchServices startup was not confirmed; no exception or trust change was attempted.'
exit 1
