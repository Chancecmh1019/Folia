# Windows installer coexistence fixture

This qualification lane creates and installs two locally built synthetic Electron programs in a disposable GitHub-hosted Windows x64 job. One models the original application's package and installer identifiers; it is not the upstream executable. The other uses Folia Independent's production package ID, shortcut, profile initializer, and NSIS include. Neither contains the player, providers, or user content.

The lane checks per-user registry entries and Start menu shortcuts, simultaneous Electron startup with separate data roots, and removal of only the independent program while preserving both synthetic profiles. It declines to run outside the intended hosted runner, or if the app or profile is already present. No release assets or installer artifacts are uploaded.

A pass does not qualify the full application, publisher/signature, upgrade compatibility, physical Windows clients, native macOS/Linux, or real upstream coexistence. The main application's production packaging gate remains closed. Once the fixture passes, the next checkpoint is a scoped native verification path for the real build without any public installer release, followed by repeat testing in a clean profile with local test audio.
