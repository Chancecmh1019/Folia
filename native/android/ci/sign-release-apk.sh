#!/usr/bin/env bash
# Offline APK signing on the signing-key owner's trusted computer.
# Use only an APK and its SHA-256 from the same verified build receipt.
set -euo pipefail
umask 077

if [[ $# != 6 ]]; then
    echo "Usage: $0 <unsigned.apk> <unsigned-sha256> <keystore> <certificate-sha256> <version> <output-directory>" >&2
    exit 2
fi
apk=$1
apk_sha=${2,,}
keystore=$3
certificate=${4,,}
version=$5
destination=$6
: "${ANDROID_HOME:?Set ANDROID_HOME to the installed Android SDK}"
tools="$ANDROID_HOME/build-tools/35.0.0"
[[ "$apk_sha" =~ ^[0-9a-f]{64}$ && "$certificate" =~ ^[0-9a-f]{64}$ ]]
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
[[ -f "$apk" && ! -L "$apk" && -f "$keystore" && ! -L "$keystore" && -d "$destination" ]]
[[ -t 0 ]] || { echo 'Use a trusted interactive terminal for the keystore prompt.' >&2; exit 1; }
file="Folia-$version-android.apk"
[[ ! -e "$destination/$file" && ! -L "$destination/$file" ]]

# Stage a private copy so the bytes we fingerprint are the bytes we sign.
pending="$(mktemp -d "$destination/.folia-sign.XXXXXX")"
trap 'rm -f -- "$pending/source.apk" "$pending/signed.apk"; rmdir -- "$pending"' EXIT
cp -- "$apk" "$pending/source.apk"
actual="$(openssl dgst -sha256 -r < "$pending/source.apk")"
[[ "${actual%% *}" == "$apk_sha" ]] || { echo 'Unsigned APK checksum mismatch.' >&2; exit 1; }
badging="$("$tools/aapt" dump badging "$pending/source.apk")"
package="$(grep '^package: ' <<< "$badging")"
[[ "$package" == "package: name='io.github.chancecmh1019.folia' "* ]]
[[ " $package " == *" versionName='$version' "* ]]
if grep -Fxq 'application-debuggable' <<< "$badging" || "$tools/apksigner" verify "$pending/source.apk" >/dev/null 2>&1; then
    echo 'Expected an unsigned, non-debug Folia release APK.' >&2
    exit 1
fi
"$tools/zipalign" -c 4 "$pending/source.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias folia-release --v4-signing-enabled false --out "$pending/signed.apk" "$pending/source.apk"
"$tools/zipalign" -c 4 "$pending/signed.apk"
signed="$("$tools/apksigner" verify --print-certs "$pending/signed.apk")"
fingerprints="$(sed -n 's/^Signer #[0-9][0-9]* certificate SHA-256 digest: //p' <<< "$signed")"
[[ "${fingerprints,,}" == "$certificate" ]] || { echo 'Signing certificate mismatch.' >&2; exit 1; }
ln -- "$pending/signed.apk" "$destination/$file"
printf 'Certificate SHA-256: %s\n' "$certificate"
openssl dgst -sha256 "$destination/$file"
