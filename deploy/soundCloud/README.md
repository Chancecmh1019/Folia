# SoundCloud public catalog candidate

The server adapter follows [SoundCloud's public catalog and Client Credentials
guide](https://developers.soundcloud.com/docs/api/). It only accepts a bounded
search term and checks for `access=playable`; it returns canonical track pages
and metadata, never tokens, streams, download URLs, or private account data.
A playable catalog response does not establish actual playback.

This module is **not** routed or enabled in any deployment. A registered
app ID and confidential secret are needed. Before exposing the search API,
add bounded traffic, persistent token reuse across instances with safe
refresh coordination, and a real first-party public catalog check. The local
cache deduplicates exchanges within one process, not across serverless instances.
Use the official SoundCloud player for authorized playback, then record
catalog match, actual duration, and playback evidence separately.
