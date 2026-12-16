#!/usr/bin/env bash
# Run only on the dedicated disposable emulator and a host-local fixture.
set -euo pipefail
test "${ANDROID_SERIAL:-}" = emulator-5564
test "$(adb emu avd name | head -n1 | tr -d '\r')" = folia-smoke
: "${RUNNER_TEMP:?Isolated hosted runner required}"
scratch="$(mktemp -d "$RUNNER_TEMP/folia-remote.XXXXXX")"
fixture_pid=''
port=''
cleanup() {
    if [[ -n "$port" ]]; then adb reverse --remove "tcp:$port" >/dev/null 2>&1 || true; fi
    if [[ -n "$fixture_pid" ]]; then kill "$fixture_pid" 2>/dev/null || true; fi
    rm -rf -- "$scratch"
}
trap cleanup EXIT
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=Folia-Loopback-Only \
    -addext 'subjectAltName=IP:127.0.0.1' -addext 'basicConstraints=critical,CA:TRUE' \
    -keyout "$scratch/key.pem" -out "$scratch/cert.pem" >"$scratch/openssl.log" 2>&1
python3 native/android/ci/remote-library-fixture.py --cert "$scratch/cert.pem" --key "$scratch/key.pem" \
    --port-file "$scratch/port" > "$scratch/fixture.log" 2>&1 &
fixture_pid=$!
for _ in {1..20}; do
    test ! -s "$scratch/port" || break
    kill -0 "$fixture_pid"
    sleep 0.25
done
port="$(cat "$scratch/port")"
[[ "$port" =~ ^[0-9]{1,5}$ ]] && (( port > 0 && port < 65536 ))
curl -fsS --max-time 5 --cacert "$scratch/cert.pem" "https://127.0.0.1:$port/ready" | grep -Fx ready
adb reverse "tcp:$port" "tcp:$port" >/dev/null
adb install native/android/app/build/outputs/apk/debug/app-debug.apk
adb install native/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
cert="$(openssl x509 -in "$scratch/cert.pem" -outform der | base64 -w0)"
timeout 150 adb shell am instrument -r -w -e port "$port" -e ca "$cert" \
    app.folia.player.dev.test/app.folia.player.remote.RemoteTransportProbe | tee "$scratch/result.log"
grep -F 'INSTRUMENTATION_RESULT: folia_result=PASS ' "$scratch/result.log"
grep -F 'INSTRUMENTATION_CODE: -1' "$scratch/result.log"
test "$(grep -c '^AUTH_REFUSED$' "$scratch/fixture.log")" = 1
if grep -q 'UNEXPECTED_REDIRECT' "$scratch/fixture.log"; then
    echo "A redirect was followed by the Android client" >&2
    exit 1
fi
grep -E '^RANGE_OK [1-9][0-9]*-' "$scratch/fixture.log" >/dev/null
echo 'PASS generated CA never installed outside the test process; no real credentials or external audio.'
