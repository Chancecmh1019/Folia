"""Select an isolated CI fixture using Linux accessibility controls, not an IPC mock."""
import os
import sys
import subprocess
import time
from collections import deque

import pyatspi


def nodes(root, limit=1200):
    queue = deque([root])
    while queue and limit:
        limit -= 1
        node = queue.popleft()
        try:
            yield node
            queue.extend(node[i] for i in range(min(node.childCount, 70)))
        except (LookupError, RuntimeError, TypeError):
            continue


def wait_for(find, label, seconds=4.5):
    stop = time.monotonic() + seconds
    while time.monotonic() < stop:
        result = find()
        if result is not None:
            return result
        time.sleep(.15)
    raise RuntimeError(f"GTK accessibility did not expose {label}")


def chooser():
    for app in nodes(pyatspi.Registry.getDesktop(0), 1):
        for index in range(app.childCount):
            node = app[index]
            for child in nodes(node, 70):
                if child.name in ("Open", "Open File") and child.getRole() in (
                    pyatspi.ROLE_DIALOG, pyatspi.ROLE_FILE_CHOOSER, pyatspi.ROLE_FRAME
                ) and child.getState().contains(pyatspi.STATE_SHOWING):
                    return child
    return None


def named_visible(name):
    dialog = chooser()
    if dialog is None:
        return None
    for node in nodes(dialog):
        if node.name == name and node.getState().contains(pyatspi.STATE_SHOWING):
            return node
    return None


def click_actual(target, count=1):
    # The named, showing accessibility cell supplies its current screen coordinates.
    rect = target.queryComponent().getExtents(pyatspi.DESKTOP_COORDS)
    if rect.width < 2 or rect.height < 2:
        raise RuntimeError("GTK reported an offscreen fixture cell")
    x, y = rect.x + rect.width // 2, rect.y + rect.height // 2
    subprocess.run(["xdotool", "mousemove", "--sync", str(x), str(y), "click", "--repeat", str(count), "1"],
                   check=True, timeout=2)


def open_control():
    dialog = chooser()
    if dialog is None:
        return None
    for site in nodes(dialog):
        if site.name == "Open" and site.getRole() == pyatspi.ROLE_PUSH_BUTTON:
            state = site.getState()
            if state.contains(pyatspi.STATE_SHOWING) and state.contains(pyatspi.STATE_SENSITIVE):
                return site
    return None


def main():
    target = sys.argv[1]
    if (os.environ.get("GITHUB_ACTIONS") != "true" or not os.path.isfile(target)
            or not os.path.basename(os.path.dirname(target)).startswith("folia-id3-native-")):
        raise RuntimeError("Only the generated test fixture can be selected")
    name = os.path.basename(target)
    node = named_visible(name)
    if node is None:
        bookmark = wait_for(lambda: named_visible("Folia ID3 fixture"), "the generated folder bookmark")
        click_actual(bookmark)
        node = wait_for(lambda: named_visible(name), "the exact generated fixture file row")
    print("[desktop-id3] found the exact native fixture row", flush=True)
    click_actual(node)
    button = wait_for(open_control, "the enabled native Open control")
    click_actual(button)
    print("[desktop-id3] clicked the real Open control", flush=True)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError:
        dialog = chooser()
        if dialog is not None:
            print("[desktop-id3] visible chooser controls:", [
                (node.getRoleName(), node.name) for node in nodes(dialog, 150)
                if node.name and node.getState().contains(pyatspi.STATE_SHOWING)
            ][:30], flush=True)
        else:
            print("[desktop-id3] no Open dialog in the AT-SPI tree", flush=True)
        raise
