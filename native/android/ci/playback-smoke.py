"""Drive the stock Android picker and Folia UI against a generated local WAV."""
import array
import math
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
import wave
import xml.etree.ElementTree as ET

APP_ID = "app.folia.player"
PACKAGE = sys.argv[1] if len(sys.argv) > 1 else APP_ID + ".dev"
if PACKAGE not in (APP_ID, APP_ID + ".dev"):
    raise RuntimeError("Unexpected Folia application ID for a disposable emulator")
COMPONENT = PACKAGE + "/app.folia.player.LocalPlayerActivity"
FIXTURE = "FoliaSmoke.wav"
SECOND_QUEUE_FIXTURE = "FoliaSmokeSecond.wav"
LABEL = "Choose an audio file"
CLOCK = re.compile(r"([0-9]+):([0-9]{2}) / 1:00")
BOUNDS = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20, text=True).strip()


def screen():
    path = "/data/local/tmp/folia-ui.xml"
    # uiautomator can report a null root with exit code zero during activity transitions.
    # Delete the preceding dump so a failed snapshot cannot be mistaken for the current app.
    adb("shell", "rm", "-f", path)
    adb("shell", "uiautomator", "dump", path)
    # Only a newly created file counts, regardless of the CLI's success message spelling.
    snapshot = adb("shell", "sh", "-c", f"'if [ -s {path} ]; then cat {path}; fi'")
    return list(ET.fromstring(snapshot).iter("node")) if snapshot else []


def describe(nodes):
    return [(n.get("package"), n.get("text") or n.get("content-desc"))
            for n in nodes if n.get("text") or n.get("content-desc")]


def await_picker():
    visible = []
    for _ in range(12):
        nodes = screen()
        if nodes:
            visible = nodes
            if any(n.get("package", "").endswith(".documentsui") for n in nodes):
                return nodes
        time.sleep(0.4)
    raise AssertionError(f"DocumentsUI did not become visible; last fresh tree: {describe(visible)}")


def find(nodes, label, package=None):
    # Android's theme exposes button labels in all caps in the accessibility tree.
    wanted = label.casefold()
    return next((n for n in nodes if wanted in (n.get("text", "").casefold(), n.get("content-desc", "").casefold())
                 and (package is None or n.get("package") == package)), None)


def await_node(label, package=None):
    nodes = []
    for _ in range(12):
        nodes = screen()
        node = find(nodes, label, package)
        if node is not None:
            return node
        time.sleep(0.4)
    raise AssertionError(f"Missing {label!r}; visible labels: "
                         f"{[n.get('text') or n.get('content-desc') for n in nodes if n.get('text') or n.get('content-desc')]}")


def tap(node, fraction=0.5):
    x1, y1, x2, y2 = map(int, BOUNDS.fullmatch(node.get("bounds")).groups())
    adb("shell", "input", "tap", str(int(x1 + (x2 - x1) * fraction)), str((y1 + y2) // 2))


def long_tap(node):
    x1, y1, x2, y2 = map(int, BOUNDS.fullmatch(node.get("bounds")).groups())
    x, y = str((x1 + x2) // 2), str((y1 + y2) // 2)
    adb("shell", "input", "swipe", x, y, x, y, "700")


def wait_picker_state(predicate, attempts=8):
    nodes = []
    for _ in range(attempts):
        nodes = screen()
        if predicate(nodes):
            return nodes
        time.sleep(0.4)
    raise AssertionError(f"DocumentsUI did not reach the expected view: {describe(nodes)}")


def open_picker_root(label):
    nodes = await_picker()
    # Fresh emulators may start with the drawer open. Toggling Show roots
    # in that state closes it and a subsequent click can hit the wrong pane.
    if find(nodes, "Open from") is None:
        opener = find(nodes, "Show roots")
        if opener is None:
            raise AssertionError(f"DocumentsUI has no root control: {describe(nodes)}")
        tap(opener)
        wait_picker_state(lambda tree: find(tree, "Open from") is not None)
    tap(await_node(label))
    return wait_picker_state(lambda tree: find(tree, "Open from") is None
                             and find(tree, label) is not None)


def choose_fixture(filename=FIXTURE):
    nodes = await_picker()
    fixture = find(nodes, filename)
    if fixture is not None:
        return fixture
    nodes = open_picker_root("Downloads")
    if find(nodes, filename) is not None:
        return find(nodes, filename)
    # Downloads can be an indexed collection, not a direct view of /sdcard.
    # Read the same file through the stock device-storage root if indexing
    # has not yet included the WAV pushed over ADB.
    try:
        return await_node(filename)
    except AssertionError:
        model = adb("shell", "getprop", "ro.product.model")
        if not model:
            raise AssertionError("No stock device-storage root label")
        open_picker_root(model)
        tap(await_node("Download"))
        return await_node(filename)


def position():
    for n in screen():
        hit = CLOCK.fullmatch(n.get("text", ""))
        if hit and n.get("package") == PACKAGE:
            return int(hit[1]) * 60 + int(hit[2])
    raise AssertionError("The expected 60-second fixture clock is not visible")


def make_wav(output):
    samples = array.array("h", (int(2000 * math.sin(2 * math.pi * 440 * i / 8000)) for i in range(8000)))
    if sys.byteorder != "little":
        samples.byteswap()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        for _ in range(60):
            wav.writeframes(samples.tobytes())


def stage_fixture(local, filename=FIXTURE):
    # The package manager may accept installs before emulated shared storage
    # is writable after boot. Wait for the actual file, not just boot_completed.
    remote = f"/sdcard/Download/{filename}"
    size = os.path.getsize(local)
    for attempt in range(12):
        try:
            adb("shell", "mkdir", "-p", "/sdcard/Download")
            adb("push", local, remote)
            if adb("shell", "stat", "-c", "%s", remote) != str(size):
                raise AssertionError("The emulator WAV has an unexpected size")
            return
        except subprocess.CalledProcessError:
            if attempt == 11:
                raise
            time.sleep(2)


def select_two_audio_files():
    long_tap(choose_fixture())
    tap(await_node(SECOND_QUEUE_FIXTURE))
    nodes = await_picker()
    # Stock DocumentsUI calls this action "Select" on the CI Android image.
    # Check the selection count before accepting either stock confirmation label.
    assert any(n.get("package", "").endswith(".documentsui") and
               n.get("text", "").casefold() == "2 selected" for n in nodes), describe(nodes)
    opener = next((n for n in nodes if n.get("package", "").endswith(".documentsui") and
                   any(n.get(key, "").casefold() in {"open", "select"} for key in ("text", "content-desc"))), None)
    assert opener is not None, f"Stock multi-file picker has no confirmation action: {describe(nodes)}"
    tap(opener)


def main():
    if os.environ.get("ANDROID_SERIAL") != "emulator-5564" or adb("emu", "avd", "name").splitlines()[0] != "folia-smoke":
        raise RuntimeError("Requires the dedicated Folia test emulator")
    with tempfile.TemporaryDirectory() as tmp:
        local = os.path.join(tmp, FIXTURE)
        make_wav(local)
        stage_fixture(local)
        stage_fixture(local, SECOND_QUEUE_FIXTURE)
        lyric_name = "FoliaSmoke.lrc"
        lyric_local = os.path.join(tmp, lyric_name)
        with open(lyric_local, "w", encoding="utf-8") as lyrics:
            lyrics.write("[00:00.00]第一段\n[00:30.00]第二段\n")
        stage_fixture(lyric_local, lyric_name)

    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    installed = re.search(r"^\s*versionName=(\S+)$", adb("shell", "dumpsys", "package", PACKAGE), flags=re.M)
    assert installed, "The installed package did not report a version name"
    version = installed.group(1)
    tap(await_node("Version updates", PACKAGE))
    await_node(f"Version updates · v{version}", PACKAGE)
    if version in {"0.0.1", "0.0.1-dev.1"}:
        expected = "Local playback and saved playlists\nOpen audio from your device, queue several tracks, and save one playlist to reopen after restarting Folia. Original audio files are not modified. Supported local audio files show the embedded title, artist, and album in the player and system media controls. Folia does not write to the source file. Android and iOS use the original Folia mark for their app icons.\n\nSynchronized lyrics and system controls\nOpen a separate LRC file for synchronized lyrics. Use system media controls to play, pause, and switch between tracks in the queue. Tap a lyric line to seek to that time without changing whether the track is playing.\n\nAuthorized Navidrome libraries\nConnect to a library you can access, search its catalog, and play supported original audio. Folia does not save the API key. Browse the playlists available to your authorized Navidrome account, then select a supported track to play. Folia reads playlists without modifying the server.\n\nMobile scope\nNavidrome support does not include the desktop provider catalog or the desktop library editor."
    else:
        expected = "No release notes are bundled for this installed version."
    normalized = " ".join(expected.split())
    for _ in range(12):
        if any(node.get("package") == PACKAGE and " ".join(node.get("text", "").split()) == normalized
               for node in screen()):
            break
        time.sleep(0.4)
    else:
        raise AssertionError("The installed version did not show the expected notes")
    tap(await_node("OK", PACKAGE))
    print(f"Installed version notes verified for {version}")
    tap(await_node(LABEL, PACKAGE))
    tap(choose_fixture())
    await_node("Ready to play", PACKAGE)
    await_node(FIXTURE, PACKAGE)
    start = position()
    # The native player updates the clock while playing. UIAutomator waits for idle before
    # dumping, so it cannot reliably capture that active view. The same transport button
    # stays in place; locate it while idle, then inspect the clock after pressing it again.
    transport = await_node("Play", PACKAGE)
    tap(transport)
    time.sleep(3)
    tap(transport)
    await_node("Paused", PACKAGE)
    before = position()
    assert before > start, "MediaPlayer clock did not advance before pausing"
    time.sleep(1.4)
    assert position() == before, "Playback clock moved while paused"
    tap(await_node("Playback position", PACKAGE), 0.70)
    for _ in range(5):
        if position() >= 33:
            break
    else:
        raise AssertionError("Seeking did not move into the second half of the audio")

    tap(await_node("Choose a lyric file (LRC)", PACKAGE))
    tap(choose_fixture(lyric_name))
    await_node("Synchronized lyrics are ready.", PACKAGE)
    await_node("第二段", PACKAGE)
    tap(await_node("Browse synchronized lyrics", PACKAGE))
    tap(await_node("0:30  第二段", PACKAGE))
    await_node("第二段", PACKAGE)
    assert 29 <= position() <= 31, "Selecting a timed lyric did not seek to 00:30"
    await_node("Play", PACKAGE)
    print("PASS selecting a timed lyric seeks without resuming paused audio")
    tap(await_node("Playback position", PACKAGE), 0.12)
    await_node("第一段", PACKAGE)
    print("PASS stock LRC picker and active lyrics follow a backward seek")

    transport = await_node("Play", PACKAGE)
    before_background = position()
    tap(transport)
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    adb("shell", "input", "keyevent", "KEYCODE_SLEEP")
    time.sleep(5)
    session = adb("shell", "dumpsys", "media_session")
    assert "FoliaLocalPlayback" in session and PACKAGE in session, "Folia did not register a native media session"
    adb("shell", "cmd", "media_session", "dispatch", "pause")
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    await_node("Paused", PACKAGE)
    after_background = position()
    assert after_background >= before_background + 3, "Playback did not continue while the screen was off"
    await_node("第一段", PACKAGE)

    # Resume through Android's media dispatcher rather than the app's button.
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    adb("shell", "cmd", "media_session", "dispatch", "play")
    time.sleep(3)
    adb("shell", "cmd", "media_session", "dispatch", "pause")
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    await_node("Paused", PACKAGE)
    assert position() > after_background, "System media play did not resume the same track"
    tap(await_node(LABEL, PACKAGE))
    await_picker()
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    await_node(FIXTURE, PACKAGE)
    await_node("Paused", PACKAGE)
    print("PASS background local playback and Android media play/pause preserve the track and lyric clock.")
    tap(await_node("Choose audio files for the queue", PACKAGE))
    select_two_audio_files()
    await_node("Track 1 of 2", PACKAGE)
    nodes = screen()
    first = FIXTURE if find(nodes, FIXTURE, PACKAGE) is not None else SECOND_QUEUE_FIXTURE
    second = SECOND_QUEUE_FIXTURE if first == FIXTURE else FIXTURE
    await_node(first, PACKAGE)
    tap(await_node("Next track", PACKAGE))
    await_node("Track 2 of 2", PACKAGE)
    await_node(second, PACKAGE)
    tap(await_node("Track 2 of 2", PACKAGE))
    await_node("Playback queue", PACKAGE)
    tap(await_node(first, PACKAGE))
    await_node("Track 1 of 2", PACKAGE)
    await_node(first, PACKAGE)
    tap(await_node("Next track", PACKAGE))
    await_node("Track 2 of 2", PACKAGE)
    await_node(second, PACKAGE)
    tap(await_node("Previous track", PACKAGE))
    await_node("Track 1 of 2", PACKAGE)
    await_node(first, PACKAGE)
    tap(await_node("Playback position", PACKAGE), 0.98)
    for _ in range(6):
        if position() >= 54:
            break
    else:
        raise AssertionError("Queue end fixture was not positioned near completion")
    tap(await_node("Play", PACKAGE))
    time.sleep(9)
    adb("shell", "cmd", "media_session", "dispatch", "pause")
    await_node("Track 2 of 2", PACKAGE)
    await_node(second, PACKAGE)
    await_node("Paused", PACKAGE)
    assert 0 < position() < 20, "Next queued track did not start after natural completion"
    print("PASS stock multi-file picker, direct selection, previous/next, and automatic queue advancement.")
    # Exercise real system media callbacks while the queue is active and paused.
    # A boundary command must leave the current track intact and never wrap.
    adb("shell", "cmd", "media_session", "dispatch", "next")
    await_node("Track 2 of 2", PACKAGE)
    await_node(second, PACKAGE)
    adb("shell", "cmd", "media_session", "dispatch", "previous")
    await_node("Track 1 of 2", PACKAGE)
    await_node(first, PACKAGE)
    adb("shell", "cmd", "media_session", "dispatch", "previous")
    await_node("Track 1 of 2", PACKAGE)
    adb("shell", "cmd", "media_session", "dispatch", "next")
    await_node("Track 2 of 2", PACKAGE)
    await_node(second, PACKAGE)
    await_node("Ready to play", PACKAGE)
    assert position() <= 1, "A media-key skip unexpectedly started the paused queue"
    print("PASS Android media session previous/next operate the active queue without wrapping or resuming.")
    path = f"/sdcard/Download/{FIXTURE}"
    before = adb("shell", "sha256sum", path)
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Choose files to save", PACKAGE))
    tap(await_node("OK", PACKAGE))
    select_two_audio_files()
    await_node("Local playlist saved on this device.", PACKAGE)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Open saved playlist", PACKAGE))
    await_node("Track 1 of 2", PACKAGE)
    await_node(first, PACKAGE)
    assert position() <= 1, "Reopening a saved playlist must not advance the clock before play"
    tap(await_node("Play", PACKAGE))
    time.sleep(4)
    # UIAutomator waits for UI idle; polling a ticking play clock can block
    # through the end of the WAV. Pause via the real Android media session.
    adb("shell", "cmd", "media_session", "dispatch", "pause")
    await_node("Paused", PACKAGE)
    assert 1 <= position() < 20, "Saved playlist did not restart usable native playback"

    tagged = "FoliaLocalTags.m4a"
    tagged_path = f"/sdcard/Download/{tagged}"
    stage_fixture(str(Path(__file__).resolve().parents[2] / "fixtures" / tagged), tagged)
    original_tags_file = adb("shell", "sha256sum", tagged_path)
    tap(await_node(LABEL, PACKAGE))
    tap(choose_fixture(tagged))
    for label in ("夜空", "테스트", "星の記録"):
        await_node(label, PACKAGE)
    assert "夜空" in adb("shell", "dumpsys", "media_session")
    tap(await_node(LABEL, PACKAGE))
    tap(choose_fixture())
    await_node(FIXTURE, PACKAGE)
    assert all(find(screen(), label, PACKAGE) is None for label in ("夜空", "테스트", "星の記録"))
    assert adb("shell", "sha256sum", tagged_path) == original_tags_file
    print("PASS local tags shown, published to Android media session, cleared on switch, and file unchanged.")

    # Remove only the second ADB-generated file from the disposable emulator.
    adb("shell", "am", "force-stop", PACKAGE)
    deleted = f"/sdcard/Download/{SECOND_QUEUE_FIXTURE}"
    adb("shell", "rm", "-f", deleted)
    assert adb("shell", "sh", "-c", f"'test ! -e {deleted} && echo missing'") == "missing"
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Open saved playlist", PACKAGE))
    await_node("Some saved files are unavailable. Choose the files again to restore access.", PACKAGE)
    await_node(FIXTURE, PACKAGE)
    assert find(screen(), "Track 1 of 2", PACKAGE) is None, "A missing audio file was queued anyway"

    # Re-pick only the remaining file, replacing the old record explicitly.
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Choose files to save", PACKAGE))
    tap(await_node("OK", PACKAGE))
    tap(choose_fixture())
    await_node("Local playlist saved on this device.", PACKAGE)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Open saved playlist", PACKAGE))
    await_node(FIXTURE, PACKAGE)
    visible = screen()
    assert find(visible, "Track 1 of 2", PACKAGE) is None, "Replacement retained an obsolete entry"
    assert find(visible, "Some saved files are unavailable. Choose the files again to restore access.", PACKAGE) is None
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Clear saved playlist", PACKAGE))
    tap(await_node("OK", PACKAGE))
    await_node("Saved playlist cleared.", PACKAGE)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    tap(await_node("Saved local playlist", PACKAGE))
    tap(await_node("Open saved playlist", PACKAGE))
    await_node("There is no saved local playlist yet.", PACKAGE)
    assert adb("shell", "sha256sum", path) == before, "Saving or clearing changed the audio fixture"
    print("PASS stock SAF grant, force-stop playlist reload and playback, missing-file handling, replacement, clear, and byte-preserved audio.")


if __name__ == "__main__":
    main()
