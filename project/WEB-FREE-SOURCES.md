# Folia Web: free-source acceptance

Keep the established desktop providers separate. A free guest search,
a preview, an external link, or an embedded frame that only loaded its
UI does not qualify as full playback. Do not bypass provider controls
or replace the original recording with a cover or unrelated track.

## Kept and improved

- **SoundCloud official Widget:** public track playback using a canonical
  pasted URL, no shared credentials. A previous real Folia Web Chromium
  run played Forss — “Flickermood” past 30 seconds and paused; a separate
  official Widget probe paused at 33.53 seconds and sought to 60 seconds.
  Its open-source wrapper displays the official iframe. It does not
  provide Folia catalog search, synchronized lyrics or a native full
  queue. No placeholder search is advertised; the track link is retained
  for playback provenance. The Web build can opt out with
  `VITE_FOLIA_SOUNDCLOUD_WIDGET=false`.
- **No new instrumental/curated classical source:** the existing Commons
  experiment remains off by default. The proposed queue and default
  activation were withdrawn after the owner clarified the scope. It is
  not presented as a solution for mainstream music.

## Closed, not in the active integration backlog

| Route | Reason |
| --- | --- |
| Experimental YouTube Web embed | PENTAGON — “Coward” Topic recording and official music video both reported IFrame error 150 in the guest probe; the documented control initialized but its media requests failed in that environment. It was not a usable Folia Web source. The prototype, flag and tests have been removed. Do not retry the same restriction. The established desktop integration is unchanged. [IFrame error reference](https://developers.google.com/youtube/iframe_api_reference#onError) |
| Experimental Apple Music Web | MusicKit full playback requires authorized subscriber access; no viable free full-flow path was verified. Remove the Web dialog and token issuer rather than treat previews as catalog playback. Desktop Apple Music and its authentication remain unchanged. [MusicKit](https://developer.apple.com/musickit/) |
| SoundCloud Web API registration | New official API credentials require Artist Pro. Do not request that access, scrape app keys or share account sessions. The working public Widget is separate and retained. [SoundCloud registration](https://developers.soundcloud.com/docs/api/register-app) |
| Unofficial YouTube audio or Go rehosting | Not a verified free Web entitlement or deployment path. The guest experiments returned catalog matches without the requested full audio; no bypass or relay is pursued. |

Existing Web search integrations are not evidence for guest full audio.
A source needs a labeled, real acceptance pass before it becomes a
default. Never disable or delete a previously working desktop source
merely because its Web counterpart is restricted.

Official reuse references: [Commons licensing](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)
and [MediaWiki imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo).
