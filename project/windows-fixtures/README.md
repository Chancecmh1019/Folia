# Windows installer coexistence fixture

This qualification lane creates and installs two locally built synthetic Electron programs in a disposable GitHub-hosted Windows x64 job. One models the original application's package and installer identifiers; it is not the upstream executable. The other uses the independent Folia distribution's production package ID, shortcut, profile initializer, and NSIS include. Neither contains the player, providers, or user content.

The lane checks per-user registry entries and Start menu shortcuts, simultaneous Electron startup with separate data roots, and removal of only the independent program while preserving both synthetic profiles. It declines to run outside the intended hosted runner, or if the app or profile is already present. No release assets or installer artifacts are uploaded.

A pass does not qualify the full application, publisher/signature, upgrade compatibility, physical Windows clients, native macOS/Linux, or real upstream coexistence. The main application's production packaging gate remains closed. Once the fixture passes, the next checkpoint is a scoped native verification path for the real build without any public installer release, followed by repeat testing in a clean profile with local test audio.

## Real player qualification

The fixture receipt is checked for the exact commit and run by the workflow. After a passing synthetic result, a separate ephemeral Windows x64 job builds the real Folia player with no online providers and publishing explicitly disabled. It uses the actual native packaging hooks, then installs the app alongside the baseline fixture, starts the packaged renderer offline, verifies profile paths, and removes the installation while asserting both test profiles survive. The qualification also checks offline playback with a generated WAV and matching LRC, imported through the real library UI. Only the directory picker returns a synthetic OPFS handle. The test observes media time advancing, seeks to a known lyric cue, and pauses to verify media time stops; it does not listen to speakers or test a real filesystem permission dialog. This is not an upstream binary coexistence test, online provider test, signed package, or release. No installer artifact is uploaded.

The normal production packaging gate remains closed. It accepts a narrowly scoped temporary Windows test build only in the dedicated branch workflow, with exactly one x64 NSIS target, a runner-temp output folder and both publishing controls disabled. Neither release builds nor pull requests nor self-hosted runners qualify.

Native Windows installation, launch and removal passed [CI run 49289264220](https://github.com/Chancecmh1019/Folia/actions/runs/49289264220) on 4f79472; this run predates the playback assertion.
