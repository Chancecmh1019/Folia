"""Select an isolated CI fixture using Linux accessibility controls, not an IPC mock."""
import os
import sys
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


def focused_location():
    dialog = chooser()
    if dialog is None:
        return None
    for site in nodes(dialog):
        state = site.getState()
        if state.contains(pyatspi.STATE_FOCUSED) and state.contains(pyatspi.STATE_EDITABLE):
            try:
                return site, site.queryEditableText()
            except NotImplementedError:
                continue
    return None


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
    field, editor = wait_for(focused_location, "a focused editable location field")
    if not editor.setTextContents(target):
        raise RuntimeError("GTK declined the exact fixture path")
    text = field.queryText()
    if text.getText(0, text.characterCount) != target:
        raise RuntimeError("The location field did not contain the requested fixture")
    print("[desktop-id3] accessibility verified the exact native location text", flush=True)
    button = wait_for(open_control, "an enabled Open control")
    actions = button.queryAction()
    for idx in range(actions.nActions):
        if actions.getName(idx).lower() in ("click", "press", "activate"):
            if not actions.doAction(idx):
                raise RuntimeError("GTK declined the native Open action")
            print("[desktop-id3] activated the native Open control", flush=True)
            return
    raise RuntimeError("The GTK Open control did not advertise a click action")


if __name__ == "__main__":
    main()
