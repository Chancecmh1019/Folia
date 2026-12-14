# Folia playlist file format

[繁體中文](folia-playlist-file.md) · **English** · [日本語](folia-playlist-file.ja.md) · [한국어](folia-playlist-file.ko.md)

A Folia playlist exports as a UTF-8 `.folia-playlist.json`. It stores references across sources, not audio. M3U8 export is limited to local paths; add their folders to the [local library](local-library-management.en.md) before import.

## Format and track identity

The [example JSON](examples/example.folia-playlist.json) uses a fictitious provider and demonstrates the structure only. The top-level `format` is `folia-playlist`, the current `version` is integer `1`, and `playlist.entries` contains tracks. Timestamps use milliseconds unless stated otherwise.

| `source` | Reference and import behavior |
| --- | --- |
| `online` | Uses the provider and media IDs in `song.sourceRef`. Entries from disabled or absent providers can be kept, but are not guaranteed to play. |
| `navidrome` | Keeps track IDs without storing server origin or credentials. Playback uses the receiving device's configuration. |
| `local` | Uses relative path, filename, size, and duration to identify a unique track in the indexed library; does not read new folders. |

Local matching tries the complete relative path, then the path without the first folder. Filename-only matching also requires equal size or a duration difference of no more than 1.5 seconds. A matching path is rejected if both supplied size and duration disagree. Track or artist names are not used as guesses. Missing and ambiguous matches appear in the preview.

## Preview, confirmation, and sharing

Limits are 32 MiB and 20,000 entries per file. Unrecognized formats, versions, or structures do not write data. The reader reconstructs known fields and skips invalid entries, separately counting inconsistent track IDs. The user previews the result before choosing to create or merge a playlist; merging does not add duplicate tracks.

Files exclude playback URLs, credentials, custom cover images, and device-local IDs. Public HTTP(S) cover URLs and titles may remain, so review the file before sharing. An imported `origin` is only a source claim. Before the first refresh from that playlist, confirm the provider and playlist ID. The reader does not trust prior confirmation or provider-specific origin data from the file, and the refresh does not remove existing playlist tracks.

## Compatibility

See [foliaPlaylistFile.ts](../src/services/foliaPlaylist/foliaPlaylistFile.ts) for the implementation and limits. Add optional fields where possible. Bump the format version when changing an existing field's meaning or breaking an old parser, and retain an old-version reader. See the [historical technical reference](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/folia-playlist-file.md) and current code for field and migration details.
