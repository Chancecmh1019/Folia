"""Verify standard Android installation on a dedicated CI emulator.

The shell only stages the APK and drives Android's Files and Package Installer UI.
Ordinary per-source consent uses on-screen Settings on this disposable image.
There is no adb install, AppOps override, or global security change.
"""
import hashlib
import importlib.util
import os
from pathlib import Path
import re
import subprocess
import sys
import time

PACKAGE = "io.github.chancecmh1019.folia"
SERIAL = "emulator-5564"
FIXTURE_APK = "FoliaInstallTest.apk"
FILES = {"com.android.documentsui", "com.google.android.documentsui",
         "com.google.android.apps.nbu.files"}
SETTINGS = {"com.android.settings"}
DOWNLOADS = "com.android.providers.downloads"
INSTALLERS = {"com.android.packageinstaller", "com.google.android.packageinstaller",
              "com.android.permissioncontroller", "com.google.android.permissioncontroller"}


def unique_control(nodes, label, packages, *, checkable=False):
    choices = [n for n in nodes if n.get("package") in packages
               and n.get("enabled") == "true"
               and label.casefold() in (n.get("text", "").casefold(),
                                        n.get("content-desc", "").casefold())
               and (not checkable or n.get("checkable") == "true")]
    if len(choices) > 1:
        raise AssertionError(f"Ambiguous Android system control: {label}")
    return choices[0] if choices else None


def files_install_switch(nodes):
    headings = {"install unknown apps"}
    names = {"files", "files by google"}
    labels = {n.get("text", "").casefold() for n in nodes if n.get("package") in SETTINGS}
    if not (headings & labels and names & labels and "allow from this source" in labels):
        return None
    controls = [n for n in nodes if n.get("package") in SETTINGS
                and n.get("enabled") == "true" and n.get("checkable") == "true"
                and n.get("class") == "android.widget.Switch"]
    if len(controls) != 1:
        return None
    return controls[0]


def downloads_consent_control(nodes):
    # Android 15 on this CI image hands ACTION_VIEW_DOWNLOADS to the built-in
    # Download Manager. Match the screen observed by the no-install probe.
    labels = {n.get("text", "").casefold() for n in nodes if n.get("package") in SETTINGS}
    if not {"install unknown apps", "download manager"}.issubset(labels):
        return None
    return unique_control(nodes, "Allow from this source", SETTINGS)


def downloads_allowed(adb):
    packages = adb("shell", "pm", "list", "packages", "-s", DOWNLOADS).splitlines()
    if f"package:{DOWNLOADS}" not in packages:
        raise AssertionError("Download Manager is not the recognized system package")
    settings = adb("shell", "cmd", "appops", "get", DOWNLOADS, "REQUEST_INSTALL_PACKAGES")
    return re.search(r"^REQUEST_INSTALL_PACKAGES:\s+allow(?:;|$)", settings, re.MULTILINE) is not None


def confirm_files_source(ui):
    for _ in range(12):
        nodes = ui.screen()
        downloads = downloads_consent_control(nodes)
        if downloads is not None:
            if downloads_allowed(ui.adb):
                raise AssertionError("Expected Download Manager permission to start disabled")
            ui.tap(downloads)
            for _ in range(12):
                if downloads_allowed(ui.adb):
                    ui.adb("shell", "input", "keyevent", "KEYCODE_BACK")
                    return
                time.sleep(0.35)
            raise AssertionError("Download Manager consent did not change after the stock UI action")
        switch = files_install_switch(nodes)
        if switch is None:
            continue
        # This must be the first grant on this fresh emulator. Do not toggle an
        # unidentified switch or accept a system warning from another package.
        if switch.get("checked") != "false":
            raise AssertionError("Expected Files permission to start disabled")
        ui.tap(switch)
        break
    else:
        raise AssertionError("Android requires per-source consent, but Files settings could not be verified")
    for _ in range(12):
        switch = files_install_switch(ui.screen())
        if switch is not None and switch.get("checked") == "true":
            ui.adb("shell", "input", "keyevent", "KEYCODE_BACK")
            return
    raise AssertionError("Files permission did not become enabled through the standard UI")


def installed_path(report):
    paths = report.splitlines()
    if len(paths) != 1 or not re.fullmatch(
        r"package:/data/app/[A-Za-z0-9_./=+~-]+/base\.apk", paths[0]
    ):
        raise AssertionError("Expected one installed base APK")
    path = paths[0].removeprefix("package:")
    if any(part in {"", ".", ".."} for part in path.split("/")[1:]):
        raise AssertionError("Unexpected installed package path")
    return path


def installer_names(listing):
    # pm aligns columns differently across builds. Accept one exact package row
    # with horizontal whitespace, never a different package or a multiline pair.
    pattern = re.compile(
        rf"package:{re.escape(PACKAGE)}[ \t]+installer=([a-zA-Z0-9_.]{{1,120}})[ \t]*"
    )
    return [match[1] for row in listing.splitlines() if (match := pattern.fullmatch(row))]


def check_attribution(listing):
    names = installer_names(listing)
    if len(names) != 1 or names[0] not in FILES | INSTALLERS | {DOWNLOADS}:
        raise AssertionError("Installation was not attributed to Files or Package Installer")
    return names[0]


def summarize_install_provenance(listing, package_dump):
    """Keep only package identifiers from this disposable target's API query."""
    names = installer_names(listing)
    results = {"installer": names} if names else {}
    for match in re.finditer(
        r"^\s*(installerPackageName|initiatingPackageName|originatingPackageName|updateOwnerPackageName)"
        r"\s*=\s*([a-zA-Z0-9_.]{1,120})\s*$",
        package_dump, re.MULTILINE,
    ):
        results.setdefault(match[1], []).append(match[2])
    return {key: values[:3] for key, values in results.items()}


def stage_download(adb, apk, source_hash, *, attempts=12, pause=time.sleep):
    """Wait for shared storage to accept the fixture after Android boots."""
    remote = f"/sdcard/Download/{FIXTURE_APK}"
    for attempt in range(attempts):
        try:
            adb("shell", "mkdir", "-p", "/sdcard/Download")
            adb("push", str(apk), remote)
        except subprocess.CalledProcessError:
            if attempt + 1 == attempts:
                raise
            pause(2)
            continue
        digest = adb("shell", "sha256sum", remote).split()
        if not digest or digest[0] != source_hash:
            raise AssertionError("Staged APK does not match the test fixture")
        return
    raise AssertionError("No permitted staging attempt")


def await_install_confirmation(ui, *, timeout=75, monotonic=time.monotonic, pause=time.sleep):
    # The API 35 probe found a stock Package Installer dialog after consent and
    # Back. Wait by elapsed time and record the last real system state if it never appears.
    consented = False
    reopened = False
    labels = []
    deadline = monotonic() + timeout
    while monotonic() < deadline:
        tree = ui.screen()
        labels = [(n.get("package"), (n.get("text") or n.get("content-desc") or "")[:90])
                  for n in tree if n.get("package") in (INSTALLERS | FILES | SETTINGS)
                  and (n.get("text") or n.get("content-desc"))][:18]
        button = unique_control(tree, "Install", INSTALLERS)
        if button is not None:
            package = button.get("package")
            assert button.get("resource-id") == "android:id/button1", "Unexpected Install control"
            assert any(n.get("package") == package and n.get("resource-id") == "android:id/alertTitle"
                       and n.get("text", "").strip().casefold() == "folia" for n in tree), "Installer is not showing Folia"
            assert any(n.get("package") == package and
                       n.get("resource-id", "").endswith(":id/install_confirm_question") for n in tree), (
                           "Installer is not showing the normal confirmation question")
            return button
        settings = unique_control(tree, "Settings", INSTALLERS)
        if settings is not None:
            assert not consented, "Stock installer repeated the per-source confirmation"
            ui.tap(settings)
            confirm_files_source(ui)
            consented = True
        elif consented and not reopened:
            row = unique_control(tree, FIXTURE_APK, FILES)
            if row is not None:
                ui.tap(row)
                reopened = True
        pause(0.55)
    raise AssertionError(f"Stock Package Installer confirmation timed out; last system controls: {labels!r}")


def main(apk):
    if (os.environ.get("GITHUB_ACTIONS") != "true"
            or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"
            or os.environ.get("GITHUB_REPOSITORY") != "Chancecmh1019/Folia"
            or os.environ.get("ANDROID_SERIAL") != SERIAL):
        raise RuntimeError("Requires the dedicated hosted Folia emulator")
    spec = importlib.util.spec_from_file_location("playback_smoke", Path(__file__).with_name("playback-smoke.py"))
    ui = importlib.util.module_from_spec(spec)
    previous = sys.argv
    try:
        sys.argv = [previous[0], PACKAGE]
        spec.loader.exec_module(ui)
    finally:
        sys.argv = previous
    adb = ui.adb
    assert adb("emu", "avd", "name").splitlines()[0] == "folia-smoke"
    assert not adb("shell", "pm", "list", "packages", PACKAGE), "Expected a clean emulator"
    assert apk.is_file() and not apk.is_symlink(), "Expected a local signed test APK"
    with apk.open("rb") as f:
        source_hash = hashlib.file_digest(f, "sha256").hexdigest()
    stage_download(adb, apk, source_hash)
    adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW_DOWNLOADS")
    opened = False
    for _ in range(18):
        tree = ui.screen()
        row = unique_control(tree, FIXTURE_APK, FILES)
        if row is not None:
            ui.tap(row)
            opened = True
            break
    assert opened, "Downloads did not show the staged APK in system Files"
    ui.tap(await_install_confirmation(ui))
    done = ui.await_node("Done")
    assert done.get("package") in INSTALLERS, "Only the system installer can confirm completion"
    ui.tap(done)
    listing = adb("shell", "pm", "list", "packages", "-i", PACKAGE)
    try:
        package_dump = adb("shell", "dumpsys", "package", PACKAGE)
    except subprocess.CalledProcessError:
        package_dump = ""
    print("System install provenance for the test package:",
          summarize_install_provenance(listing, package_dump), flush=True)
    path = installed_path(adb("shell", "pm", "path", PACKAGE))
    data = subprocess.check_output(["adb", "-s", SERIAL, "exec-out", "cat", path], timeout=30)
    if hashlib.sha256(data).hexdigest() != source_hash:
        raise AssertionError("Installer did not install the exact APK")
    print(f"Installed bytes match the disposable candidate: {source_hash}", flush=True)
    # Record the independent byte check even when package-manager attribution
    # is unavailable; that still does not qualify the overall install.
    installer = check_attribution(listing)
    print(f"Stock installer accepted the exact APK: {source_hash} ({installer})")



if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: stock-install-smoke.py <signed APK>")
    main(Path(sys.argv[1]))
