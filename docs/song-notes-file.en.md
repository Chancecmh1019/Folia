# Song notes backup format

[繁體中文](song-notes-file.md) · **English** · [日本語](song-notes-file.ja.md) · [한국어](song-notes-file.ko.md)

Use the storage and backup area in Settings to export the notepad's Moments tags, comments, and timestamps as a UTF-8 `.folia-notes.json` file. This is a point-in-time export and import, not live synchronization.

## File layout

The [JSON example](examples/example.folia-notes.json) uses a fictitious provider. The top-level `format` is `folia-song-notes` and the current `version` is integer `1`. The `tags` array contains labels and `songs` holds tracks and notes. A comment's optional `at` is playback time in seconds; without it, the comment is untimed. `createdAt`, `editedAt`, `updatedAt`, and `exportedAt` use milliseconds. Track references use the same format as [Folia playlists](folia-playlist-file.en.md).

Import re-creates internal song keys and comment IDs. Limits are 256 MiB, 200,000 tracks, 32 labels and 1,000 comments per track, 64 characters per label, and 10,000 characters per comment.

## Import and compatibility

The importer verifies the format and previews the changes before the user confirms a write. It adds missing labels and comments without overwriting existing notes or track information. Within one song, comments with identical text and playback time are not duplicated. Unmatched local songs and external-player tracks are skipped. Import uses one transaction; a failed write leaves no partial updates.

The importer also reads setobox Music Notes mod `music-notes` JSON v1 or v2. It can read the same-origin `FoliaMusicNotes` database when present. Folia does not create, upgrade, or write to the mod's database. After confirmation, configured providers may fill missing track details; partial information is kept if that fails. Review comments, labels, and identifiable music information before sharing a backup.

See [songNotesFile.ts](../src/components/song-notes/songNotesFile.ts) and [songNotesService.ts](../src/components/song-notes/songNotesService.ts) for implementation. See the [historical reference](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/song-notes-file.md) for older format and mod-conversion details.
