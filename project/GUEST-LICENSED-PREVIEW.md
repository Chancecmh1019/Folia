# Folia guest Web playback QA

The isolated PR #122 Pages alias exposes all ten recordings from Nine Inch Nails' *The Slip* (2008).
Select **Folia 訪客曲庫** and search **Nine Inch Nails** or **The Slip**. The original Folia audio deck,
queue and stage are unchanged. No audio or lyric payloads are bundled and no media is proxied.

[Original recordings and credits](https://freemusicarchive.org/music/Nine_Inch_Nails/The_Slip/)
are attributed to Nine Inch Nails under
[CC Attribution–NonCommercial–ShareAlike 3.0 US](https://creativecommons.org/licenses/by-nc-sa/3.0/us/).
The audio remains unmodified and this isolated test is noncommercial. No claim is made for unrelated music.
Synced lyrics depend on the existing recording-specific lyric lookups; instrumental tracks do not acquire synthetic lyrics.

Each source responded with Range 206 and wildcard CORS. FFprobe measured the full durations below.
FFmpeg decoded non-silent segments at min(35 seconds, one third of duration) and 84% of each recording.

| Track | Full seconds | Earlier mean dBFS | Later mean dBFS |
| --- | ---: | ---: | ---: |
| 999,999 | 85.133 | -26.3 | -22.9 |
| 1,000,000 | 236.199 | -11.5 | -10.3 |
| Letting You | 229.512 | -10.6 | -8.5 |
| Discipline | 259.187 | -11.1 | -7.9 |
| Echoplex | 285.231 | -11.3 | -8.2 |
| Head Down | 295.471 | -11.7 | -15.9 |
| Lights in the Sky | 209.633 | -24.1 | -23.4 |
| Corona Radiata | 453.695 | -18.5 | -14.2 |
| The Four of Us are Dying | 277.629 | -13.1 | -7.8 |
| Demon Seed | 299.494 | -12.5 | -7.7 |
