"""Observe the post-consent screen on a fresh CI emulator; do not install the test APK."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import os
import time

CI = Path(__file__).resolve().parents[2] / "native/android/ci"
PACKAGES = {"com.android.settings", "com.android.systemui",
            "com.android.permissioncontroller", "com.google.android.permissioncontroller",
            "com.android.packageinstaller", "com.google.android.packageinstaller",
            "com.android.documentsui", "com.google.android.documentsui",
            "com.google.android.apps.nbu.files"}


def load(name):
    spec = importlib.util.spec_from_file_location(name, CI / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def describe(nodes):
    keys = ("package", "class", "resource-id", "text", "content-desc", "checkable", "checked")
    return [{key: str(node.get(key, ""))[:130] for key in keys}
            for node in nodes if node.get("package") in PACKAGES
            and any(node.get(key) for key in ("text", "content-desc", "resource-id"))][:55]


def pick(ui, stock, label, packages):
    for _ in range(14):
        snapshot = ui.screen()
        node = stock.unique_control(snapshot, label, packages)
        if node is not None:
            return node
        time.sleep(0.4)
    raise AssertionError(f"Expected {label} in stock UI: {json.dumps(describe(snapshot))}")


def observe_after_consent(ui, stock, *, attempts=14, sleep=time.sleep):
    snapshots = []
    reopened = False
    for _ in range(attempts):
        nodes = ui.screen()
        # Record distinct observed states only. Never press the Install button.
        details = describe(nodes)
        if details and details not in snapshots and len(snapshots) < 6:
            snapshots.append(details)
        if stock.unique_control(nodes, 'Install', stock.INSTALLERS) is not None:
            return True, reopened, snapshots
        if not reopened:
            row = stock.unique_control(nodes, stock.FIXTURE_APK, stock.FILES)
            if row is not None:
                ui.tap(row)
                reopened = True
        sleep(0.55)
    return False, reopened, snapshots


def main(apk):
    expected = {"GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": "Chancecmh1019/Folia",
                "RUNNER_ENVIRONMENT": "github-hosted", "ANDROID_SERIAL": "emulator-5564",
                "GITHUB_REF": "refs/heads/engineering/android-installer-ui-probe"}
    if any(os.environ.get(k) != v for k, v in expected.items()):
        raise RuntimeError("Probe only allowed on its dedicated hosted emulator branch")
    # playback-smoke checks its package argument at import.
    sys.argv[:] = [sys.argv[0], "io.github.chancecmh1019.folia.dev"]
    ui, stock = load("playback-smoke"), load("stock-install-smoke")
    assert ui.adb("emu", "avd", "name").splitlines()[0] == "folia-smoke"
    assert not ui.adb("shell", "pm", "list", "packages", "io.github.chancecmh1019.folia")
    with apk.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    stock.stage_download(ui.adb, apk, sha)
    ui.adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW_DOWNLOADS")
    ui.tap(pick(ui, stock, stock.FIXTURE_APK, stock.FILES))
    ui.tap(pick(ui, stock, "Settings", stock.INSTALLERS))
    for _ in range(12):
        nodes = ui.screen()
        if any(n.get("package") == "com.android.settings" for n in nodes):
            break
        time.sleep(0.6)
    print("System screen after tapping Settings:", json.dumps(describe(nodes), ensure_ascii=True))
    assert any(n.get("package") == "com.android.settings" for n in nodes), "Settings did not open"
    stock.confirm_files_source(ui)
    visible, reopened, snapshots = observe_after_consent(ui, stock)
    print("Post-consent UI states:", json.dumps(snapshots, ensure_ascii=True))
    print(f"Install confirmation visible: {visible}; reopened the same fixture in Downloads: {reopened}")
    assert not ui.adb("shell", "pm", "list", "packages", "io.github.chancecmh1019.folia")
    print("Observed ordinary consent on the disposable emulator; the test APK was not installed.")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
