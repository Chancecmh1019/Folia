# Mornye provider qualification (historical)

**Retired for Folia public Web.** No consumer-service extension qualified for authorized direct Folia playback. The experimental public gateway, frontend source, and on-demand deployment are removed. The results below are evidence, not deployment instructions. Generic private OpenSubsonic support remains independent.

Registry snapshot: [f296e68](https://github.com/mornyeapp/Mornye-Extension/blob/f296e68a18428a94a97df5c65b43efe604abe92f/registry.json), reviewed 2026-12-18 (Asia/Taipei). All 14 packages matched the SHA-256 listed in the registry and the packaged manifests matched their source manifests at that revision. This checks integrity against publisher-declared hashes, not execution, authorization, security, or provider availability. No Mornye extension code was executed or reused in Folia.

| Registry source | Version | Declared capabilities | Qualification boundary |
| --- | --- | --- | --- |
| Spotify Web | 1.10.6 | Metadata | No Mornye live result; use Spotify's supported interfaces separately. |
| Amazon Music | 2.3.21 | Metadata, download | Configurable endpoint; no playback or download qualified. |
| Apple Music | 1.5.8 | Metadata, lyrics, download | Separate Apple iTunes Search API returned two public catalog records without credentials; that did not test this extension, its lyrics, or MusicKit playback. |
| SoundCloud | 1.0.16 | Metadata, download | No live extension test; a Folia integration requires authorized SoundCloud API access. |
| YouTube Music (Spotiflac) | 2.4.9 | Metadata, download | No live extension test; not equivalent to a Folia YouTube Music integration. |
| Deezer | 1.3.12 | Metadata, download | Configurable endpoint; no playback or download qualified. |
| Qobuz Web | 1.2.29 | Metadata, download | Configurable endpoint; no playback or download qualified. |
| TIDAL Web | 1.2.19 | Metadata, download | Configurable endpoint; no playback or download qualified. |
| Bugs Music | 2.0.7 | Metadata | No live extension test; no playback capability declared. |
| Melon Music | 2.0.7 | Metadata | No live extension test; no playback capability declared. |
| Genie Music | 2.0.7 | Metadata | No live extension test; no playback capability declared. |
| JioSaavn | 1.0.10 | Metadata, download | No live extension test; keep artist-authorized playback separate from download. |
| Beatport | 1.0.2 | Metadata, download | No live extension test; commerce previews and owned files are separate. |
| Jellyfin | 1.1.1 | Metadata, lyrics, download | Needs a personal server; no authorized instance has been tested. |

## Session declarations and verification

Six manifests declare both a signed session and a session grant: Amazon Music, Apple Music, Beatport, Deezer, Qobuz Web and TIDAL Web. That is an extension/service protocol, not a Mornye user account. These declarations do not establish which browsing or playback action triggers a challenge. The other eight do not declare a signed session in this snapshot, which is not proof they can play everything without authentication.

## Personal library and human verification

[Mornye-Python OpenSubsonic](https://github.com/mornyeapp/Mornye-Python/blob/0c312873c1dc470dda980d35994b861f2a57a0b5/docs/guide/subsonic.md) is an optional self-hosted library interface, not an account requirement for using Mornye itself. Folia exercises the documented JSON envelope and refuses on-demand synthetic track IDs that could trigger a server-side download. This is verified with fixtures; no live Mornye library has been qualified.

Mornye's [Turnstile test](https://github.com/mornyeapp/Mornye-Python/blob/0c312873c1dc470dda980d35994b861f2a57a0b5/tests/test_solver_turnstile_locate.py) confirms code for handling a challenge exists. It does not show that every extension uses a challenge or that any specific challenge was reached or passed. Folia does not copy the solver. If a permitted provider requires manual verification, record the appearance and successful completion of its official step separately from actual search or playback.

## Live public entry checks · 2026-12-18 (Taipei)

Each registry provider was checked separately against its first-party public entry, without account credentials, with one bounded HTTPS request chain per source. These checks did not execute a Mornye extension or validate its runtime path.

| Source | Live response | What it verifies |
| --- | --- | --- |
| Spotify Web | Official oEmbed returned a title (200) | Public embed metadata for a known track, not Spotify search or playback |
| Amazon Music | Public entry (200) | Website reachable only |
| Apple Music | iTunes Search returned two tracks for the Taiwan storefront (200) | Public catalog lookup only |
| SoundCloud | Public entry (200) | Website reachable only |
| YouTube Music | Unsupported-browser response to the command-line client (200) | Host reachable, not a usable guest player |
| Deezer | Redirected to the availability notice (200) | No catalog access from this runner |
| Qobuz | Access denied (403) | No access from this runner; cause not established |
| TIDAL | Access denied (403) | No access from this runner; cause not established |
| Bugs | Public entry (200) | Website reachable only |
| Melon | Public entry (200) | Website reachable only |
| Genie | Public entry (200) | Website reachable only |
| JioSaavn | Site unavailable (403) | No access from this runner |
| Beatport | Cloudflare challenge response (403 with `cf-mitigated: challenge`) | **First-party verification entrance reached**, not solved; not evidence of the Mornye extension's own verification flow |
| Jellyfin | Official client documentation (200) | Self-hosted service; no library instance tested |

## Live Folia ↔ Mornye-Python private library qualification

Tested locally against the real OpenSubsonic router from the published Mornye-Python 2.3.7 wheel, using a loopback-only, temporary server, a fresh database, an original generated MP3 and a two-line LRC. No provider extension was installed and on-demand downloading was disabled. Folia's unmocked Subsonic client rejected an invalid credential, accepted the dedicated test credential, found the track by search, retrieved matching track and album data, and returned synced lyrics. The media route delivered a byte-identical 2,048-byte range (HTTP 206) and the complete byte-identical MP3 (HTTP 200); FFmpeg decoded the complete file. This qualifies the local service and the shared client, not browser CORS, the graphical player, a remote deployment, or any Mornye registry extension.

## Historical verification: Audius browser playback before removal

Audius is a Folia provider, not a Mornye registry entry. The provider was removed from subsequent Folia builds at the maintainer’s request. A clean, signed-out Chromium test on 2026-12-18 (Taipei) opened the local Folia browser build, used its real search field, selected the Audius source, found track `8ZozM6O`, and clicked the track's play control. The official catalog and track requests returned HTTP 200; the official streaming endpoint redirected to media. Folia's real HTML media element advanced to 1.04 seconds, was not paused, and reported no media error. No API response or audio was mocked. This establishes browser playback start on the candidate, not end-of-track, desktop packaging, lyrics availability, or a deployment to Production.

## Actual Mornye extension runtime · first batch

Loaded the registry's unchanged Bugs Music, Melon Music, and Genie Music extension scripts into Mornye-Python 2.3.7's real JavaScript runtime in a temporary profile. Triggered a live public metadata search for `아이유 좋은 날` without credentials. All three loaded, but none produced search results in this runner: Bugs and Melon reported no HTTP response, and Genie exposed the cause of the configured proxy retry: the runtime correctly refused the runner's loopback proxy. Direct outbound DNS also failed. Do not infer those provider services are down, and do not disable the runtime's private-network protection. The next environment must provide normal authorized public HTTPS egress. These three extensions do not declare playback. Other extensions were not executed this round; their separately recorded first-party entry checks are not runtime results.

A separate read-only request to each official search page with the same query returned HTTP 200 and the query terms in the HTML for Melon and Genie (not a parsed extension result). Bugs returned HTTP 429; no repeat was made. The first-party responses are separate from the three failed in-app searches.

## Separate Web catalog verification: QQ Music

The public Folia production catalog responded to a guest song search for `五月天` with HTTP 200 and track rows. A local Folia browser candidate then selected QQ Music and searched without authenticating. A temporary test harness forwarded only the catalog search request to that same live route; the UI returned 20 real matches and rendered `步步` with artist, album and duration. It did not mock the catalog, request a login, or validate a playable stream. The candidate change is not deployed as part of that test. This is separate from the Mornye extensions.

## Public Folia Web library

The previous host gateway offers a separate, opt-in, anonymous **Public Library** source. It returns only the minimum song metadata and streams original supported audio with single HTTP byte ranges. It does not expose the upstream administration UI, URL proxy, downloads, live metadata-search extensions, or Subsonic credentials. It excludes Mornye's on-demand IDs even if one is mistakenly added to the publication list. Personal OpenSubsonic connections remain independent.

Production activation checklist:

1. Provision a **dedicated** Mornye instance with persistent storage and HTTPS; point it at a collection expressly approved for public playback. Disable on-demand downloads. Restrict access to the admin interface and disable or redact API-key query strings in upstream and reverse-proxy logs.
2. Add server-only `FOLIA_MORNYE_ORIGIN` (an HTTPS origin), `FOLIA_MORNYE_API_KEY` (a dedicated instance key), and `FOLIA_MORNYE_PUBLIC_TRACK_IDS` (explicit comma-separated publication list, max 1,000) to the gateway. Do not set browser or Vite environment variables containing credentials.
3. Set platform rate/traffic limits on `/api/public-library/*` before enabling `FOLIA_MORNYE_PUBLIC=true` for that gateway. Use a separate Preview collection during qualification. Only the enablement flag is emitted to the browser.
4. From a clean visitor session, confirm the source, search by title and artist, start/seek/finish an approved recording, check a private ID returns 404, and verify the production build revision. An unconfigured gateway intentionally responds 503 and does not show the source.

No production catalog, credentials, or hosting are provided by this code.

## On-demand Web mode (separate from a prefilled library)

The retired experimental backend used Mornye's on-demand interface and searches metadata without acquiring audio. Clicking Play fetches the exact approved remote file, with integrity checks, a size cap, a total cache quota and concurrent requests for the same song sharing one acquisition. It remains separate from the private-library connection and accepts neither generic upstream downloads nor caller-supplied URLs. The possible artist-hosted approved file catalog does not imply open access to consumer streaming services.

Verified with real Mornye 2.3.7 and an isolated artist-origin fixture: authenticated search-to-stream passed in the backend. Two concurrent first plays made exactly one origin request, ranges matched original bytes, and the cached song remained searchable. Chromium (signed out) showed the Mornye source in Folia, found the original four-second test recording, made zero media-origin requests during search, fetched it once on first Play, and played to the end. The fixture media server was separate and the Mornye cache started empty. Production and consumer-service audio remain unverified.

## Additional anonymous Web source: hearthis.at

This is separate from Mornye. [Official public read API](https://hearthis.at/api/#search) required neither visitor sign-in nor a developer key. Live anonymous search returned three results with wildcard CORS. The public listen address returned by the service redirected within hearthis.at/app domains to a documented stream host and returned actual MP3 data with HTTP 206 and wildcard CORS. Signed-out Folia Chromium searched a 16-second public audio sample, reopened the current public catalog entry, followed the service's redirects, and advanced the playback clock past 14 seconds (14.025 s). This is a live playback check, not a full-catalog or uninterrupted end-to-end test.

The source is opt-in via `FOLIA_HEARTHIS_GUEST=true` on the previous host gateway. It revalidates the recording immediately before playing, does not fall back to a preview, does not display private or live entries, declines direct audio for fan-restricted entries, and does not persist the API's opaque listen query parameter in Folia song metadata. It receives only output from the public API; no account, proxy, download, or alternate stream endpoint is used. The candidate is not deployed to Production.

## Managed Web QQ guest catalog boundary

The live Folia Production search gateway returned actual guest catalog entries, but its unauthenticated standard-quality audio route returned HTTP 401 `Login required` for the checked sample. The managed previous host backend uses the serverless QQ contract that requires a session for that route. The Folia candidate now leaves the managed QQ guest catalog selectable without changing the active playable source, and shows explicit localized playback sign-in guidance; it does not hide results or change desktop/self-hosted playback. In a clean signed-out Folia browser with Audius as the default, the QQ tab was selectable, the actual same-site Production gateway returned 20 matches for 五月天 via a temporary loopback test relay, and the correct notice was visible. No provider login or QQ full playback was performed.

### Public-facing hearthis.at playback mode

The earlier direct-audio experiment above is superseded in the candidate. [hearthis.at's official embed player](https://hearthis.at/faq/) honors publisher domain restrictions; an anonymous search result does not disclose the publisher's full allowed-origin settings. Folia now opens only the official embed within search (origin referrer preserved), with an official page link if the embed is unavailable. It does not parse or relay raw audio, deliver the service's listen token, claim the provider's playback controls as Folia transport, or add these results to Folia's audio queue. Private/live entries are not listed; known fan-restricted entries use the official page link only.

Chromium used a verified public catalog response as the test fixture after live search was intermittent; the player itself was real and unmocked. The official iframe loaded on the Folia loopback origin, clicked Play returned HTTP 206 actual MP3 and advanced its media clock to 1.021 seconds; closing it removed the iframe without leaving search. Individual publishers' domain restrictions and Production deployment were not independently tested. The four supported interface languages include the source's player and fallback guidance.
