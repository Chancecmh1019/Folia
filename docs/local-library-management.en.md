# Manage the Folia local music library

[繁體中文](local-library-management.md) · **English** · [日本語](local-library-management.ja.md) · [한국어](local-library-management.ko.md)

Folia indexes local tracks for browsing, playback, organization, and playlists. Scanning does not upload the original audio to a Folia service. If online enrichment is on, searches may still send terms such as track titles to configured providers. Browser import and playback depend on the environment; the [public Web preview](../README.en.md#downloads-and-release-status) is not a released native installer.

## Import, rescan, and restore access

1. In the local music area, choose Import folder and authorize read access in the directory picker.
2. Wait for scanning and metadata reading. Folders reflect the original directory structure; albums and artists are based on track information and later edits.
3. Reimport the folder to discover new audio, lyrics, or covers. A rescan updates changed entries and reuses unchanged records. Tracks actually removed from disk leave the index.

Browser folder import requires a supported directory picker. If access is revoked after a restart, reauthorize the original folder when prompted. If it was moved or renamed, select its new location. Temporary inaccessibility is not evidence that the audio was deleted.

Browser import recognizes MP3, FLAC, M4A, WAV, OGG, Opus, and AAC filenames; decoding depends on the codec and browser. Electron environments exposing the transcoding fallback can also recognize ALAC, APE, WV, TTA, WMA, AIF/AIFF, CAF, DSF, and DFF. This describes the code, not tested compatibility for a native release. CUE files do not split images into separate tracks.

## Lyrics, covers, and metadata

- Place `track.lrc` or `track.mp3.lrc` next to the audio. The common sidecar types are LRC, VTT, TTML, QRC, YRC, and KRC, in that default order; the order can be changed. Use `track.t.lrc` or `track.t.vtt` for translations. The local track panel can select available sidecar, embedded, imported, or online lyrics.
- Folder covers are checked in order: `cover.png`, `cover.jpg`, `cover.jpeg`. They take precedence over embedded art. Without one, tracks use their own embedded art; tracks on an album may have different covers.
- Manage online enrichment in local library settings. Automatic matching fills missing fields without replacing manually chosen values or usable file tags during normal enrichment. Turning all enrichment off prevents these automatic queries; a manually initiated search is separate.
- Metadata matching and lyric selection are separate. Confirm the recording and duration, then preview and apply metadata or cover art independently. Keep local information if matches are wrong. Marking a track instrumental skips automatic lyric matching; removing the mark restores it, and you can still select available local lyrics.
- Organize, merge, or split artist and album entries by track. Display labels and relationships change the Folia index, not audio tags. Review the scope before restoring file metadata; this is not a full reset of manual library edits.

## Ignore content and remove it from the index

A `.foliaignore` file applies from its own directory down; later rules in the same file take precedence. Common syntax includes `*`, `?`, `**`, a leading `/` for that directory, a trailing `/` for directories, and `!` to reinclude entries.

```gitignore
cache/
*.tmp.mp3
/private.mp3
archive/**/draft?.flac
!keep.tmp.mp3
```

If a parent directory is excluded and no longer scanned, an exception for a child alone cannot restore it. Reinclude the parent first. External changes to rules take effect on the next scan. Editing the file in Folia requires write permission and any prompted confirmation; the preview identifies tracks and playlist references due to be removed.

**Removing a track, subfolder, or imported root from Folia does not delete or change the original audio files.** Folia updates its index and affected local playlist references. Removing a subfolder saves an in-app ignore state without rewriting the on-disk `.foliaignore`; you can restore the folder and rescan, but file-based rules still apply. Reimport a removed root to rebuild the index. Old playlist references are not a backup.

## Playlists, data, and troubleshooting

Playlists contain references, not copies. Import shows a preview; for M3U/M3U8, import the audio folders first. Unmatched, ambiguous, and regular Web URLs are not restored as local tracks. M3U8 export retains only local entries; use [Folia playlist JSON](folia-playlist-file.en.md) for mixed sources. Use the relevant imported root for relative M3U8 paths, or their common parent for multiple roots.

Index, relationship, and cover references are stored locally. The Web app uses OPFS for cover assets, and Electron stores local cover assets under its `userData` directory. Clearing the online cover cache is separate from clearing local cover assets or rebuilding the index. If import is unavailable, check directory picker support. If playback fails after a restart, restore access to the original folder. For a bad match, select a different result or keep local information.

The [previous upstream documentation snapshot](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/local-library-management.md) preserves older labels and workflows as historical reference. Use the behavior of the installed version as the source of truth.
