# Desktop wallpaper mode

[繁體中文](wallpaper.md) · **English** · [日本語](wallpaper.ja.md) · [한국어](wallpaper.ko.md)

## Turn it on or off

Wallpaper mode displays Folia playback and lyrics on the desktop without replacing the system wallpaper file. It requires a desktop build with wallpaper components; the web preview cannot use it. Check [Releases](https://github.com/Chancecmh1019/Folia/releases) for installer availability.

Enable it under Settings → Desktop or with Wallpaper Mode in the system tray. The first use normally asks for confirmation. The wallpaper cannot receive keyboard or IME input and has no regular window title bar. Keep the tray accessible to turn the mode off from the same menu.

## Displays and platforms

On Windows, Automatic uses the main window’s display when entering. Classic desktops do not support transparent wallpaper backgrounds, and toggling may rebuild the window. Automatic uses the primary display on macOS and X11. When the display selector is available, choose a monitor in Desktop settings; the others retain the system wallpaper. Wayland does not show this selector. Placement depends on the compositor and requires usable layer-shell support. Linux restarts Folia when switching modes.

## macOS permissions and troubleshooting

On macOS, enable Input Monitoring under System Settings → Privacy & Security for the desktop app you actually use, then quit and reopen it. With Stage Manager, some desktop clicks depend on how desktop items are configured. Additional Accessibility authorization applies only to the corresponding desktop click handling. Do not disable system protections to troubleshoot.

If switching falls back to the regular window, check that the desktop build includes the platform components, permissions have taken effect, and the Wayland compositor is compatible. Report the OS, desktop environment, display configuration, Folia version and steps. Do not include tokens or private data.

[Original implementation reference](../wallpaper-mode.md)
