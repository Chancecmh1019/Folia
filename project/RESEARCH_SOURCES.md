# Research sources

- [Folia upstream](https://github.com/chthollyphile/folia-major), v0.8.4: application source and history, tracked under the included AGPL-3.0 license. This distribution does not claim upstream endorsement.
- [Folia documentation upstream](https://github.com/chthollyphile/folia-site): reference only. No site source or content adopted in this milestone.
- [actions/checkout](https://github.com/actions/checkout), v6: used for the dependency-free distribution check, pinned to the reviewed tag's commit. Credentials are not persisted in the checkout.

- [Electron app path documentation](https://www.electronjs.org/docs/latest/api/app#appsetpathname-path) specifies creating the destination and setting sessionData before ready. Adopted early override for separate distribution-owned app and session paths. No dependency added.

- [electron-builder configuration](https://www.electron.build/docs/configuration/) and [NSIS options](https://www.electron.build/docs/nsis/): set an independent application ID for macOS and Windows, and a separate Windows shortcut name. The UI does not offer a custom installation folder; silent installation still requires explicit coexistence validation.
- [MPRIS root interface](https://specifications.freedesktop.org/mpris/latest/Media_Player.html): the Linux media service exposes the independent product name and matching desktop-entry basename under its own bus name. The upstream AUR recipe is retained as historical source, not used for Folia Independent distribution.
- Vite source audit: the inherited build nickname service took a Git commit hash during configuration of builds and previews. Its lookup now requires explicit opt-in, rejects redirects, and is not needed for Folia distribution builds. Browser smoke checks use local content only and block service workers.

- [Chrome DBSC documentation](https://developer.chrome.com/docs/web-platform/device-bound-session-credentials): browser-bound sessions may rotate short-lived cookies; there is no evidence here that DBSC caused the user’s sign-outs. No change to browser security, credential handling or request authorization.

- 2026-12-14, Musixmatch RichSync: the [verified developer workspace](https://www.postman.com/musixmatch-dev) requires an appropriate plan and API key, and its [official track documentation](https://www.postman.com/musixmatch-dev/musixmatch-apis/request/j136ay9/track-subtitle-get) lists a separate RichSync operation. No Folia grant or applicable entitlement was verified. Do not implement against unofficial app credentials, and do not treat the SDK's code license as permission to distribute lyrics.

- 2026-12-14, YouTube Music private uploads: [YouTube Music Help](https://support.google.com/youtubemusic/answer/9716522) states playback is limited to the uploader. The [ytmusicapi upload reference](https://ytmusicapi.readthedocs.io/en/stable/reference/uploads.html) distinguishes the watch video ID from the private entity ID and documents an owner-only album ID. Its source is compatibility evidence, not an authorization to access a private account. Reproduced the loss of the parsed row's top-level ID with Folia's pinned SDK and a synthetic fixture; no private stream credentials, service-account calls or bypass were used.
