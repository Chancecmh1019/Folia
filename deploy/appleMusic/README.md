# Apple Music on Folia Web

The Web gateway can issue a short-lived developer token for Apple's official
MusicKit on the Web. It is disabled by default. When configured, Web Search
shows a dedicated Apple Music panel with explicit authorization, storefront
search and local controls. Closing the panel stops its playback. Browser
fixtures cover the panel without a real subscriber account or live playback.
The desktop companion is independent.

Server-only configuration in the Folia Cloudflare Worker:

- `FOLIA_APPLE_MUSIC_WEB=true` explicitly enables the route.
- `FOLIA_APPLE_MUSIC_WEB_ORIGIN` is one exact HTTPS site origin without a slash.
  Use a separate configuration/key for Preview; do not use a wildcard.
- `FOLIA_APPLE_MUSIC_TEAM_ID` and `FOLIA_APPLE_MUSIC_KEY_ID` come from Apple.
- `FOLIA_APPLE_MUSIC_PRIVATE_KEY` is the MusicKit P-256 media private key,
  stored only in the gateway's secrets. Never place it in Vite, Git, chat, logs
  or client-visible runtime configuration.

The same-origin browser makes a bodyless POST to
`/api/apple-music/developer-token`. The route does not grant CORS access and
returns an origin-bound developer JWT and its expiry, not the signing key or
any listener's credentials. Apply deployment rate and quota controls before
public activation. MusicKit handles each listener's authorization separately.

See [Apple's developer-token documentation](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens)
and [MusicKit on the Web](https://developer.apple.com/musickit/).

## First full-playback acceptance track

Use PENTAGON's September 11, 2026 studio single **겁쟁이 (Coward)**. Search
both `PENTAGON Coward` and `펜타곤 겁쟁이`. Match the artist and the
recording; do not substitute BUZZ's similarly titled recording, a remix,
a cover, a fan upload, a live performance or the music video. The
[artist's release hub](https://orcd.co/coward_pentagon),
[Apple Music song](https://music.apple.com/us/album/coward/6803792434?i=6803792435)
(track `6803792435`, single `6803792434`), and
[Spotify single](https://open.spotify.com/album/4ogA5zxRpWGu1tcjvzEY2v)
are useful catalog references. The Apple catalog page resolved to the US
storefront in this check; Taiwanese storefront and playback availability are
unverified. If unavailable, use Apple’s official equivalent-song lookup
in the listener’s actual storefront before recording a catalog miss. Spotify's embedded artist catalog lists the single track at 3:32.

For each source record catalog match, storefront, sign-in/entitlement,
audible playback, playback progress beyond 30 seconds, pause/resume, seek
and natural completion as separate checks. Test that returning to Folia keeps
the selected track. Use original or separately cleared local audio for
synchronized lyrics, visual effects and captured footage. Do not connect
MusicKit playback to those features unless Apple documentation permits the
use. The catalog `hasLyrics` flag is not an API for obtaining lyrics. See
[Apple Developer Program License Agreement §3.3.6(D)](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/).
Never turn a preview or outbound link into a full-playback pass. Do not embed
the official MV as a stand-in for YouTube Music's studio recording.

The [Mornye registry](https://github.com/mornyeapp/Mornye-Extension/blob/main/registry.json)
is useful for source discovery, not evidence of redistributable streaming.
SoundCloud is eligible for an official player experiment; its catalog search
requires [app credentials](https://developers.soundcloud.com/docs/api/register-app)
and only tracks whose [access is playable](https://developers.soundcloud.com/docs/api/)
can count as full playback. No verified artist-published SoundCloud copy of
this acceptance track has been identified. Use a separate authorized reference
track to test the integration rather than a fan upload.
