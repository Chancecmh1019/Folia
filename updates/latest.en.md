# Folia v0.0.1-dev.3

Changes in Folia v0.0.1-dev.3 since v0.0.1-dev.2.

## Features

- `feat(desktop):` Use Folia Player across desktop installations
  Installers, shortcuts, launchers and the Linux media-control identity use Folia Player. Windows creates a desktop shortcut.

## Fixes

- `fix(windows):` Continue playback after closing the window
  Windows defaults to continuing playback in the system tray; if the tray is unavailable, the window minimizes to the taskbar. The Close Window setting and explicit Quit remain distinct.
- `fix(profile):` Keep desktop data in Folia’s own profile
  The desktop app can move a recognized Folia profile to Folia Player once. It never merges or overwrites two existing profiles. Back up the profile before upgrading or downgrading; a full Windows uninstall can remove the current profile.
- `fix(i18n):` Ship only the four supported interface and source languages
  The interface and eight built-in source catalogs ship English, Traditional Chinese, Japanese and Korean. Source names, descriptions, and Traditional Chinese copy use consistent terminology and polite language.
- `fix(ytm):` Load Mixes and album recommendations from the signed-in account
  Mixes and recommended albums are read from the signed-in Home feed, including supported continuation pages. Opening a Mix uses the same account instead of substituting a guest queue; live confirmation with the listener’s account is still pending.
- `fix(ytm):` Label uploads consistently and expose explicit playback actions
  Grid, Bravais and terminal-style views use Uploads. Private uploads can open the exact track in YouTube Music. The library entry does not provide in-app audio for private uploads.
- `fix(ytm):` Align catalog language settings with supported locales
  YouTube Music catalog language follows the supported language set. Existing preferences are normalized without changing the signed-in account or playback selection.
- `fix(queue):` Retain the full playlist when starting a filtered track
  When you play a single filtered result in Grid, the full playable playlist supplies the queue. Bulk actions still apply to the displayed range.
- `fix(mods):` Check compatibility against the bundled Folium interface
  Built-in compatibility checks use the Folium interface version bundled with Folia Player. The existing module marketplace remains available.
- `fix(metadata):` Drop stale results when metadata sources disconnect
  When every matching source becomes unavailable, old results and selection are cleared. Reconnecting allows a fresh search without applying an earlier response.
- `fix(lyrics):` Recover QQ lyrics from one exact duplicate after a confirmed miss
  If the matched recording has no lyrics, Folia may check one tightly matched duplicate without substituting a different artist, recording or version. Transport errors are not treated as confirmed misses.
- `fix(web):` Keep QQ search visible and clarify guest-only access
  The QQ Music search tab stays visible. When a site explicitly has no QQ Music sign-in configuration, Folia explains guest search without offering unusable QR actions. The former SoundCloud official-player entry is no longer displayed.
- `fix(updates):` Find the matching official download for each supported platform
  Release discovery checks Folia’s own GitHub Releases and selects compatible platform assets, including Intel Mac if a matching asset is published. Signed automatic installation is still disabled.
- `fix(packaging):` Remove obsolete upstream packaging and centralize project links
  Remove the old upstream AUR recipe without changing Folia’s Debian packaging. App-facing project links share the repository release coordinates; package migration rules and attribution notices remain intact.


## Platform scope

- `scope(release):` Qualify the four release targets separately from live service accounts
  The prerelease targets Windows x64, macOS Apple silicon, Linux x64 and Web. Guest catalog search is not guaranteed full-track playback, and real YouTube Music account acceptance is separate from offline playback qualification.
