#!/usr/bin/env bash
# Starts a fresh Android virtual device; never uses a connected phone.
set -euo pipefail
: "${RUNNER_TEMP:?Run only on the isolated CI runner}"
apk=${1:?APK path required}
package=${2:-io.github.chancecmh1019.folia.dev}
case "$package" in
    io.github.chancecmh1019.folia|io.github.chancecmh1019.folia.dev) ;;
    *) echo "Refusing an unexpected application ID" >&2; exit 1 ;;
esac
mode=${3:-adb-fixture}
case "$mode" in
    adb-fixture) ;;
    stock-ui-fixture)
        test "$package" = io.github.chancecmh1019.folia
        test "${GITHUB_REF:-}" = refs/heads/engineering/android-stock-installer
        test "$apk" = "$RUNNER_TEMP/folia-android-release-test/folia-ephemeral.apk"
        ;;
    *) echo "Unexpected Android qualification mode" >&2; exit 1 ;;
esac
test -f "$apk"
test -c /dev/kvm
sudo chown "$(id -u):$(id -g)" /dev/kvm
export ANDROID_SERIAL=emulator-5564
export ANDROID_AVD_HOME="$RUNNER_TEMP/folia-avd"
mkdir -p "$ANDROID_AVD_HOME"
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
image='system-images;android-35;google_apis;x86_64'
"$tools/sdkmanager" --install emulator platform-tools "$image"
printf 'no\n' | "$tools/avdmanager" create avd --name folia-smoke --package "$image" --device pixel_6
export PATH="$ANDROID_HOME/platform-tools:$PATH"
adb start-server
"$ANDROID_HOME/emulator/emulator" -avd folia-smoke -port 5564 -no-window -no-boot-anim -no-snapshot -no-audio -gpu swiftshader_indirect >"$RUNNER_TEMP/folia-emulator.log" 2>&1 &
emulator_pid=$!
cleanup() {
    code=$?
    if (( code != 0 )); then
        tail -n 60 "$RUNNER_TEMP/folia-emulator.log" >&2 || true
        timeout 10 adb logcat -d -s AndroidRuntime:E >/dev/stderr || true
    fi
    kill "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT
timeout 180 adb wait-for-device
for _ in {1..100}; do
    if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
    kill -0 "$emulator_pid"
    sleep 3
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
if [[ "$mode" == stock-ui-fixture ]]; then
    python3 native/android/ci/stock-install-smoke.py "$apk"
else
    adb install "$apk"
fi
adb shell pm path "$package" | grep -F "/base.apk"
python3 native/android/ci/playback-smoke.py "$package"
