#!/usr/bin/env bash
# Internal verification only. Never touch a production key or expose the signed test copy.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${GITHUB_REPOSITORY:-}" = Chancecmh1019/Folia
: "${RUNNER_TEMP:?}"
: "${ANDROID_HOME:?}"
# The workflow authorizes an exact checkout; for the controlled Dev PR this
# intentionally differs from GitHub's synthetic PR merge SHA.
: "${EXPECTED_SOURCE:?Workflow must set the immutable source}"
if [[ ! "$EXPECTED_SOURCE" =~ ^[0-9a-f]{40}$ || "$(git rev-parse HEAD)" != "$EXPECTED_SOURCE" ]]; then
    echo 'Android release-test checkout does not match the expected source' >&2
    exit 1
fi

tools="$ANDROID_HOME/build-tools/35.0.0"
apk=native/android/app/build/outputs/apk/release/app-release-unsigned.apk
aab=native/android/app/build/outputs/bundle/release/app-release.aab
version="$(jq -er '.version' package.json)"
if [[ ! -s "$apk" || ! -s "$aab" ]]; then
    echo 'Unsigned APK and AAB from this checkout are required' >&2
    exit 1
fi

report="$("$tools/aapt" dump badging "$apk")"
grep -F "package: name='app.folia.player'" <<< "$report"
grep -F "versionName='$version'" <<< "$report"
grep -F "launchable-activity: name='app.folia.player.LocalPlayerActivity'" <<< "$report"
if grep -Fx 'application-debuggable' <<< "$report"; then exit 1; fi
if "$tools/apksigner" verify "$apk" >/dev/null 2>&1; then
    echo "Expected an unsigned release input; refusing to re-sign" >&2
    exit 1
fi
installed_manifest="$("$tools/aapt" dump xmltree "$apk" AndroidManifest.xml)"
grep -E 'android:icon[^=]*=@0x[1-9a-fA-F][0-9a-fA-F]+' <<< "$installed_manifest"
unzip -tq "$aab"
aab_entries="$(unzip -Z1 "$aab")"
grep -Fx 'BundleConfig.pb' <<< "$aab_entries"
grep -Fx 'base/manifest/AndroidManifest.xml' <<< "$aab_entries"
if grep -E '^META-INF/.*\.(SF|RSA|DSA|EC)$' <<< "$aab_entries"; then exit 1; fi

# Ensure the AAB being retained carries exactly the DEX payload run in the APK.
apk_dex="$(unzip -Z1 "$apk" | grep -E '^classes([0-9]+)?\.dex$' | sort)"
bundle_dex="$(grep -E '^base/dex/classes([0-9]+)?\.dex$' <<< "$aab_entries" | sed 's|^base/dex/||' | sort)"
test -n "$apk_dex" && test "$apk_dex" = "$bundle_dex"
while IFS= read -r dex; do
    test "$(unzip -p "$apk" "$dex" | sha256sum)" = "$(unzip -p "$aab" "base/dex/$dex" | sha256sum)"
done <<< "$apk_dex"

umask 077
keys="$(mktemp -d "$RUNNER_TEMP/folia-key.XXXXXX")"
trap 'rm -f -- "$keys/temporary.jks"; rmdir "$keys"' EXIT
export FOLIA_TEMPORARY_TEST_PASSWORD="$(openssl rand -hex 24)"
keytool -genkeypair -keystore "$keys/temporary.jks" -storetype JKS     -storepass:env FOLIA_TEMPORARY_TEST_PASSWORD -keypass:env FOLIA_TEMPORARY_TEST_PASSWORD     -alias emulator-only -dname "CN=Folia CI Emulator Only" -keyalg RSA -keysize 2048 -validity 2 -noprompt

test_dir="$RUNNER_TEMP/folia-android-release-test"
out="$RUNNER_TEMP/folia-android-release-evidence"
mkdir "$test_dir" "$out"
"$tools/zipalign" -c 4 "$apk"
"$tools/apksigner" sign --ks "$keys/temporary.jks" --ks-key-alias emulator-only     --ks-pass env:FOLIA_TEMPORARY_TEST_PASSWORD --key-pass env:FOLIA_TEMPORARY_TEST_PASSWORD     --out "$test_dir/folia-ephemeral.apk" "$apk"
"$tools/apksigner" verify --print-certs "$test_dir/folia-ephemeral.apk" > "$out/EMULATOR_TEST_SIGNER.txt"
unset FOLIA_TEMPORARY_TEST_PASSWORD
cp "$aab" "$out/Folia-Android-unsigned.aab"
cp "$apk" "$out/Folia-Android-unsigned.apk"
printf '%s\n' "$EXPECTED_SOURCE" > "$out/SOURCE_COMMIT"
printf '%s\n' "$version" > "$out/DISTRIBUTION_VERSION"
printf 'Unsigned APK/AAB; not installable or a public release. The APK is a signing input only. Only a disposable signed copy was installed in the CI emulator.\n' > "$out/SCOPE"
(cd "$out"; sha256sum Folia-Android-unsigned.apk Folia-Android-unsigned.aab SOURCE_COMMIT DISTRIBUTION_VERSION > SHA256SUMS.txt)
