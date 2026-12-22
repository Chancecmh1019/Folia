# Upstream triage

Open snapshot on 2026-12-22. Scope is based on the reported component or changed path. A matching surface is not a confirmed reproduction. Port decisions require a separate diff review and regression test.

| Number | Type | Applies and evidence | Priority | Action | Status |
| --- | --- | --- | --- | --- | --- |
| #1538 | PR | Yes, Spotify Connect queue synchronization | P0 | port PR | TODO |
| #1537 | PR | Yes, Hono sync server dependency (sync-server/package-lock.json) | P0 | already fixed, 2e646c09d and 874ca94bc | VERIFIED |
| #1533 | PR | Yes, Apple Music native macOS controls | P2 | port PR | TODO |
| #1532 | PR | Yes, Player gesture conflicts (src/App.tsx) | P2 | port PR | TODO |
| #1528 | PR | Yes, Embedded SYLT parsing and metadata dependency (electron/stageApi.cjs) | P1 | port PR | TODO |
| #1526 | PR | Yes, Grid double click playback (src/components/wall/wallDoubleClick.ts) | P2 | port PR | TODO |
| #1515 | PR | Yes, Lyrics provider rejection handling (sources/qq/core/qqLyricProvider.ts) | P1 | port PR | TODO |
| #1500 | PR | Yes, Bravais special card assertions | P1 | port PR | TODO |
| #1442 | PR | Yes, AutoMix analysis reset race (src/services/audioCache.ts) | P0 | port PR | TODO |
| #1409 | PR | Yes, Visualizer lyric layout (src/components/visualizer/monet/AudioOverlay.tsx) | P2 | port PR | TODO |
| #1350 | PR | Yes, Manual lyric filtering (src/components/modal/lyric-filter/LyricRuleList.tsx) | P1 | port PR | TODO |
| #1345 | PR | Yes, MPRIS media controls (electron/main.cjs) | P2 | port PR | TODO |
| #1258 | PR | Yes, Huawei Music provider (electron/main.cjs) | P2 | port PR | TODO |
| #1223 | PR | Yes, Wall pointer panning (src/components/wall/useWallPointerPan.ts) | P2 | port PR | TODO |
| #1202 | PR | Yes, Explore cover synchronization (src/components/app/home/buildHomeModel.ts) | P2 | port PR | TODO |
| #1201 | PR | Yes, Explore recommendation navigation (src/components/app/home/explore/ExploreLead.tsx) | P2 | port PR | TODO |
| #1200 | PR | Yes, QQ recommendation shelves (src/App.tsx) | P2 | port PR | TODO |
| #1199 | PR | Yes, FM playback history (src/App.tsx) | P0 | port PR | TODO |
| #1177 | PR | No, LX Music provider (electron/main.cjs) | P2 | skip, existing sources/lxmusic implementation | SKIPPED |
| #1118 | PR | Yes, macOS transparent background transitions (electron/main.cjs) | P2 | port PR | TODO |
| #1109 | PR | No, Spotify client playback (electron/backgroundThrottling.cjs) | P2 | skip, existing sources/spotify implementation | SKIPPED |
| #892 | PR | Yes, NetEase read-only routing | P2 | port PR | TODO |
| #859 | PR | Yes, Bravais frame pacing (src/components/wall/useWallPointerPan.ts) | P2 | port PR | TODO |
| #706 | PR | No, Native build workflow (electron/main.cjs) | P2 | skip, different release pipeline | SKIPPED |
| #564 | PR | Yes, NetEase recommendation mode (src/App.tsx) | P2 | port PR | TODO |
| #1531 | Issue | Yes, Theme lyric icon visibility | P2 | fix | TODO |
| #1530 | Issue | Yes, Mod description images | P2 | fix | TODO |
| #1529 | Issue | Yes, Playlist export | P1 | fix | TODO |
| #1521 | Issue | Yes, FN Music access codes | P0 | fix | TODO |
| #1508 | Issue | Yes, kugou account login | P0 | fix | TODO |
| #1504 | Issue | Yes, AI theme request timeout | P2 | fix | TODO |
| #1497 | Issue | Yes, Spotify source options | P2 | fix | TODO |
| #1495 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1488 | Issue | Yes, Empty source Bravais startup | P2 | fix | TODO |
| #1487 | Issue | Yes, Short Bravais windows | P2 | fix | TODO |
| #1486 | Issue | Yes, Bravais special card assertions | P1 | fix | TODO |
| #1478 | Issue | Yes, Lyrics provider exceptions | P1 | fix | TODO |
| #1475 | Issue | Yes, macOS Music queue synchronization | P2 | fix | TODO |
| #1468 | Issue | Yes, QQ instrumental placeholders | P1 | fix | TODO |
| #1466 | Issue | Yes, Japanese metadata and aliases | P1 | fix | TODO |
| #1465 | Issue | Yes, Private tracks and upload albums | P1 | fix | IN_PROGRESS |
| #1458 | Issue | Yes, Folium local cover access | P2 | fix | TODO |
| #1451 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1429 | Issue | Yes, Dia browser discovery on macOS | P0 | fix | TODO |
| #1415 | Issue | Yes, Embedded lyrics and cover mismatch | P1 | fix | TODO |
| #1414 | Issue | Yes, Scroll selection sensitivity | P1 | fix | TODO |
| #1411 | Issue | No, macOS quarantine removal | P2 | skip, preserve OS quarantine | SKIPPED |
| #1407 | Issue | Yes, Apple Music integration | P2 | fix | TODO |
| #1406 | Issue | Yes, Qishui playback | P0 | fix | TODO |
| #1400 | Issue | Yes, OBS mod rendering | P2 | fix | TODO |
| #1399 | Issue | Yes, ytm account login | P0 | fix | BLOCKED on owner diagnostics |
| #1398 | Issue | Yes, ytm account login | P0 | fix | BLOCKED on owner diagnostics |
| #1395 | Issue | Yes, Local album grouping | P1 | fix | TODO |
| #1393 | Issue | Yes, Japanese ruby and translated timing | P1 | fix | TODO |
| #1392 | Issue | Yes, Persistent sign-in | P0 | fix | BLOCKED on owner diagnostics |
| #1382 | Issue | Yes, ytm account login | P0 | fix | BLOCKED on owner diagnostics |
| #1381 | Issue | Yes, Bluetooth audio context after pause | P0 | fix | TODO |
| #1379 | Issue | Yes, Desktop icon contrast | P2 | fix | TODO |
| #1378 | Issue | Yes, Online HiFi output | P2 | fix | TODO |
| #1377 | Issue | Yes, Wall autoplay timing | P2 | fix | TODO |
| #1373 | Issue | Yes, ytm account login | P0 | fix | BLOCKED on owner diagnostics |
| #1370 | Issue | Yes, Folium playback preparation | P2 | fix | TODO |
| #1369 | Issue | Yes, Listening history integration | P2 | fix | TODO |
| #1358 | Issue | Yes, Folium lyric offsets and library access | P2 | fix | TODO |
| #1356 | Issue | Yes, Apple Music quality selection | P2 | fix | TODO |
| #1353 | Issue | Yes, Artist release grouping | P1 | fix | TODO |
| #1347 | Issue | Yes, Crash report without minimal reproduction | P0 | fix | TODO |
| #1346 | Issue | Yes, Startup crash | P0 | fix | TODO |
| #1344 | Issue | No, Redistribution question | P2 | skip, licensing question for maintainers | SKIPPED |
| #1343 | Issue | Yes, Apple Music support | P2 | fix | TODO |
| #1339 | Issue | Yes, QQ subscription playback quality | P2 | fix | TODO |
| #1338 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1332 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1327 | Issue | Yes, Profile reset | P0 | fix | TODO |
| #1326 | Issue | Yes, External audio routing | P2 | fix | TODO |
| #1321 | Issue | Yes, Video export controls | P2 | fix | TODO |
| #1319 | Issue | Yes, macOS access controls | P2 | fix | TODO |
| #1318 | Issue | Yes, Unavailable track fallback | P0 | fix | TODO |
| #1317 | Issue | Yes, qishui account login | P0 | fix | TODO |
| #1316 | Issue | Yes, Unified local and online library | P1 | fix | TODO |
| #1311 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1297 | Issue | Yes, Visualizer scene | P2 | fix | TODO |
| #1294 | Issue | No, External playback resolver API | P2 | skip, no approved external resolver contract | SKIPPED |
| #1290 | Issue | Yes, Apple Music browsing | P2 | fix | TODO |
| #1285 | Issue | Yes, MP3 seek drift | P0 | fix | TODO |
| #1266 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1261 | Issue | Yes, LX Music integration | P2 | fix | TODO |
| #1260 | Issue | Yes, Window visibility shortcut | P2 | fix | TODO |
| #1259 | Issue | Yes, Desktop update proxy | P2 | fix | TODO |
| #1248 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1242 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1237 | Issue | Yes, Random camera motion for lyrics | P1 | fix | TODO |
| #1224 | Issue | Yes, qq account login | P0 | fix | TODO |
| #1220 | Issue | Yes, Artist favorites filter | P1 | fix | TODO |
| #1219 | Issue | Yes, Apple Music listening history | P2 | fix | TODO |
| #1218 | Issue | Yes, First track background initialization | P2 | fix | TODO |
| #1212 | Issue | Yes, Cinema visualizer motion | P2 | fix | TODO |
| #1166 | Issue | Yes, Emby source | P2 | fix | TODO |
| #1156 | Issue | Yes, Coven architecture cleanup | P2 | fix | TODO |
| #1144 | Issue | Yes, Dedicatus policy | P2 | fix | TODO |
| #1125 | Issue | Yes, Player lyric style shortcut | P1 | fix | TODO |
| #1120 | Issue | Yes, Last.fm integration | P2 | fix | TODO |
| #1114 | Issue | Yes, macOS player transition | P2 | fix | TODO |
| #1107 | Issue | Yes, Free Spotify playback | P2 | fix | TODO |
| #1105 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1102 | Issue | Yes, Navidrome server view | P1 | fix | TODO |
| #1100 | Issue | Yes, Navidrome search categories | P1 | fix | TODO |
| #1098 | Issue | Yes, ytm account login | P0 | fix | TODO |
| #1079 | Issue | Yes, Navidrome library navigation | P1 | fix | TODO |
| #1077 | Issue | Yes, OS file associations | P2 | fix | TODO |
| #1075 | Issue | Yes, ytm account login | P0 | fix | TODO |
| #1022 | Issue | Yes, netease account login | P0 | fix | TODO |
| #1008 | Issue | Yes, Huawei Music integration | P2 | fix | TODO |
| #1003 | Issue | Yes, Sign-out and provider-switch races | P0 | fix | IN_PROGRESS |
| #998 | Issue | Yes, qishui account login | P0 | fix | TODO |
| #997 | Issue | Yes, qishui account login | P0 | fix | TODO |
| #978 | Issue | Yes, netease account login | P0 | fix | TODO |
| #957 | Issue | Yes, Bravais wall layout | P2 | fix | TODO |
| #933 | Issue | Yes, Intel Mac playback | P0 | fix | TODO |
| #925 | Issue | Yes, netease account login | P0 | fix | TODO |
| #908 | Issue | Yes, qq account login | P0 | fix | TODO |
| #889 | Issue | Yes, Unplayable track handling | P0 | fix | TODO |
| #883 | Issue | Yes, qishui account login | P0 | fix | TODO |
| #882 | Issue | Yes, qishui account login | P0 | fix | TODO |
| #873 | Issue | Yes, qq account login | P0 | fix | TODO |
| #869 | Issue | Yes, Windows playback position | P2 | fix | TODO |
| #867 | Issue | Yes, Recommendation playback mode | P2 | fix | TODO |
| #850 | Issue | Yes, Folium lyric settings and file access | P2 | fix | TODO |
| #848 | Issue | Yes, Poster lyric ruby | P1 | fix | TODO |
| #843 | Issue | Yes, Bravais high refresh panning | P2 | fix | TODO |
| #826 | Issue | Yes, ytm account login | P0 | fix | TODO |
| #814 | Issue | Yes, qq account login | P0 | fix | TODO |
| #800 | Issue | Yes, Album artist filtering | P1 | fix | TODO |
| #791 | Issue | No, EdgeOne deployment | P2 | skip, different deployment target | SKIPPED |
| #786 | Issue | Yes, WebDAV library | P1 | fix | TODO |
| #773 | Issue | Yes, Linux remote control | P2 | fix | TODO |
| #772 | Issue | Yes, Linux remote control visibility | P2 | fix | TODO |
| #767 | Issue | Yes, netease account login | P0 | fix | TODO |
| #759 | Issue | Yes, YouTube Music browser sign-in | P0 | fix | BLOCKED on owner diagnostics |
| #713 | Issue | Yes, qq account login | P0 | fix | TODO |
| #687 | Issue | Yes, bodian account login | P0 | fix | TODO |
| #681 | Issue | Yes, Windows ARM packaging | P2 | fix | TODO |
| #623 | Issue | Yes, Navidrome subtitles | P1 | fix | TODO |
| #621 | Issue | Yes, OS play command | P0 | fix | TODO |
| #551 | Issue | Yes, External playback session | P2 | fix | TODO |
| #550 | Issue | Yes, Folium queue capabilities | P2 | fix | TODO |
| #547 | Issue | Yes, Cover-based AI theme | P2 | fix | TODO |
| #546 | Issue | Yes, Chorus lyric avatars | P1 | fix | TODO |
| #530 | Issue | Yes, QQ recommendations | P2 | fix | TODO |
| #523 | Issue | Yes, Ximalaya source | P2 | fix | TODO |
| #522 | Issue | Yes, Playback recovery after network and Bluetooth failures | P0 | fix | TODO |
| #505 | Issue | Yes, Kuwo account integration | P2 | fix | TODO |
| #504 | Issue | Yes, NetEase audio library | P1 | fix | TODO |
| #484 | Issue | Yes, QQ login failures | P0 | fix | TODO |
| #474 | Issue | Yes, Fade duration | P2 | fix | TODO |
| #433 | Issue | Yes, Linux GPU file descriptor exhaustion | P0 | fix | TODO |
