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

- 2026-12-14, private-upload playback boundary: [YouTube Music Help](https://support.google.com/youtubemusic/answer/9716522) documents owner playback on its own service. The [official IFrame API reference](https://developers.google.com/youtube/iframe_api_reference) lists private video among conditions for a not-found playback error; it does not establish a supported route for personal YouTube Music uploads. [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies) prohibit unapproved audiovisual copies and audio/video separation for clients of those APIs. No authorized Folia-native playback path for this content was established. Keep the official watch link and avoid trying unofficial credential or routing workarounds.

- 2026-12-14, Mix provenance: local comparison of `webExplore.cjs`, `ytmApiBridge.cjs` and `ytmCatalog.ts` found that a card read from the signed-in feed opened through the guest route. The fix uses the existing authenticated read only for cards issued by that feed, with no provider endpoint changes or new credentials. An `RD` prefix identifies the queue form, not personalization; no live account claims.

## Wikimedia Commons guest-audio qualification — 2026-12-18

- [MediaWiki Imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo) and [anonymous CORS](https://www.mediawiki.org/wiki/API:Cross-site_requests) support an unsigned, cross-origin file search with license metadata. [Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) requires following each file’s terms and credits.
- An anonymous live Action API search in the File namespace for Mozart’s *Eine kleine Nachtmusik*, filtered to audio, returned HTTP 200 and five recordings. The short attribution/license fields for one [Advent Chamber Orchestra recording](https://commons.wikimedia.org/wiki/File:Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg) identify CC BY-SA 2.0; the license and recorded performance were checked on the file page. The API’s Artist field identifies the composer, **not** the performer. No ambiguous metadata or single-jurisdiction public-domain label is sufficient to authorize automatic playback.
- The official Wikimedia media host answered an anonymous byte-range request with HTTP 206, CORS and Ogg Vorbis data. In a standalone Chromium loopback harness, real CORS search and a user click played the actual remote recording to 1.029 seconds without media error; the browser reported 355.416 seconds of duration before the intentional pause. This was not a Folia or Vercel playback test, nor a full-playback completion.
- Next: prototype a guest source for a small per-recording qualified catalog first. Keep the exact Commons recording link, creator/performer and license visible where playing it. Allow only supported encodings and the official media host, fail closed on unavailable or ambiguous rights, avoid a media proxy, and validate in the actual Folia Web UI before enabling a public source. Commons is an open-recording catalog, not a substitute for a broad commercial service.

The opt-in Folia Web candidate resolves the reviewed active revision on click. In a local Chromium run without a Folia or provider account, the Wikimedia Commons source returned the reviewed recording, showed the performer and CC BY-SA 2.0 link beside the audio controls, and played the original stream to 1.065 seconds. The dialog's Close button detached the player without closing search. The source requires `FOLIA_COMMONS_RECORDINGS_GUEST=true` in the Web gateway and browser support for Ogg Vorbis. It is off by default, holds one approved recording, and is not available on the production site. A protected hosted preview, keyboard/accessibility checks and further approved recordings remain separate milestones.

A second separately reviewed work is [Sérénade mélancolique](https://commons.wikimedia.org/wiki/File:Serenade_Melancolique_-_Tchaikovsky.ogg), performed by Grégor Monlun and recorded/mixed by Cynthia Wong, under CC BY 3.0. Its Commons file page records a review of the original creator-posted license; the live API confirmed this file-specific license independently of the Mozart recording. The signed-out Folia Web candidate found this second work, showed the recording credit and license, played unmocked official media to 1.103 seconds at a reported 625.557-second duration, and removed the audio on dialog close. This expands the opt-in catalog to two recorded works, not an unfiltered catalog. The hosted preview is not yet qualified.

## Web and desktop source parity — 2026-12-18

- The default Web bundle currently derives KuGou, QQ and Audius directly from
  the build's source-selection function. Apple Music is separately gated in
  Web Search; the native Apple companion is not copied to the browser.
  Managed QQ guest catalog discovery does not establish guest full playback.
- YouTube Music and Spotify need provider-specific, authorized browser
  transports, not their Electron login/session code. Bodian, FN Music and
  LX Music have native main-side bridges (LX Music has a separate script
  sandbox); assess permitted, maintainable transports individually rather
  than running those bridges or arbitrary source scripts in a public gateway.
- Navidrome/OpenSubsonic already shares the library client. A browser
  connection still depends on reachable HTTPS, appropriate CORS and the
  user's authorization. Mornye's approved-library adapter is not an
  unrestricted public streaming source. See [Mornye cloud deployment
  choices](../deploy/mornye/README.md).
- Search readiness now uses the same decision rule for Web and desktop.
  A missing backend, unsupported runtime or required sign-in is not a
  successful empty search. The managed QQ guest-search exception applies
  only to Web; an active source stays visible so its actual boundary can
  be explained.

### Hosting decision for a no-card deployment

- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) is the preferred free frontend candidate. The inspected local output contains 1,928 files, about 34 MiB total, with a largest file of about 4.3 MiB. Keep pure static requests on the asset handler; route only the Folia API and runtime descriptor through the application gateway. [Cloudflare SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) documents how to do this without returning a fallback HTML shell for API requests.
- Test with an independent hostname before touching Production. Validate content type and build SHA, deep links, login origin restrictions, API routes, range requests, and track playback. Keep authorized music stream storage separate; a move of frontend assets does not change a Vercel Blob storage meter by itself.
- [Render's no-card Docker service](https://render.com/hosting/docker) is suitable to test a Mornye origin, not maintain SQLite and cache: [free service limits](https://render.com/docs/free) state that it sleeps after 15 minutes idle and has no persistent disk. A Vercel Hobby-only catalog can use managed object storage with approved content (see [Vercel Blob limits](https://vercel.com/docs/vercel-blob/usage-and-pricing)), not unmodified Mornye's persistent runtime or a general commercial music catalog.
