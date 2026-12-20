# Folium 2.0 逐成員矩陣（S0）

> 方案：`dev/folium/folium-2-plan.md`。這份矩陣是方案 §10 里 S0 的產物：內部契約 `src/types/onlineMusic.ts` 的每個成員一行，寫明它同步還是非同步、宿主在哪裡讀它、九個內建音源裡誰實現了它、歸到方案 §4.1 的哪個公開能力、現有的測試在哪。
>
> 程式碼位置：分支 `claude/dazzling-chatelet-b5feef`，HEAD `202efe16c`。它比方案的基線 `cb484ffdf` 多兩個提交（`01d90ccd5`、`202efe16c`），這兩個提交沒有動 `src/types/onlineMusic.ts`、`src/services/onlineMusic/`、`src/mods/`、`src/utils/lyrics/`、`electron/`，所以表裡這些檔案的行號對基線同樣成立。它們改過 70 個別的檔案（`src/App.tsx`、播放佇列、資料庫介面等），附錄 A、B 裡這些宿主呼叫方的行號以 HEAD 為準。

## 0. 這份表怎麼來的、怎麼讀

每一列都從程式碼取，沒有照抄方案：

- **成員清單**：`src/types/onlineMusic.ts` 里 `OnlineMusicProvider`、十三個子介面、`LoginLocalService` 和 `ProviderCapabilities` 的每個成員，括號裡是它在契約檔案裡的行號。
- **宿主讀它的地方**：用 tsgo 語言服務（`dev/mcp/ts-code-map/lsp/client.mjs`）對每個成員取全部語義引用，再按引用所在的檔案分開：落在 `omni.ts` 裡的寫成 omni 的方法名（括號裡是 `omni.ts` 的行號；引用在檔案級的輔助函數里時，順著輔助函式找到用它的 omni 方法，寫「經 某函式」）；落在平臺目錄裡的算實現；落在別處的原樣列出檔案和行號。語言服務看不到「按名字取成員」的寫法，這樣的有兩處，手工補進了表（`providerRegistry.ts:85` 的 `askProviderCache`，和第 3 節的 `providerSupports(provider, '名字')`）。
- **內建實現**：九家註冊之後，在 Vitest 裡列出每個子物件執行時的鍵（和 `test/unit/onlineMusic/authMembers.test.ts` 同一個辦法）。九家的 Provider 物件都沒有按執行環境增減成員的寫法，所以這份清單對桌面和網頁版相同。「getter」表示這個成員是取值函式，值隨帳號或執行環境變。
- **公開能力**：方案 §4.1 的能力 id。方案寫明瞭的照方案；方案沒寫明、這裡給了建議的帶 ※，理由都在第 4 節。
- **直接引用它的測試**：語義引用落在 `test/` 和 `dev/probes/`（元件測試用的假音源）裡的檔案，`×` 後面是處數；超過四個檔案的在附錄 C 列全。只經 omni 間接測到它的測試，按 omni 方法列在附錄 A。

記號：

- `omni.xxx`：經 omni 的這個方法讀到。呼叫這個方法的宿主程式碼在附錄 A。
- 〔omni 組裝〕：位置在 `src/services/onlineMusic/account/accountRead.ts`。它不在 `omni.ts` 里，但只由 omni 建出來（`omni.ts:471`），入口是 `omni.readAccount`、`omni.signOutAccount`、`omni.refreshProviderPlaylists`、`omni.accountMoment`，算經 omni。
- ⚠：繞過 omni，直接從登入檔拿 Provider 來讀。這些函式的呼叫方在附錄 B。
- 「模組適配層也給」：實驗介面 `omni.providers` 的適配層（`src/mods/folium/registries/omniProviders.ts:61-141`）給模組音源造的 Provider 裡也有這個成員。

生成這份表用的指令碼是一次性的，沒有入庫。

## 1. 統計與歸類總覽

契約一共 **165 行**（S0 時的數；S6 之后又加了 3 個，見第 9 節）：

| 部分 | 行數 | 其中同步 |
| --- | --- | --- |
| `OnlineMusicProvider` 頂層成員（不含子介面槽位） | 13 | 13（6 個屬性、7 個同步方法） |
| 頂層的子介面槽位（`search`、`playback` 等） | 13 | — |
| 十三個子介面的成員 | 111 | 31（10 個屬性、21 個同步方法），另有 1 個可同步可非同步 |
| `LoginLocalService`（`auth.localService` 指向的物件） | 3 | 2 |
| `ProviderCapabilities` 的開關 | 25 | 25 |

不算開關和槽位，同步方法 30 個、同步屬性 16 個、非同步方法 80 個、可同步可非同步 1 個（`auth.signInRanOut`）。方案 §2 說的「約 30 個同步成員」指的是這 30 個同步方法。

歸類結果（沒有未歸類的成員）：

| 歸到 | 成員數 | 說明 |
| --- | --- | --- |
| 註冊欄位 | 7 | `id`、`displayName`、`mark` 是方案 §4.1 寫明的；`describeFailure` 是 §4.6 說保留的；`shortName`、`shortNameKey`、`getAvailability` 方案的註冊示例裡沒有，※ |
| 宿主推導 | 1 + 25 | `capabilities` 和它的 25 個開關；其中 2 個推導不出來（第 3 節） |
| `search@1` | 3 | |
| `songs@1` | 7 | `playback` 里按 id 取歌的 3 個；`playback.getAvailability`、`getReplacement`、`getPlayedSong` 和頂層的 `getSongPageUrl` 是 ※ |
| 歌曲 DTO | 1 | `songMetadata.getSongMetadata`，※ |
| `playback.audio@1` | 5 | |
| `playback.external@1` | 12 | |
| `reports@1` | 2 | |
| `lyrics@1` | 5 | |
| `auth@1` | 29 | `auth` 的 26 個加 `localService` 的 3 個 |
| `library@1` | 8 | |
| `catalog@1` | 12 | |
| `recommendations@1` | 14 | |
| `explore@1` | 3 | |
| `mutations@1` | 8 | |
| `raw@1` | 6 | |
| 不進公開契約 | 4 | `watch`、`normalizeSong`、`normalizeUser`、`normalizeCollection`，歸不進任何能力，建議見第 4 節 |
| 子接口槽位 | 13 | 各自對應上面的能力 |

方案 §4.1 的能力清單裡，`covers@1` 和 `playback.surface@1` 在現在的契約裡沒有對應的成員：前者的規則現在寫在宿主的 `src/utils/coverUrl.ts`、`coverCache.ts` 里，后者是新增的。§4.7 的 `access`、`crossSource`、`metadataMatch`，§4.4 的 `itemKinds`，§4.2 的 `routeOf` 同樣是新增的宣告，契約裡沒有前身。

## 2. 逐成員表

### 2.1 `OnlineMusicProvider` 頂層

13 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `id`（1150） | 同步屬性·必有 | `omni.getRecommendationPreferences`（169，經 unsupportedPreferences）<br>`omni.saveRecommendationPreferences`（169,1031，經 unsupportedPreferences）<br>`omni.pressSongLike`（332,1511,1515，經 sendSongLike）<br>`omni.getProviderSummaries`（534,536）<br>`omni.getHomeFeed`（938）<br>`omni.setDailyStyle`（995）<br>`omni.playSongExternally`（1128）<br>`omni.pauseExternalPlayback`（1151）<br>`omni.resumeExternalPlayback`（1157）<br>`omni.seekExternalPlayback`（1163）<br>`omni.getExternalPlaybackStatus`（1184）<br>`omni.getAudioSource`（1207）<br>`omni.reportPlayback`（1283）<br>`omni.getLyrics`（1291,1293,1296）<br>`omni.dislikeSong`（1600）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:179,185,256,265,276,290,302`（keptAccount、askWho、failed、readWhole）<br>⚠ `src/services/onlineMusic/providerRegistry.ts:30`（registerOnlineMusicProvider；登入檔自己的函式） | 全部九家；模組適配層也給 | 註冊欄位 `id` | `unit/login/loginModuleKnowsNoPlatform.test.ts`×7<br>`unit/ytm/ytmUltra.test.ts`×5<br>`unit/login/loginDiagnosticReport.test.ts`×3<br>`unit/login/loginView.test.ts`×3<br>等 30 個檔案 46 處（附錄 C） |
| `displayName`（1151） | 同步屬性·必有 | `omni.getProviderSummaries`（537,538）<br>`omni.getProviderLabel`（597） | 全部九家；模組適配層也給 | 註冊欄位 `displayName` | `unit/onlineMusic/providerRegistry.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`dev/probes/collectionGrid.probe.tsx`×1<br>等 21 個檔案 22 處（附錄 C） |
| `shortName`（1152） | 同步屬性·可選 | `omni.getProviderSummaries`（538）<br>`omni.getProviderLabel`（597） | 全部九家；模組適配層也給 | 註冊欄位 ※ | `dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/library/app/useLibraryAccountController.test.ts`×1 |
| `shortNameKey`（1154） | 同步屬性·可選 | `omni.getProviderSummaries`（539） | 除 appleMusic 外的 8 家（8/9） | 註冊欄位（`FoliumText`）※ | 沒有直接引用它的測試 |
| `mark`（1155） | 同步屬性·可選 | `omni.getProviderMark`（652） | 全部九家 | 註冊欄位 `mark` | 沒有直接引用它的測試 |
| `getAvailability`（1156） | 同步·可選 | `omni.getProviderSummaries`（540）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:304`（readWhole）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:69`（isLyricMatchSourceOffered；直接用登入檔） | 全部九家 | 註冊欄位 ※ | `unit/fnmusic/fnmusicProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/onlineMusic/accountRead.test.ts`×1<br>等 6 個檔案 7 處（附錄 C） |
| `watch`（1162） | 同步·可選 | `omni.watchProviders`（663） | netease（1/9） | 不進契約 ※ | `unit/onlineMusic/providerWatch.test.ts`×1 |
| `describeFailure`（1168） | 同步·可選 | `omni.playSongExternally`（229，經 runRequest）<br>`omni.prepareExternalPlaybackQueue`（229，經 runRequest）<br>`omni.pauseExternalPlayback`（229，經 runRequest）<br>`omni.resumeExternalPlayback`（229，經 runRequest）<br>`omni.seekExternalPlayback`（229，經 runRequest）<br>`omni.setExternalPlaybackVolume`（229，經 runRequest）<br>`omni.setExternalPlaybackRepeatOne`（229，經 runRequest）<br>`omni.getExternalPlaybackStatus`（229，經 runRequest）<br>`omni.getAudioSource`（229，經 runRequest）<br>`omni.getSongReplacement`（229，經 runRequest）<br>`omni.getCollectionTracks`（229，經 runRequest） | 除 fnmusic 外的 8 家（8/9） | 註冊欄位（§4.6 保留） | `unit/onlineMusic/kugouProvider.test.ts`×4<br>`unit/onlineMusic/omni.test.ts`×2<br>`unit/qishui/failure.test.ts`×1 |
| `capabilities`（1169） | 同步屬性·必有 | `omni.getProviderSummaries`（541）<br>`omni.getActiveCapabilities`（584）<br>`omni.getProviderCapabilities`（588）<br>⚠ `src/services/onlineMusic/providerRegistry.ts:66`（providerSupports；登入檔自己的函式） | 全部九家；模組適配層也給 | 宿主推導（見第 3 節） | `unit/onlineMusic/omni.test.ts`×22<br>`unit/mod-system/foliumExperimental.test.ts`×6<br>`unit/onlineMusic/qqProvider.test.ts`×6<br>`dev/probes/libraryBehavior/fakeProviders.ts`×3<br>等 28 個檔案 67 處（附錄 C） |
| `normalizeSong`（1170） | 同步·必有 | 宿主不讀 | 全部九家；模組適配層也給 | 不進契約 ※ | `unit/onlineMusic/providerRegistry.test.ts`×4<br>`unit/spotify/spotifyRecommendations.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>等 23 個檔案 27 處（附錄 C） |
| `normalizeUser`（1171） | 同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:192`（keptAccount） | 全部九家 | 不進契約 ※ | `unit/onlineMusic/accountRead.test.ts`×1 |
| `normalizeCollection`（1172） | 同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:196,199`（keptAccount） | 除 fnmusic 外的 8 家（8/9） | 不進契約 ※ | `unit/onlineMusic/neteaseProvider.test.ts`×2<br>`unit/onlineMusic/accountRead.test.ts`×1<br>`unit/onlineMusic/neteaseExplore.test.ts`×1 |
| `getSongPageUrl`（1174） | 同步·可選 | `omni.getSongPageUrl`（1632）<br>⚠ `src/services/onlineMusic/songMetadata.ts:50`（getProviderSongPageUrl；直接用登入檔） | netease、qq、qishui（3/9） | `songs@1` ※ | `unit/onlineMusic/qqProvider.test.ts`×2 |

### 2.2 頂層的子介面槽位

13 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `songMetadata`（1173） | 同步屬性·可選 | ⚠ `src/services/onlineMusic/songMetadata.ts:27`（getProviderSongMetadata；直接用登入檔） | 除 appleMusic、fnmusic 外的 7 家（7/9） | 歌曲 DTO（§4.3） | `unit/onlineMusic/kugouProvider.test.ts`×1 |
| `search`（1175） | 同步屬性·可選 | `omni.searchSongs`（604,605）<br>`omni.searchProviderSongs`（616,617）<br>`omni.getProviderSearchKinds`（624,625）<br>`omni.searchProviderCollections`（642）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:126`（platformAccess；直接用登入檔）<br>⚠ `src/services/localMusicService.ts:1429`（matchLyrics；直接用登入檔，寫死 netease） | 全部九家；模組適配層也給 | `search@1` | `unit/onlineMusic/kugouProvider.test.ts`×13<br>`unit/spotify/spotifyProvider.test.ts`×7<br>`unit/lyrics/autoMatchBestLyric.test.ts`×4<br>`unit/onlineMusic/neteaseProvider.test.ts`×4<br>等 19 個檔案 52 處（附錄 C） |
| `playback`（1176） | 同步屬性·可選 | `omni.resolveAudioQuality`（109，經 audioQualityLevelsOf）<br>`omni.getAudioSource`（109,1210,1230，經 audioQualityLevelsOf）<br>`omni.getAudioQualityLevels`（109，經 audioQualityLevelsOf）<br>`omni.getSongDetail`（1066）<br>`omni.getSongDetails`（1082）<br>`omni.canPlaySong`（1116）<br>`omni.previewNoticeKey`（1257）<br>`omni.getSongAvailability`（1326）<br>`omni.getSongReplacement`（1333）<br>⚠ `src/services/onlineMusic/providerRegistry.ts:78,85,99`（keepsOwnSongAudio、askProviderCache、canPlayOnlineMusicSong；登入檔自己的函式）<br>⚠ `src/services/onlineMusic/songAvailability.ts:16,42,51`（getSongAvailability、getSongReplacement、askPlayedSong；直接用登入檔） | 除 appleMusic 外的 8 家（8/9）；模組適配層也給 | `songs@1` + `playback.audio@1` | `unit/onlineMusic/qqProvider.test.ts`×45<br>`unit/onlineMusic/kugouProvider.test.ts`×20<br>`unit/onlineMusic/neteaseProvider.test.ts`×18<br>`unit/onlineMusic/omni.test.ts`×13<br>等 16 個檔案 128 處（附錄 C） |
| `externalPlayback`（1178） | 同步屬性·可選 | `omni.canPlaySong`（1116）<br>`omni.playSongExternally`（1127,1130）<br>`omni.adoptExternalPlayback`（1136）<br>`omni.isExternalPlaybackPrepared`（1140）<br>`omni.prepareExternalPlaybackQueue`（1145,1146）<br>`omni.pauseExternalPlayback`（1151,1152）<br>`omni.resumeExternalPlayback`（1157,1158）<br>`omni.seekExternalPlayback`（1163,1164）<br>`omni.setExternalPlaybackVolume`（1170,1171）<br>`omni.setExternalPlaybackRepeatOne`（1177）<br>`omni.getExternalPlaybackStatus`（1184,1185）<br>`omni.isExternalPlaybackStatusForSong`（1189）<br>⚠ `src/services/onlineMusic/providerRegistry.ts:100,106`（canPlayOnlineMusicSong、canPlaySongExternally；登入檔自己的函式） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×13<br>`unit/appleMusic/appleMusicRadio.test.ts`×5<br>`unit/appleMusic/appleMusicAvailability.test.ts`×2<br>`unit/appleMusic/appleMusicLibrarySongs.test.ts`×2 |
| `playbackReports`（1179） | 同步屬性·可選 | `omni.canReportPlayback`（1277,1278）<br>`omni.reportPlayback`（1283,1284） | netease（1/9） | `reports@1` | `unit/onlineMusic/neteaseProvider.test.ts`×6<br>`unit/onlineMusic/omni.test.ts`×2 |
| `lyrics`（1180） | 同步屬性·可選 | `omni.getLyrics`（1291,1294）<br>`omni.getChorusRanges`（1306）<br>`omni.prefersOwnWordByWordLyrics`（1312）<br>`omni.getLyricSearchAlias`（1317）<br>`omni.getAlternateArtistName`（1322）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:111,127`（fetchAmllDbCandidateLyrics、platformAccess；直接用登入檔）<br>⚠ `src/utils/lyrics/autoMatchBestLyric.ts:33,443,496`（getProviderChorusRanges、matchUnderArtist、autoMatchBestLyric；直接用登入檔）<br>⚠ `src/services/localMusicService.ts:1473`（matchLyrics；直接用登入檔，寫死 netease） | 全部九家；模組適配層也給 | `lyrics@1` | `unit/ytm/ytmProvider.test.ts`×8<br>`unit/onlineMusic/kugouProvider.test.ts`×5<br>`unit/appleMusic/appleMusicProvider.test.ts`×3<br>`unit/lyrics/autoMatchBestLyric.test.ts`×3<br>等 14 個檔案 40 處（附錄 C） |
| `auth`（1181） | 同步屬性·可選 | `omni.getLoginTexts`（657）<br>`omni.getLoginLocalService`（669）<br>`omni.getLoginMethods`（674）<br>`omni.resolveLoginMethods`（678）<br>`omni.getLoginForm`（686）<br>`omni.submitLoginForm`（691）<br>`omni.startLogin`（699）<br>`omni.confirmsLoginInBrowser`（709）<br>`omni.opensLoginPageItself`（715）<br>`omni.openLoginPage`（719）<br>`omni.checkLogin`（725）<br>`omni.cancelLogin`（732）<br>`omni.getLoginDiagnostics`（738）<br>`omni.canRunLoginSelfCheck`（747）<br>`omni.runLoginSelfCheck`（751）<br>`omni.checksAfterLogin`（756）<br>`omni.checkAfterLogin`（761）<br>`omni.hasSetup`（766）<br>`omni.getSetup`（770）<br>`omni.runSetupAction`（774）<br>`omni.getLoginTtlMs`（781）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:180,259,276,305,312,508,513,534`（keptAccount、askWho、readWhole、readAtHome、signOut） | 全部九家 | `auth@1` | `unit/onlineMusic/qqProvider.test.ts`×40<br>`unit/onlineMusic/neteaseProvider.test.ts`×16<br>`unit/ytm/ytmProvider.test.ts`×11<br>`unit/onlineMusic/kugouProvider.test.ts`×9<br>等 22 個檔案 130 處（附錄 C） |
| `library`（1182） | 同步屬性·可選 | `omni.isSongLiked`（195，經 likeSourceOf）<br>`omni.pressSongLike`（195，經 likeSourceOf）<br>`omni.endLikedListRead`（195,438，經 likeSourceOf/likedChecks）<br>`omni.songsInPlay`（195,438，經 likeSourceOf/likedChecks）<br>`omni.accountMoment`（438,491，經 likedChecks/accountMoments）<br>`omni.addSongsToPlaylist`（438，經 likedChecks）<br>`omni.readAccount`（438，經 likedChecks）<br>`omni.signOutAccount`（438，經 likedChecks）<br>`omni.refreshProviderPlaylists`（438，經 likedChecks）<br>`omni.getUserPlaylists`（786）<br>`omni.getUserAlbums`（900）<br>`omni.getLikedSongIds`（905）<br>`omni.getProviderLikedSongIds`（909）<br>`omni.getCloudCollection`（913）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:147,151,373,376,383,386,397,401`（playlistsOf、readWhole） | 全部九家 | `library@1` | `unit/onlineMusic/qqProvider.test.ts`×25<br>`unit/onlineMusic/kugouProvider.test.ts`×21<br>`unit/spotify/spotifyProvider.test.ts`×14<br>`unit/onlineMusic/neteaseProvider.test.ts`×10<br>等 12 個檔案 89 處（附錄 C） |
| `catalog`（1183） | 同步屬性·可選 | `omni.getCollectionTracks`（1340,1343,1348,1354,1366）<br>`omni.getAlbumDetail`（1371）<br>`omni.getCollectionDetail`（1375）<br>`omni.getArtistDetail`（1382）<br>`omni.getArtistSongs`（1386）<br>`omni.getArtistAlbums`（1390）<br>`omni.getSubscriptionStatus`（1396）<br>`omni.canResolveCatalogRef`（1608）<br>`omni.resolveCatalogRefs`（1615）<br>⚠ `src/services/onlineMusic/catalogRefs.ts:30,100,124,171`（canResolveSongCatalogRef、resolveSongCatalogRef、resolveSongCatalogRefSet、resolveCollectionArtistCatalogId；直接用登入檔） | 全部九家 | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×56<br>`unit/ytm/ytmProvider.test.ts`×30<br>`unit/onlineMusic/kugouProvider.test.ts`×17<br>`unit/onlineMusic/neteaseProvider.test.ts`×15<br>等 13 個檔案 151 處（附錄 C） |
| `recommendations`（1184） | 同步屬性·可選 | `omni.supportsRecommendationPreferences`（164,165，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferenceEntries`（164,165,1010，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferences`（164,165,1017，經 hasRecommendationPreferences）<br>`omni.saveRecommendationPreferences`（164,165,1028，經 hasRecommendationPreferences）<br>`omni.supportsDailySongs`（592）<br>`omni.canDislikeSong`（872）<br>`omni.canDislikeCollectionSongs`（879）<br>`omni.getHomeFeed`（924）<br>`omni.getPersonalFmCatalog`（952）<br>`omni.getPersonalFmStationCatalog`（957）<br>`omni.getPersonalFm`（961）<br>`omni.getDailySongs`（965）<br>`omni.getRecommendationHistory`（969）<br>`omni.getRecommendationHistoryDates`（973）<br>`omni.getRecommendationHistorySongs`（977）<br>`omni.getDailyStyleGroups`（983）<br>`omni.getDailyStyleSongs`（988）<br>`omni.setDailyStyle`（994,996）<br>`omni.dislikeSong`（1599,1602） | 除 fnmusic 外的 8 家（8/9） | `recommendations@1` | `unit/onlineMusic/kugouProvider.test.ts`×10<br>`unit/spotify/spotifyRecommendations.test.ts`×5<br>`unit/onlineMusic/bodianProvider.test.ts`×4<br>`dev/probes/libraryBehavior/fakeProviders.ts`×3<br>等 16 個檔案 39 處（附錄 C） |
| `explore`（1185） | 同步屬性·可選 | `omni.supportsExplore`（1046）<br>`omni.getExploreFeed`（1052）<br>`omni.getExploreSectionItems`（1056）<br>`omni.exploreSongsShownAs`（1061） | netease、qq、ytm、spotify、qishui（5/9） | `explore@1` | `unit/ytm/ytmProvider.test.ts`×36<br>`unit/spotify/spotifyProvider.test.ts`×16<br>`unit/ytm/ytmOmni.test.ts`×2<br>`dev/probes/exploreSurface.probe.tsx`×1<br>等 6 個檔案 57 處（附錄 C） |
| `mutations`（1186） | 同步屬性·可選 | `omni.pressSongLike`（332,347,1511，經 sendSongLike）<br>`omni.getPlaylistsForSong`（818,825）<br>`omni.canAddSongToPlaylist`（835）<br>`omni.canCreatePlaylistForSong`（843）<br>`omni.canLikeSong`（852）<br>`omni.canEditCollectionTracks`（860,863,864）<br>`omni.canSubscribeCollection`（888,892,896）<br>`omni.subscribe`（1400）<br>`omni.updateCollectionTracks`（1414）<br>`omni.createPlaylistWithSongs`（1435）<br>`omni.addSongsToPlaylist`（1472） | 全部九家 | `mutations@1` | `unit/onlineMusic/kugouProvider.test.ts`×22<br>`unit/ytm/ytmProvider.test.ts`×20<br>`unit/onlineMusic/omni.test.ts`×16<br>`unit/spotify/spotifyProvider.test.ts`×5<br>等 13 個檔案 75 處（附錄 C） |
| `raw`（1188） | 同步屬性·可選 | `omni.getRawRequestInfo`（1640）<br>`omni.describeRawEndpoint`（1646）<br>`omni.checkRawParams`（1652）<br>`omni.requestProviderRaw`（1664） | netease（1/9） | `raw@1` | 沒有直接引用它的測試 |

### 2.3 `search`（`OnlineSearchProvider`）

3 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `searchSongs`（385） | 非同步·必有 | `omni.searchSongs`（253,254，經 searchWith）<br>`omni.searchProviderSongs`（253,254，經 searchWith）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:126`（platformAccess；直接用登入檔）<br>⚠ `src/services/localMusicService.ts:1429`（matchLyrics；直接用登入檔，寫死 netease） | 全部九家；模組適配層也給 | `search@1` | `unit/onlineMusic/omni.test.ts`×48<br>`unit/onlineMusic/kugouProvider.test.ts`×11<br>`unit/spotify/spotifyProvider.test.ts`×7<br>`unit/onlineMusic/omniSearchCollections.test.ts`×6<br>等 12 個檔案 87 處（附錄 C） |
| `searchAlbums`（390） | 非同步·可選 | `omni.getProviderSearchKinds`（628）<br>`omni.searchProviderCollections`（644） | netease、kugou、qq、ytm（4/9） | `search@1` | `unit/onlineMusic/omniSearchCollections.test.ts`×5<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/onlineMusic/neteaseProvider.test.ts`×1 |
| `searchPlaylists`（395） | 非同步·可選 | `omni.getProviderSearchKinds`（629）<br>`omni.searchProviderCollections`（645） | netease、kugou、qq、ytm、qishui（5/9） | `search@1` | `unit/onlineMusic/omniSearchCollections.test.ts`×3<br>`unit/qishui/adapter.test.ts`×2<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/onlineMusic/neteaseProvider.test.ts`×1 |

### 2.4 `playback`（`OnlinePlaybackProvider`）

11 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getSongDetail`（403） | 非同步·必有 | `omni.getSongDetail`（1066）<br>`omni.getSongDetails`（1104） | 除 appleMusic 外的 8 家（8/9）；模組適配層也給 | `songs@1` | `unit/onlineMusic/omni.test.ts`×12<br>`unit/onlineMusic/qqProvider.test.ts`×12<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/omniAudioFailure.test.ts`×1<br>等 7 個檔案 29 處（附錄 C） |
| `getSongDetails`（410） | 非同步·可選 | `omni.getSongDetails`（1085） | netease、qq（2/9） | `songs@1` | `unit/onlineMusic/qqProvider.test.ts`×6<br>`unit/onlineMusic/neteaseProvider.test.ts`×3<br>`unit/onlineMusic/omni.test.ts`×3 |
| `songDetailsPerRequest`（417） | 同步屬性·可選 | `omni.getSongDetails`（1087） | netease、qq（2/9） | `songs@1` | `unit/onlineMusic/neteaseProvider.test.ts`×1<br>`unit/onlineMusic/omni.test.ts`×1<br>`unit/onlineMusic/qqProvider.test.ts`×1 |
| `getAudioSource`（419） | 非同步·必有 | `omni.getAudioSource`（1210） | 除 appleMusic 外的 8 家（8/9）；模組適配層也給 | `playback.audio@1` | `unit/onlineMusic/qqProvider.test.ts`×24<br>`unit/onlineMusic/kugouProvider.test.ts`×20<br>`unit/onlineMusic/omni.test.ts`×12<br>`unit/onlineMusic/neteaseProvider.test.ts`×6<br>等 13 個檔案 78 處（附錄 C） |
| `audioQualityLevels`（429） | 同步屬性·可選 | `omni.resolveAudioQuality`（109，經 audioQualityLevelsOf）<br>`omni.getAudioSource`（109,1230，經 audioQualityLevelsOf）<br>`omni.getAudioQualityLevels`（109，經 audioQualityLevelsOf） | ytm、spotify、qishui、fnmusic（4/9）；ytm 是 getter | `playback.audio@1` | `unit/ytm/ytmUltra.test.ts`×4<br>`unit/fnmusic/fnmusicProvider.test.ts`×1<br>`unit/onlineMusic/omni.test.ts`×1<br>`unit/services/onlineAudioLevelCache.test.ts`×1<br>等 5 個檔案 8 處（附錄 C） |
| `previewNoticeKey`（435） | 同步屬性·可選 | `omni.previewNoticeKey`（1257） | qishui（1/9） | `playback.audio@1` | 沒有直接引用它的測試 |
| `getAvailability`（436） | 同步·可選 | `omni.getSongAvailability`（1326）<br>⚠ `src/services/onlineMusic/songAvailability.ts:16`（getSongAvailability；直接用登入檔） | netease、bodian、qishui（3/9） | `songs@1` ※ | `unit/onlineMusic/neteaseProvider.test.ts`×6<br>`unit/qishui/capabilities.test.ts`×4<br>`unit/onlineMusic/bodianProvider.test.ts`×2<br>`unit/qishui/explore.test.ts`×2<br>等 8 個檔案 18 處（附錄 C） |
| `getReplacement`（437） | 非同步·可選 | `omni.getSongReplacement`（1333）<br>⚠ `src/services/onlineMusic/songAvailability.ts:42`（getSongReplacement；直接用登入檔） | netease（1/9） | `songs@1` ※ | `unit/onlineMusic/neteaseProvider.test.ts`×2<br>`unit/onlineMusic/providerRegistry.test.ts`×1 |
| `getPlayedSong`（442） | 非同步·可選 | ⚠ `src/services/onlineMusic/songAvailability.ts:52`（askPlayedSong；直接用登入檔） | ytm（1/9） | `songs@1` ※ | 沒有直接引用它的測試 |
| `keepAudio`（448） | 非同步·可選 | ⚠ `src/services/onlineMusic/providerRegistry.ts:79,85`（keepsOwnSongAudio、askProviderCache（按名字取成員）← keepProviderSongAudio:95；登入檔自己的函式） | spotify（1/9） | `playback.audio@1` | 沒有直接引用它的測試 |
| `hasKeptAudio`（450） | 非同步·可選 | ⚠ `src/services/onlineMusic/providerRegistry.ts:79,85`（keepsOwnSongAudio、askProviderCache（按名字取成員）← hasProviderKeptSongAudio:92；登入檔自己的函式） | spotify（1/9） | `playback.audio@1` | 沒有直接引用它的測試 |

### 2.5 `externalPlayback`（`OnlineExternalPlaybackProvider`）

12 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `canPlay`（503） | 同步·可選 | `omni.canPlaySong`（1116）<br>⚠ `src/services/onlineMusic/providerRegistry.ts:100`（canPlayOnlineMusicSong；登入檔自己的函式） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicLibrarySongs.test.ts`×2<br>`unit/appleMusic/appleMusicAvailability.test.ts`×1<br>`unit/appleMusic/appleMusicRadio.test.ts`×1 |
| `prepareNext`（505） | 非同步·可選 | `omni.prepareExternalPlaybackQueue`（1145,1146） | appleMusic（1/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×8<br>`unit/appleMusic/appleMusicRadio.test.ts`×1 |
| `isPrepared`（507） | 同步·可選 | `omni.isExternalPlaybackPrepared`（1140） | appleMusic（1/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×1 |
| `play`（509） | 非同步·必有 | `omni.playSongExternally`（1130） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×7<br>`unit/appleMusic/appleMusicAvailability.test.ts`×1<br>`unit/appleMusic/appleMusicRadio.test.ts`×1<br>`unit/spotify/spotifySetup.test.ts`×1 |
| `adopt`（514） | 同步·可選 | `omni.adoptExternalPlayback`（1136） | appleMusic（1/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×3 |
| `pause`（515） | 非同步·必有 | `omni.pauseExternalPlayback`（1152） | spotify、appleMusic（2/9） | `playback.external@1` | 沒有直接引用它的測試 |
| `resume`（516） | 非同步·必有 | `omni.resumeExternalPlayback`（1158） | spotify、appleMusic（2/9） | `playback.external@1` | 沒有直接引用它的測試 |
| `seek`（517） | 非同步·必有 | `omni.seekExternalPlayback`（1164） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×1<br>`unit/appleMusic/appleMusicRadio.test.ts`×1 |
| `setVolume`（519） | 非同步·可選 | `omni.setExternalPlaybackVolume`（1170,1171） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/spotify/spotifySetup.test.ts`×1 |
| `setRepeatOne`（526） | 非同步·可選 | `omni.setExternalPlaybackRepeatOne`（1178,1179） | spotify、appleMusic（2/9） | `playback.external@1` | 沒有直接引用它的測試 |
| `getStatus`（528） | 非同步·必有 | `omni.getExternalPlaybackStatus`（1185） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×25<br>`unit/spotify/spotifySetup.test.ts`×2 |
| `isStatusForSong`（530） | 同步·必有 | `omni.isExternalPlaybackStatusForSong`（1189） | spotify、appleMusic（2/9） | `playback.external@1` | `unit/appleMusic/appleMusicProvider.test.ts`×2<br>`unit/spotify/spotifySetup.test.ts`×2<br>`unit/appleMusic/appleMusicRadio.test.ts`×1 |

### 2.6 `playbackReports`（`OnlinePlaybackReportProvider`）

2 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `canReport`（472） | 同步·可選 | `omni.canReportPlayback`（1278） | netease（1/9） | `reports@1` | `unit/onlineMusic/neteaseProvider.test.ts`×1<br>`unit/onlineMusic/omni.test.ts`×1 |
| `reportPlayback`（473） | 非同步·必有 | `omni.reportPlayback`（1284） | netease（1/9） | `reports@1` | `unit/onlineMusic/neteaseProvider.test.ts`×5<br>`unit/onlineMusic/omni.test.ts`×2 |

### 2.7 `lyrics`（`OnlineLyricsProvider`）

5 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getSearchAlias`（537） | 非同步·可選 | `omni.getLyricSearchAlias`（1317） | kugou、qq、bodian、appleMusic（4/9） | `lyrics@1` | `unit/onlineMusic/bodianProvider.test.ts`×2<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>`unit/onlineMusic/qqProvider.test.ts`×2 |
| `getLyrics`（538） | 非同步·必有 | `omni.getLyrics`（1294）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:127`（platformAccess；直接用登入檔）<br>⚠ `src/services/localMusicService.ts:1473`（matchLyrics；直接用登入檔，寫死 netease） | 全部九家；模組適配層也給 | `lyrics@1` | `unit/ytm/ytmProvider.test.ts`×6<br>`unit/appleMusic/appleMusicProvider.test.ts`×3<br>`unit/mod-system/foliumExperimental.test.ts`×3<br>`unit/spotify/spotifyProvider.test.ts`×3<br>等 10 個檔案 23 處（附錄 C） |
| `prefersOwnWordByWord`（546） | 同步屬性·可選 | `omni.prefersOwnWordByWordLyrics`（1312）<br>⚠ `src/utils/lyrics/autoMatchBestLyric.ts:443,496`（matchUnderArtist、autoMatchBestLyric；直接用登入檔） | appleMusic（1/9） | `lyrics@1` | 沒有直接引用它的測試 |
| `getChorusRanges`（547） | 非同步·可選 | `omni.getChorusRanges`（1306）<br>⚠ `src/utils/lyrics/lyricMatchSources.ts:111`（fetchAmllDbCandidateLyrics；直接用登入檔）<br>⚠ `src/utils/lyrics/autoMatchBestLyric.ts:33`（getProviderChorusRanges；直接用登入檔） | netease、kugou（2/9） | `lyrics@1` | `unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/onlineMusic/omni.test.ts`×1 |
| `getAlternateArtistName`（549） | 非同步·可選 | `omni.getAlternateArtistName`（1322） | netease、ytm（2/9） | `lyrics@1` | `unit/onlineMusic/neteaseProvider.test.ts`×2<br>`unit/ytm/ytmProvider.test.ts`×2 |

### 2.8 `songMetadata`（`OnlineSongMetadataProvider`）

1 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getSongMetadata`（553） | 同步·必有 | ⚠ `src/services/onlineMusic/songMetadata.ts:27`（getProviderSongMetadata；直接用登入檔） | 除 appleMusic、fnmusic 外的 7 家（7/9） | 歌曲 DTO（§4.3）※ | `unit/onlineMusic/kugouProvider.test.ts`×1 |

### 2.9 `auth`（`OnlineAuthProvider`）

26 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getLoginStatus`（731） | 非同步·必有 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:259`（askWho） | 全部九家 | `auth@1` | `unit/onlineMusic/accountRead.test.ts`×35<br>`unit/onlineMusic/qqProvider.test.ts`×14<br>`unit/onlineMusic/neteaseProvider.test.ts`×9<br>`unit/ytm/ytmUltra.test.ts`×5<br>等 12 個檔案 79 處（附錄 C） |
| `logout`（737） | 非同步·必有 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:534`（signOut） | 全部九家 | `auth@1` | `unit/onlineMusic/accountRead.test.ts`×6<br>`unit/onlineMusic/kugouQqSignOut.test.ts`×5<br>`unit/onlineMusic/qqProvider.test.ts`×3<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>等 10 個檔案 24 處（附錄 C） |
| `signInRanOut`（744） | 同步或非同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:276`（askWho） | 除 bodian、spotify、fnmusic 外的 6 家（6/9） | `auth@1` | `unit/onlineMusic/accountRead.test.ts`×2<br>`unit/qishui/explore.test.ts`×2<br>`unit/onlineMusic/neteaseAccountKept.test.ts`×1<br>`unit/ytm/ytmProvider.test.ts`×1 |
| `showsKeptAccountAtStart`（751） | 同步屬性·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:312`（readWhole） | netease、kugou、qq、appleMusic（4/9） | `auth@1` | 沒有直接引用它的測試 |
| `oldKeptAccount`（756） | 非同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:181,182`（keptAccount） | netease（1/9） | `auth@1` | `unit/onlineMusic/accountRead.test.ts`×2<br>`unit/onlineMusic/neteaseAccountKept.test.ts`×2 |
| `forgetOldKeptAccount`（762） | 非同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:186`（keptAccount） | netease（1/9） | `auth@1` | `unit/onlineMusic/neteaseAccountKept.test.ts`×1 |
| `getLoginTexts`（764） | 同步·可選 | `omni.getLoginTexts`（657） | 全部九家 | `auth@1` | `unit/ytm/ytmProvider.test.ts`×1 |
| `localService`（766） | 同步屬性·可選 | `omni.getLoginLocalService`（669） | netease（1/9） | `auth@1` | 沒有直接引用它的測試 |
| `getLoginMethods`（767） | 同步·可選 | `omni.getLoginMethods`（674）<br>`omni.resolveLoginMethods`（680） | qq（1/9） | `auth@1` | `dev/probes/accountBehavior/fakeAuthProviders.ts`×1 |
| `resolveLoginMethods`（769） | 非同步·可選 | `omni.resolveLoginMethods`（680） | qq、spotify（2/9） | `auth@1` | `unit/spotify/spotifySetup.test.ts`×2<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1 |
| `startLogin`（770） | 非同步·可選 | `omni.startLogin`（700,702） | 全部九家 | `auth@1` | `unit/ytm/ytmProvider.test.ts`×8<br>`unit/onlineMusic/qqProvider.test.ts`×4<br>`unit/appleMusic/appleMusicProvider.test.ts`×3<br>`unit/onlineMusic/neteaseProvider.test.ts`×2<br>等 9 個檔案 23 處（附錄 C） |
| `getLoginForm`（773） | 同步·可選 | `omni.getLoginForm`（686） | fnmusic（1/9） | `auth@1` | 沒有直接引用它的測試 |
| `submitLoginForm`（774） | 非同步·可選 | `omni.submitLoginForm`（692,693） | fnmusic（1/9） | `auth@1` | 沒有直接引用它的測試 |
| `describeLoginFailure`（777） | 同步·可選 | `omni.submitLoginForm`（213，經 runLoginStep）<br>`omni.startLogin`（213，經 runLoginStep）<br>`omni.openLoginPage`（213，經 runLoginStep）<br>`omni.checkLogin`（213，經 runLoginStep） | 除 bodian 外的 8 家（8/9） | `auth@1` | `unit/ytm/ytmProvider.test.ts`×4<br>`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1<br>`unit/qishui/adapter.test.ts`×1 |
| `createQr`（778） | 非同步·可選 | `omni.startLogin`（700,703）<br>`omni.confirmsLoginInBrowser`（710） | netease、kugou、qq、bodian、qishui（5/9） | `auth@1` | `unit/onlineMusic/neteaseProvider.test.ts`×2<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/onlineMusic/qqProvider.test.ts`×1<br>等 6 個檔案 7 處（附錄 C） |
| `openLoginPage`（782） | 非同步·可選 | `omni.startLogin`（700）<br>`omni.confirmsLoginInBrowser`（710）<br>`omni.openLoginPage`（720,721） | ytm、spotify、appleMusic（3/9） | `auth@1` | `unit/ytm/ytmProvider.test.ts`×1 |
| `opensLoginPageItself`（785） | 同步·可選 | `omni.opensLoginPageItself`（715） | ytm、appleMusic（2/9） | `auth@1` | 沒有直接引用它的測試 |
| `checkLogin`（786） | 非同步·可選 | `omni.checkLogin`（726,727） | 全部九家 | `auth@1` | `unit/onlineMusic/qqProvider.test.ts`×13<br>`unit/ytm/ytmProvider.test.ts`×7<br>`unit/appleMusic/appleMusicProvider.test.ts`×4<br>`unit/onlineMusic/neteaseProvider.test.ts`×3<br>等 8 個檔案 33 處（附錄 C） |
| `cancelLogin`（789） | 非同步·可選 | `omni.cancelLogin`（732） | 除 netease、kugou、fnmusic 外的 6 家（6/9） | `auth@1` | `unit/ytm/ytmProvider.test.ts`×6<br>`unit/onlineMusic/qqProvider.test.ts`×2<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/appleMusic/appleMusicProvider.test.ts`×1<br>等 5 個檔案 11 處（附錄 C） |
| `getLoginTtlMs`（792） | 同步·可選 | `omni.getLoginTtlMs`（781） | qq、bodian、ytm、spotify、qishui（5/9） | `auth@1` | `dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/onlineMusic/qqProvider.test.ts`×1<br>`unit/ytm/ytmProvider.test.ts`×1 |
| `getLoginDiagnostics`（795） | 非同步·可選 | `omni.getLoginDiagnostics`（738） | netease、qq、qishui（3/9） | `auth@1` | `unit/onlineMusic/qqProvider.test.ts`×2<br>`unit/qishui/failure.test.ts`×2<br>`dev/probes/accountBehavior/fakeAuthProviders.ts`×1<br>`unit/login/loginDiagnosticReport.test.ts`×1<br>等 6 個檔案 8 處（附錄 C） |
| `canRunLoginSelfCheck`（798） | 同步·可選 | `omni.canRunLoginSelfCheck`（747） | netease、qq（2/9） | `auth@1` | `dev/probes/accountBehavior/fakeAuthProviders.ts`×1 |
| `runLoginSelfCheck`（799） | 非同步·可選 | `omni.runLoginSelfCheck`（751） | netease、qq（2/9） | `auth@1` | `dev/probes/accountBehavior/fakeAuthProviders.ts`×1 |
| `checkAfterLogin`（803） | 非同步·可選 | `omni.checksAfterLogin`（756）<br>`omni.checkAfterLogin`（761） | spotify（1/9） | `auth@1` | 沒有直接引用它的測試 |
| `getSetup`（805） | 非同步·可選 | `omni.hasSetup`（766）<br>`omni.getSetup`（770） | spotify（1/9） | `auth@1` | 沒有直接引用它的測試 |
| `runSetupAction`（807） | 非同步·可選 | `omni.runSetupAction`（775,776） | spotify（1/9） | `auth@1` | 沒有直接引用它的測試 |

### 2.10 `auth.localService`（`LoginLocalService`）

3 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `subscribe`（661） | 同步·必有 | ⚠ `src/library/core/account/providerAccountController.service.ts:310`（createProviderAccountController；經 omni.getLoginLocalService 取到物件後直接調） | netease（1/9） | `auth@1`（`localService` 之下） | `unit/library/core/providerAccountController.test.ts`×1<br>`unit/login/loginModuleKnowsNoPlatform.test.ts`×1 |
| `getStatus`（663） | 同步·必有 | ⚠ `src/library/core/account/providerAccountController.service.ts:230,501`（createProviderAccountController；經 omni.getLoginLocalService 取到物件後直接調） | netease（1/9） | `auth@1`（`localService` 之下） | `unit/login/loginModuleKnowsNoPlatform.test.ts`×6<br>`unit/library/core/providerAccountController.test.ts`×1 |
| `restart`（665） | 非同步·必有 | ⚠ `src/library/core/account/providerAccountController.service.ts:506`（createProviderAccountController；經 omni.getLoginLocalService 取到物件後直接調） | netease（1/9） | `auth@1`（`localService` 之下） | `unit/login/loginModuleKnowsNoPlatform.test.ts`×2<br>`unit/library/core/providerAccountController.test.ts`×1 |

### 2.11 `library`（`OnlineLibraryProvider`）

8 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getSongLikeId`（832） | 同步·可選 | `omni.isSongLiked`（195，經 likeSourceOf）<br>`omni.pressSongLike`（195，經 likeSourceOf）<br>`omni.endLikedListRead`（195，經 likeSourceOf）<br>`omni.songsInPlay`（195，經 likeSourceOf） | appleMusic（1/9） | `library@1` | `unit/onlineMusic/omniLikePresses.test.ts`×1 |
| `getUserPlaylists`（833） | 非同步·必有 | `omni.getUserPlaylists`（786）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:147,151`（playlistsOf） | 全部九家 | `library@1` | `unit/onlineMusic/accountRead.test.ts`×24<br>`unit/onlineMusic/qqProvider.test.ts`×8<br>`unit/onlineMusic/bodianLibrary.test.ts`×6<br>`unit/onlineMusic/omni.test.ts`×5<br>等 13 個檔案 64 處（附錄 C） |
| `getLikedSongIds`（839） | 非同步·可選 | `omni.getLikedSongIds`（905）<br>`omni.getProviderLikedSongIds`（909）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:397,401`（readWhole） | 全部九家 | `library@1` | `unit/onlineMusic/accountRead.test.ts`×21<br>`unit/onlineMusic/kugouProvider.test.ts`×11<br>`unit/onlineMusic/qqProvider.test.ts`×6<br>`unit/onlineMusic/omniAccountMoments.test.ts`×5<br>等 13 個檔案 66 處（附錄 C） |
| `getLikedSongCount`（847） | 非同步·可選 | `omni.accountMoment`（491，經 accountMoments） | 除 qishui、appleMusic、fnmusic 外的 6 家（6/9） | `library@1` | `unit/onlineMusic/omniAccountMoments.test.ts`×4<br>`unit/spotify/spotifyProvider.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×3<br>`unit/onlineMusic/bodianLibrary.test.ts`×2<br>等 8 個檔案 19 處（附錄 C） |
| `areSongsLiked`（855） | 非同步·可選 | `omni.accountMoment`（439，經 likedChecks）<br>`omni.addSongsToPlaylist`（439，經 likedChecks）<br>`omni.readAccount`（439，經 likedChecks）<br>`omni.signOutAccount`（439，經 likedChecks）<br>`omni.refreshProviderPlaylists`（439，經 likedChecks）<br>`omni.endLikedListRead`（439，經 likedChecks）<br>`omni.songsInPlay`（439，經 likedChecks） | qq、spotify（2/9） | `library@1` | `unit/onlineMusic/omniLikedChecks.test.ts`×2<br>`unit/onlineMusic/qqProvider.test.ts`×2<br>`unit/spotify/spotifyProvider.test.ts`×2 |
| `getUserAlbums`（856） | 非同步·可選 | `omni.getUserAlbums`（900） | 除 qishui 外的 8 家（8/9） | `library@1` | `unit/onlineMusic/qqProvider.test.ts`×6<br>`unit/onlineMusic/bodianAlbumPaging.test.ts`×2<br>`unit/onlineMusic/bodianLibrary.test.ts`×2<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>等 5 個檔案 12 處（附錄 C） |
| `getCloudCollection`（858） | 非同步·可選 | `omni.getCloudCollection`（913）<br>〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:373,376`（readWhole） | netease、kugou、qq（3/9） | `library@1` | `unit/onlineMusic/accountRead.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/onlineMusic/qqProvider.test.ts`×1 |
| `getListeningRankCollections`（865） | 非同步·可選 | 〔omni 組裝〕`src/services/onlineMusic/account/accountRead.ts:383,386`（readWhole） | netease、kugou、qq（3/9） | `library@1` | `unit/onlineMusic/accountRead.test.ts`×4<br>`unit/onlineMusic/neteaseProvider.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×1 |

### 2.12 `catalog`（`OnlineCatalogProvider`）

12 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `canResolveSongCatalogRefs`（869） | 同步·可選 | `omni.canResolveCatalogRef`（1609）<br>⚠ `src/services/onlineMusic/catalogRefs.ts:31,172`（canResolveSongCatalogRef、resolveCollectionArtistCatalogId；直接用登入檔） | kugou、qq、bodian、ytm、appleMusic（5/9） | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×2<br>`unit/ytm/ytmProvider.test.ts`×2 |
| `resolveSongCatalogRefs`（870） | 非同步·可選 | `omni.canResolveCatalogRef`（1609）<br>`omni.resolveCatalogRefs`（1615）<br>⚠ `src/services/onlineMusic/catalogRefs.ts:32,100,124,172`（canResolveSongCatalogRef、resolveSongCatalogRef、resolveSongCatalogRefSet、resolveCollectionArtistCatalogId；直接用登入檔） | kugou、qq、bodian、ytm、appleMusic（5/9） | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×6<br>`unit/ytm/ytmProvider.test.ts`×6<br>`unit/onlineMusic/omni.test.ts`×4<br>`unit/appleMusic/appleMusicCatalog.test.ts`×1 |
| `getPlaylistTracks`（871） | 非同步·可選 | `omni.getCollectionTracks`（1366） | 全部九家 | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×14<br>`unit/ytm/ytmProvider.test.ts`×11<br>`unit/spotify/spotifyProvider.test.ts`×5<br>`unit/appleMusic/appleMusicLibrarySongs.test.ts`×3<br>等 12 個檔案 51 處（附錄 C） |
| `getPlaylistDetail`（872） | 非同步·可選 | `omni.getCollectionDetail`（1377） | 除 netease、appleMusic 外的 7 家（7/9） | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×8<br>`unit/qishui/capabilities.test.ts`×3<br>`unit/ytm/ytmProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>等 7 個檔案 17 處（附錄 C） |
| `getCloudTracks`（873） | 非同步·可選 | `omni.getCollectionTracks`（1343） | netease、kugou、qq（3/9） | `catalog@1` | `unit/onlineMusic/kugouProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/qqProvider.test.ts`×1 |
| `getListeningRankTracks`（875） | 非同步·可選 | `omni.getCollectionTracks`（1348） | netease、kugou、qq（3/9） | `catalog@1` | `unit/onlineMusic/neteaseProvider.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>`unit/onlineMusic/omni.test.ts`×1 |
| `getAlbumTracks`（876） | 非同步·可選 | `omni.getCollectionTracks`（1340） | 除 qishui 外的 8 家（8/9） | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×5<br>`unit/onlineMusic/kugouProvider.test.ts`×3<br>`unit/ytm/ytmProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>等 5 個檔案 12 處（附錄 C） |
| `getAlbumDetail`（877） | 非同步·可選 | `omni.getAlbumDetail`（1371）<br>`omni.getCollectionDetail`（1376） | 除 qishui 外的 8 家（8/9） | `catalog@1` | `unit/ytm/ytmProvider.test.ts`×9<br>`unit/onlineMusic/qqProvider.test.ts`×5<br>`unit/onlineMusic/neteaseProvider.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>等 7 個檔案 23 處（附錄 C） |
| `getArtistSongs`（878） | 非同步·可選 | `omni.getCollectionTracks`（1354）<br>`omni.getArtistSongs`（1386） | 全部九家 | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×5<br>`unit/onlineMusic/neteaseProvider.test.ts`×2<br>`unit/onlineMusic/omni.test.ts`×2<br>`unit/ytm/ytmProvider.test.ts`×1 |
| `getArtistAlbums`（879） | 非同步·可選 | `omni.getArtistAlbums`（1390） | 除 qishui、fnmusic 外的 7 家（7/9） | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×5<br>`unit/onlineMusic/neteaseProvider.test.ts`×2<br>`unit/ytm/ytmProvider.test.ts`×2<br>`unit/onlineMusic/kugouProvider.test.ts`×1 |
| `getArtistDetail`（880） | 非同步·可選 | `omni.getArtistDetail`（1382） | 全部九家 | `catalog@1` | `unit/onlineMusic/qqProvider.test.ts`×4<br>`unit/onlineMusic/neteaseProvider.test.ts`×3<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/ytm/ytmProvider.test.ts`×1 |
| `getSubscriptionStatus`（881） | 非同步·可選 | `omni.getSubscriptionStatus`（1396） | netease、kugou、qq、ytm、spotify（5/9） | `catalog@1` | `unit/ytm/ytmProvider.test.ts`×8<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/omni.test.ts`×1<br>等 6 個檔案 14 處（附錄 C） |

### 2.13 `recommendations`（`OnlineRecommendationProvider`）

14 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getPersonalFmCatalog`（977） | 非同步·可選 | `omni.getPersonalFmCatalog`（952）<br>`omni.getPersonalFmStationCatalog`（957） | qq、qishui（2/9） | `recommendations@1` | `unit/onlineMusic/qqGuessYouLike.test.ts`×6<br>`unit/onlineMusic/omni.test.ts`×1 |
| `getDailySongs`（978） | 非同步·可選 | `omni.supportsDailySongs`（592）<br>`omni.getHomeFeed`（929）<br>`omni.getDailySongs`（965） | netease、kugou、qq、spotify（4/9） | `recommendations@1` | `unit/onlineMusic/qqRecommendations.test.ts`×5<br>`unit/spotify/spotifyRecommendations.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>等 5 個檔案 10 處（附錄 C） |
| `getPersonalFm`（979） | 非同步·可選 | `omni.getHomeFeed`（928）<br>`omni.getPersonalFm`（961） | 除 fnmusic 外的 8 家（8/9） | `recommendations@1` | `unit/onlineMusic/qqGuessYouLike.test.ts`×10<br>`unit/onlineMusic/qqRecommendations.test.ts`×6<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>等 11 個檔案 26 處（附錄 C） |
| `getRecommendedCollections`（980） | 非同步·可選 | `omni.getHomeFeed`（930） | 除 fnmusic 外的 8 家（8/9） | `recommendations@1` | `unit/onlineMusic/qqGuessYouLike.test.ts`×6<br>`unit/onlineMusic/qqRecommendations.test.ts`×5<br>`unit/onlineMusic/bodianProvider.test.ts`×3<br>`unit/onlineMusic/kugouProvider.test.ts`×3<br>等 12 個檔案 26 處（附錄 C） |
| `getHistoryEntries`（981） | 非同步·可選 | `omni.getRecommendationHistory`（969） | netease、kugou（2/9） | `recommendations@1` | `unit/onlineMusic/kugouProvider.test.ts`×1 |
| `getHistoryDates`（982） | 非同步·可選 | `omni.getRecommendationHistoryDates`（973） | netease、kugou、qq（3/9） | `recommendations@1` | `unit/onlineMusic/qqRecommendations.test.ts`×5<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/kugouProvider.test.ts`×1 |
| `getHistorySongs`（983） | 非同步·可選 | `omni.getRecommendationHistorySongs`（977） | netease、kugou、qq（3/9） | `recommendations@1` | `unit/onlineMusic/qqRecommendations.test.ts`×6<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/kugouProvider.test.ts`×1 |
| `dislikeSong`（985） | 非同步·可選 | `omni.canDislikeSong`（872）<br>`omni.canDislikeCollectionSongs`（879）<br>`omni.dislikeSong`（1599,1602） | 除 bodian、appleMusic、fnmusic 外的 6 家（6/9） | `recommendations@1` | `unit/onlineMusic/qqRecommendations.test.ts`×8<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/qishui/packagePaging.test.ts`×1<br>等 6 個檔案 13 處（附錄 C） |
| `getDailyStyleGroups`（987） | 非同步·可選 | `omni.getDailyStyleGroups`（983） | netease（1/9） | `recommendations@1` | `unit/onlineMusic/neteaseProvider.test.ts`×1 |
| `getDailyStyleSongs`（988） | 非同步·可選 | `omni.getDailyStyleSongs`（988） | netease（1/9） | `recommendations@1` | `unit/onlineMusic/neteaseProvider.test.ts`×2 |
| `setDailyStyle`（990） | 非同步·可選 | `omni.setDailyStyle`（994） | netease（1/9） | `recommendations@1` | `unit/onlineMusic/neteaseProvider.test.ts`×3 |
| `preferenceEntries`（995） | 同步屬性·可選 | `omni.getRecommendationPreferenceEntries`（1010） | qq（1/9） | `recommendations@1` | `unit/onlineMusic/recommendationPreferences.test.ts`×3<br>`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×2<br>`unit/onlineMusic/qqProvider.test.ts`×1<br>`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1 |
| `getRecommendationPreferences`（996） | 非同步·可選 | `omni.supportsRecommendationPreferences`（164，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferenceEntries`（164，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferences`（164,1018，經 hasRecommendationPreferences）<br>`omni.saveRecommendationPreferences`（164，經 hasRecommendationPreferences） | qq（1/9） | `recommendations@1` | `unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×14<br>`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×13<br>`unit/onlineMusic/recommendationPreferences.test.ts`×11<br>`unit/hooks/useCommandPaletteContext.test.ts`×1<br>等 5 個檔案 40 處（附錄 C） |
| `saveRecommendationPreferences`（1001） | 非同步·可選 | `omni.supportsRecommendationPreferences`（165，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferenceEntries`（165，經 hasRecommendationPreferences）<br>`omni.getRecommendationPreferences`（165，經 hasRecommendationPreferences）<br>`omni.saveRecommendationPreferences`（165,1029，經 hasRecommendationPreferences） | qq（1/9） | `recommendations@1` | `unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×14<br>`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×13<br>`unit/onlineMusic/recommendationPreferences.test.ts`×11<br>`unit/hooks/useCommandPaletteContext.test.ts`×1<br>等 5 個檔案 40 處（附錄 C） |

### 2.14 `explore`（`OnlineExploreProvider`）

3 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `getFeed`（1074） | 非同步·必有 | `omni.getExploreFeed`（1052） | netease、qq、ytm、spotify、qishui（5/9） | `explore@1` | `unit/onlineMusic/neteaseExplore.test.ts`×39<br>`unit/ytm/ytmProvider.test.ts`×33<br>`unit/onlineMusic/qqExplore.test.ts`×11<br>`unit/spotify/spotifyProvider.test.ts`×11<br>等 11 個檔案 112 處（附錄 C） |
| `getSectionItems`（1075） | 非同步·可選 | `omni.getExploreSectionItems`（1056） | netease、qq、ytm、spotify、qishui（5/9） | `explore@1` | `unit/onlineMusic/neteaseExplore.test.ts`×8<br>`unit/qishui/explore.test.ts`×6<br>`unit/spotify/spotifyProvider.test.ts`×5<br>`unit/onlineMusic/qqExplore.test.ts`×4<br>等 7 個檔案 28 處（附錄 C） |
| `songsShownAs`（1082） | 非同步·可選 | `omni.exploreSongsShownAs`（1062） | ytm（1/9） | `explore@1` | 沒有直接引用它的測試 |

### 2.15 `mutations`（`OnlineMutationProvider`）

8 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `canAddToPlaylist`（1086） | 同步·可選 | `omni.getPlaylistsForSong`（825）<br>`omni.addSongsToPlaylist`（1472） | 除 netease 外的 8 家（8/9） | `mutations@1` | `unit/onlineMusic/omni.test.ts`×2<br>`unit/onlineMusic/kugouProvider.test.ts`×1<br>`unit/qishui/capabilities.test.ts`×1<br>`unit/spotify/spotifyProvider.test.ts`×1<br>等 5 個檔案 6 處（附錄 C） |
| `canEditPlaylistTracks`（1088） | 同步·可選 | `omni.canEditCollectionTracks`（864） | qq、qishui、appleMusic（3/9） | `mutations@1` | `unit/appleMusic/appleMusicPlaylistMutation.test.ts`×1 |
| `likeSong`（1089） | 非同步·可選 | `omni.pressSongLike`（332,347,1511，經 sendSongLike）<br>`omni.canLikeSong`（852）<br>`omni.canEditCollectionTracks`（860） | 全部九家 | `mutations@1` | `unit/onlineMusic/kugouProvider.test.ts`×19<br>`unit/onlineMusic/qqMutations.test.ts`×8<br>`unit/onlineMusic/omni.test.ts`×4<br>`unit/ytm/ytmProvider.test.ts`×4<br>等 11 個檔案 48 處（附錄 C） |
| `updatePlaylistTracks`（1090） | 非同步·可選 | `omni.getPlaylistsForSong`（818）<br>`omni.canAddSongToPlaylist`（835）<br>`omni.canEditCollectionTracks`（863）<br>`omni.updateCollectionTracks`（1419,1423） | 全部九家 | `mutations@1` | `unit/onlineMusic/qqMutations.test.ts`×9<br>`unit/onlineMusic/omni.test.ts`×8<br>`unit/onlineMusic/bodianMutations.test.ts`×5<br>`unit/ytm/ytmProvider.test.ts`×5<br>等 10 個檔案 38 處（附錄 C） |
| `createPlaylist`（1096） | 非同步·可選 | `omni.canCreatePlaylistForSong`（843）<br>`omni.createPlaylistWithSongs`（1436,1439） | qq、spotify、fnmusic（3/9） | `mutations@1` | `unit/onlineMusic/qqMutations.test.ts`×2<br>`unit/spotify/spotifyProvider.test.ts`×1 |
| `canSubscribe`（1098） | 同步·可選 | `omni.canSubscribeCollection`（888） | qq、ytm、spotify、fnmusic（4/9） | `mutations@1` | `unit/onlineMusic/qqMutations.test.ts`×3<br>`unit/ytm/ytmProvider.test.ts`×1 |
| `subscribePlaylist`（1099） | 非同步·可選 | `omni.canSubscribeCollection`（896）<br>`omni.subscribe`（1408,1409） | netease、kugou、qq、ytm、spotify（5/9） | `mutations@1` | `unit/ytm/ytmProvider.test.ts`×3<br>`unit/onlineMusic/qqMutations.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>`unit/spotify/spotifyProvider.test.ts`×1 |
| `subscribeAlbum`（1100） | 非同步·可選 | `omni.canSubscribeCollection`（892）<br>`omni.subscribe`（1405,1406） | netease、kugou、qq、ytm、spotify（5/9） | `mutations@1` | `unit/ytm/ytmProvider.test.ts`×6<br>`unit/onlineMusic/qqMutations.test.ts`×4<br>`unit/onlineMusic/kugouProvider.test.ts`×2<br>`dev/probes/libraryBehavior/fakeProviders.ts`×1<br>等 5 個檔案 14 處（附錄 C） |

### 2.16 `raw`（`OnlineRawRequestProvider`）

6 個成員。

| 成員（契約行號） | 形態 | 宿主讀它的地方 | 內建實現 | 公開能力 | 直接引用它的測試 |
| --- | --- | --- | --- | --- | --- |
| `backend`（1133） | 同步屬性·必有 | `omni.getRawRequestInfo`（1641） | netease（1/9） | `raw@1` | `unit/onlineMusic/neteaseRaw.test.ts`×2<br>`unit/mod-system/foliumPlatformRaw.test.ts`×1 |
| `reservedParams`（1135） | 同步屬性·必有 | `omni.getRawRequestInfo`（1641）<br>`omni.requestProviderRaw`（1670） | netease（1/9） | `raw@1` | 沒有直接引用它的測試 |
| `credentialFields`（1138） | 同步屬性·可選 | `omni.requestProviderRaw`（1686） | netease（1/9） | `raw@1` | 沒有直接引用它的測試 |
| `describeEndpoint`（1140） | 同步·必有 | `omni.describeRawEndpoint`（1646）<br>`omni.requestProviderRaw`（1666） | netease（1/9） | `raw@1` | `unit/onlineMusic/neteaseRaw.test.ts`×10 |
| `checkParams`（1143） | 同步·可選 | `omni.checkRawParams`（1652）<br>`omni.requestProviderRaw`（1674） | netease（1/9） | `raw@1` | `unit/onlineMusic/neteaseRaw.test.ts`×3 |
| `request`（1146） | 非同步·必有 | `omni.requestProviderRaw`（1686） | netease（1/9） | `raw@1` | `unit/onlineMusic/neteaseRaw.test.ts`×6 |

## 3. `ProviderCapabilities` 的 25 個開關

方案 §4.1 要用「實現了哪些能力、其中哪些成員在」推導這張表。下表的「誰置 true」取自九家註冊後的執行時物件；「宿主讀它的地方」含 `providerSupports(provider, '名字')` 這種按名字讀的（語言服務看不到，另用文本掃出來）。只是給物件寫初值的地方（`onlineHomeProvider.service.ts:8-19` 的空能力表、模組適配層 `omniProviders.ts:62-78`）不算讀。

| 開關（契約行號） | 置 true 的內建音源 | 宿主讀它的地方 | 2.0 裡從什麼推導 |
| --- | --- | --- | --- |
| `search`（52） | 全部九家 | `src/mods/runtime/omni/omniDto.ts:119`<br>`src/mods/runtime/omni/hostOmni.ts:186`<br>`src/services/onlineMusic/omni.ts:604,616,624` | 有 `search@1` |
| `playback`（53） | 除 appleMusic 外的 8 家（8/9） | `src/mods/runtime/omni/omniDto.ts:103`<br>`src/services/onlineMusic/providerRegistry.ts:99` | 有 `playback.audio@1` |
| `lyrics`（54） | 全部九家 | `src/mods/runtime/omni/omniDto.ts:121`<br>`src/mods/runtime/omni/hostOmni.ts:317` | 有 `lyrics@1` |
| `auth`（55） | 全部九家 | `src/library/core/account/providerLoginSession.service.ts:489`<br>`src/services/onlineMusic/omni.ts:541` | 有 `auth@1` |
| `userLibrary`（56） | 全部九家 | `src/library/core/home/homeSources.ts:71,72`<br>`src/library/core/home/useLibraryHomeSources.ts:68` | 有 `library@1` |
| `playlists`（57） | 全部九家 | `src/library/core/home/homeSources.ts:71`<br>`src/library/core/home/useLibraryHomeSources.ts:68`<br>`src/services/onlineMusic/omni.ts:629` | `catalog@1` 有 `getPlaylistTracks` |
| `albums`（58） | 除 qishui 外的 8 家（8/9） | `src/mods/runtime/omni/omniDto.ts:122`<br>`src/mods/runtime/omni/hostOmni.ts:345,365`<br>`src/services/onlineMusic/omni.ts:628,1626` | `catalog@1` 有 `getAlbumTracks` |
| `artists`（59） | 全部九家 | `src/mods/runtime/omni/omniDto.ts:123`<br>`src/mods/runtime/omni/hostOmni.ts:355,365`<br>`src/services/onlineMusic/omni.ts:1627` | `catalog@1` 有 `getArtistDetail` |
| `recommendations`（60） | 除 fnmusic 外的 8 家（8/9） | `src/library/core/home/homeSources.ts:73`<br>`src/library/core/home/useLibraryHomeSources.ts:68`<br>`src/services/onlineMusic/omni.ts:871,878` | 有 `recommendations@1` |
| `mutations`（61） | 全部九家 | `src/services/onlineMusic/omni.ts:816,833,850,858,886,1417` | 有 `mutations@1` |
| `personalFmModes`（63） | netease、qishui（2/9） | `src/library/core/home/homeSources.ts:75`<br>`src/library/core/home/useLibraryHomeSources.ts:68`<br>`src/hooks/usePersonalFmModeController.ts:70` | **推導不出**：要在 `recommendations@1` 裡明寫（見第 7 節第 2 條） |
| `wordByWordLyrics`（64） | 除 ytm、spotify、fnmusic 外的 6 家（6/9） | 沒有 | **不用推導**：宿主沒有讀它的地方，刪掉 |
| `userCloud`（65） | netease、kugou、qq（3/9） | 沒有 | `library@1` 有 `getCloudCollection`（宿主沒有讀這個開關的地方，直接看成員在不在） |
| `listeningRank`（70） | netease、kugou、qq（3/9） | 沒有 | `library@1` 有 `getListeningRankCollections`（宿主沒有讀這個開關的地方，直接看成員在不在） |
| `historyRecommendations`（71） | netease、kugou、qq（3/9） | `src/library/core/collection/mutations/collectionMutations.service.ts:202` | `recommendations@1` 有 `getHistoryDates` |
| `dailyStyleRecommendations`（73） | netease（1/9） | `src/library/core/collection/dailyRecommendationLoad.service.ts:12`<br>`src/library/core/collection/mutations/collectionMutations.service.ts:209` | `recommendations@1` 有 `getDailyStyleGroups` |
| `recommendationPreferences`（79） | qq（1/9） | `src/services/onlineMusic/omni.ts:163` | `recommendations@1` 有 `getRecommendationPreferences` 和 `saveRecommendationPreferences`（宿主現在就兩樣都查，omni.ts:162-166） |
| `playlistSubscription`（80） | netease、kugou、qq、ytm、spotify（5/9） | `src/services/onlineMusic/omni.ts:887` | `mutations@1` 有 `subscribePlaylist` |
| `playlistTrackMutations`（81） | 全部九家 | `src/services/onlineMusic/omni.ts:817,834,862,1418` | `mutations@1` 有 `updatePlaylistTracks` |
| `likes`（82） | 全部九家 | `src/services/onlineMusic/omni.ts:851,860,1490,1549` | `mutations@1` 有 `likeSong` |
| `userAlbums`（83） | 除 qishui 外的 8 家（8/9） | `src/library/core/home/homeSources.ts:72`<br>`src/library/core/home/useLibraryHomeSources.ts:68` | `library@1` 有 `getUserAlbums` |
| `playbackReports`（85） | netease（1/9） | `src/services/onlineMusic/playbackReportGate.ts:48`<br>`src/services/onlineMusic/omni.ts:1277` | 有 `reports@1` |
| `explore`（87） | netease、qq、ytm、spotify、qishui（5/9） | `src/library/core/home/homeSources.ts:74`<br>`src/library/core/home/useLibraryHomeSources.ts:68`<br>`src/components/command-palette/commands/navigationCommands.ts:51`<br>`src/components/modal/settings/pages/HomePage.tsx:103`<br>`src/services/onlineMusic/omni.ts:1046` | 有 `explore@1` |
| `externalPlayback`（92） | spotify、appleMusic（2/9）；spotify 是 getter | `src/services/onlineMusic/omni.ts:1127`<br>`src/services/onlineMusic/providerRegistry.ts:100,106` | 有 `playback.external@1`；隨帳號變的用 getter 加 `handle.changed()`（§4.1） |
| `songDetail`（97） | 無 | `src/mods/runtime/omni/omniDto.ts:103` | `songs@1` 有 `getSongDetail` |

## 4. 歸不進能力的成員，和方案沒寫明歸屬的成員

**維護者 2026-11-14 確認**：4.1 的 4 個不進公開契約，4.2 的 8 個按表裡「建議歸到」一欄定。S3 的契約與適配層已經照這兩張表實現，下面的「建議」從此是定下來的歸屬。

### 4.1 歸不進任何能力的 4 個：建議不進公開契約

| 成員 | 現狀 | 建議 |
| --- | --- | --- |
| `watch` | 只有網易雲實現（`neteaseProvider.ts:381`，盯本機 API 服務起沒起來）；宿主只在 `omni.watchProviders` 調一次，把 `ProviderNotice` 交給提示條 | 不進契約。模組的 client 自己就是常駐的，在 `activate` 裡盯，用宿主的提示介面說話。適配層給內部的 `watch` 留空。S3 定稿時要確認公開接口裡有一個能發 `ProviderNotice` 這種提示（i18n 文字、型別、去重的 nonce）的入口，沒有就補 |
| `normalizeSong` | 契約裡是必有成員，九家都實現；但宿主沒有任何地方調它（omni 0 處、別處 0 處），只有平臺自己和測試在用 | 不進契約。它是平臺內部把原始回答變成歌曲的函式，留在模組裡。適配層對內部的必有成員給一個把公開 DTO 轉成 `UnifiedSong` 的實現 |
| `normalizeUser`、`normalizeCollection` | 只在 `account/accountRead.ts:192-199` 用：讀上次存下的帳號快照時，讓平臺把舊版本存的形狀重新整理一遍 | 不進契約。快照改存公開 DTO 的形狀，由適配層轉；舊快照（升級來的）仍要能讀，所以內建三家認領舊 id 的適配要保留這一步，放在 `core` 裡。動手前先確認九家裡誰的舊快照形狀真的和現在不同 |

### 4.2 方案沒寫明歸屬的 8 個：這裡的建議

| 成員 | 建議歸到 | 理由 |
| --- | --- | --- |
| `shortName` | 註冊欄位 | 九家都有，`omni.getProviderLabel`、`getProviderSummaries` 在讀；方案 §4.1 的註冊示例只有 `id`、`displayName`、`mark` |
| `shortNameKey` | 註冊欄位，並進 `shortName` 的 `FoliumText` | 除 appleMusic 外八家都有；按 §4.6，公開契約收 `FoliumText`，適配層換成 key |
| `getAvailability`（頂層） | 註冊欄位，同步 | 九家都實現；§7.1 的降級表要問它，§4.1 的註冊示例裡沒有 |
| `playback.getAvailability`、`getReplacement`、`getPlayedSong` | `songs@1` | 這三個說的是一首歌本身（能不能放、有沒有替代版本、實際放的是哪個版本），和聲音走哪條路無關。放進 `playback.audio@1` 的話，只有外部播放或 `surface` 的音源就說不了這些；現在 Apple Music 沒有 `playback`，就沒法宣告可播性 |
| `getSongPageUrl` | `songs@1` | 同步，按歌取；只有 netease、qq、qishui 實現 |
| `songMetadata.getSongMetadata` | 歌曲 DTO，不設成員 | 它回的六項（歌手、專輯、時長、封面、別名、譯名）方案 §4.3 的 `FoliumSourceSong` 都有。適配層從 DTO 生成內部的 `songMetadata`。它在渲染熱路徑上（`getProviderSongMetadata` 有 50 處呼叫，附錄 B），適配層的實現必須是同步、不分配多餘物件的讀取 |

## 5. 契約之外：宿主和平臺目錄之間不經契約的往來

矩陣只覆蓋契約成員。下面這些不在契約裡，遷移時同樣要有去處。

**宿主直接 import 平臺目錄的**（除了 `providerRegistry.ts:5-13` 的九個註冊 import）：

| 位置 | import 的東西 | 方案裡的去處 |
| --- | --- | --- |
| `src/utils/lyrics/lyricFileDecoding.ts:13` | `kugou/krcDecrypt` | §4.5：挪到 kit |
| `src/utils/lyrics/lyricMatchSources.ts:6` | `qq/qqLyricProvider` 的 `searchQQLyrics`、`fetchQQLyrics` | 方案沒有點名這一處；按 §7 的「歌詞來源登入檔」，QQ 的模組自己登記來源後這個 import 才能刪 |
| `src/vite-env.d.ts:78,991-1012` | 七個平臺 Transport 的型別（`window.electron.*Request` 的簽名） | §5.5 末段：隨平臺通道一起刪 |

**宿主裡寫死平臺 id 的登入檔直用**（第 2 節帶 ⚠ 的位置裡的三處）：`src/services/localMusicService.ts:1429,1473`（本地歌匹配寫死 netease，方案 §7 已列）、`src/utils/lyrics/lyricMatchSources.ts:111`（AMLL 候選的副歌寫死問 netease 的 `getChorusRanges`，方案沒列）。

**平臺的渲染側程式碼 import 的宿主模組**。方案 §6.1 規定 `sources/**` 不得 import `src/**`，所以下面每一項都要進 kit、變成公開介面，或者隨模組帶一份：

| 平台 | import 的宿主模組（除 `types/onlineMusic`、`types`） |
| --- | --- |
| netease | `providerStorage`、`login/loginDiagnosticReport`、`login/loginRequestLimit`、`login/loginBackendDiagnostics`、`loginSelfCheck`、`listeningRank`、`failure/onlineRequestLimit`、`exploreReads`、`services/db`、`utils/errorText`、`utils/songMetadata`、`utils/replayGain`、`utils/lyrics/neteaseProcessing`、`utils/appPlaybackGuards`、`i18n/config`、`stores/usePersonalFmModeStore` |
| kugou | `providerStorage`、`services/lyricProxy`、`login/loginRequestLimit`、`listeningRank`、`utils/lyrics/` 下的 `searchQuery`、`parserCore`、`chorusEffects`、`validity`、`pureMusic`、`formatDetection`，`utils/songMetadata`、`utils/replayGain`、`utils/errorText`、`utils/coverUrl`、`utils/appPlaybackGuards`、`i18n/config` |
| qq | `providerStorage`、`services/lyricProxy`、`fmModes`、`loginSelfCheck`、`login/loginDiagnosticReport`、`login/loginRequestLimit`、`login/loginBackendDiagnostics`、`listeningRank`、`failure/onlineRequestLimit`、`failure/onlineFailureCase`、`exploreReads`、`utils/lyrics/` 下的 `chorusEffects`、`parserCore`、`formatDetection`，`utils/coverUrl`、`utils/appPlaybackHelpers`、`utils/songMetadata`、`utils/errorText`、`i18n/config`、`types/personalFm` |
| bodian | `utils/songMetadata`、`utils/lyrics/bodianLyrics`、`utils/appPlaybackGuards` |
| ytm | `providerAccountCache`、`exploreReads`、`utils/songMetadata`、`utils/platform`、`utils/lyrics/parserCore`、`utils/errorText`、`i18n/config` |
| spotify | `exploreReads`、`services/audioCache`、`utils/songMetadata`、`utils/lyrics/parserCore`、`utils/lyrics/lrcTimestamp`、`utils/errorText`、`i18n/config` |
| qishui | `fmModes`、`exploreReads`、`login/loginDiagnosticReport`、`utils/songMetadata`、`utils/lyrics/parserCore`、`utils/appPlaybackGuards`、`i18n/config`、`types/personalFm`、`stores/usePersonalFmModeStore` |
| appleMusic | `utils/lyrics/validity`、`utils/lyrics/parserCore`、`i18n/config` |
| fnmusic | `utils/lyrics/foliaLyricDocument` |

其中方案 §6.1 的 kit 清單已經點名的有 `exploreReads`、`listeningRank`、`fmModes`、登入與請求限流、`krcDecrypt`。沒有點名、又不是純函式的有四樣，S3 要給出做法：`stores/usePersonalFmModeStore`（netease、qishui 直接讀宿主的 zustand store）、`services/db` 與 `providerAccountCache`（netease、ytm 直接讀宿主的 IndexedDB 快取）、`services/audioCache`（spotify）、`i18n/config`（七家，方案 §4.6 的 `FoliumText` 是去處）。歌詞解析（`utils/lyrics/parserCore` 等）按方案 §4.5 改成模組交原始文本、宿主解析之後，大部分不再需要。

**契約裡用 i18n key 說話的欄位**（方案 §4.6 說公開契約收 `FoliumText`、適配層換成 key，這些是要換的地方）：`shortNameKey`、`ProviderAvailability.messageKey`、`ProviderNotice.textKey`、`OnlinePlaybackProvider.previewNoticeKey`、`LoginTexts.title` / `note` / `caseNotes`、`LoginMethod.labelKey` / `noteKey`、`ProviderLoginForm` 的 `labelKey` / `placeholderKey` / `submitLabelKey` / `noteKey` / `errorKeys`、`ProviderSetupView` 與 `ProviderSetupStep` 的 `titleKey` / `noteKey` / `message.key`、`ProviderSetupAction.labelKey`、`RecommendationPreferenceLabel.labelKey`。圖示名一處：`LoginMethod.iconKey`。

## 6. 各平臺主程序程式碼用到的宿主設施，對照方案 §5.5

逐個讀了 `electron/<id>/`（九個目錄，`.cjs` 共約一萬行）和 `electron/main.cjs` 裡提到平臺的每一處。「去處」是方案 §5.5 的 `api` 成員；寫「沒有」的是 §5.5 的表沒覆蓋到的。

| 平台 | 用到的宿主設施（位置） | §5.5 的去處 |
| --- | --- | --- |
| netease | 工作執行緒裡跑上游 API（`neteaseBackend.cjs`、`neteaseApiWorker.cjs`）；渲染程序直接請求本機埠（埠經 `get-netease-port`） | Node 自帶；埠經 rpc |
| | 狀態推給所有視窗（`main.cjs:5063-5069,5074` 的 `broadcastToWindows`，通道 `netease-api-status-changed`） | 現有的 `api.rpc.send`，只到主窗口的 client；夠用，因為模組只在主視窗跑 |
| | 沒接住的 rejection 寫當機報告（`main.cjs:5076-5078` 的 `crashLog.reportError`） | **沒有** |
| | app ready 之前就開執行緒預熱（`main.cjs:5084-5088` 的 `neteaseBackend.preload()`） | **沒有**：§5.2 只說 main 入口在建視窗之前啟動，ready 之前這一段沒提 |
| | 埠、狀態、重啟、診斷快照、主動自檢（`electron/loginBackendIpc.cjs`，要 `app`、`safeStorage`、預設 session 的 `resolveProxy`）；出站連線記錄（worker 里自建一份 `electron/networkRecorder.cjs`） | `api.diagnostics.register`（§7 已列兩個檔案併入） |
| | 舞台 API 讀它的埠（`main.cjs:2945`） | §7 已列（`stageApi` 改問渲染程序的 omni） |
| | 上游庫寫在系統臨時目錄的 `anonymous_token`、`xeapi_public_key`（`neteaseApiWorker.cjs:73-75`，路徑由上游定死） | **沒有**；§5.3 的「清除資料」清單也沒有它 |
| | 沒有 electron-store、沒有 safeStorage（會話在渲染程序的 localStorage） | 與方案 §2 第 6 條一致 |
| kugou | `store` + `safeStorage`（`main.cjs:369`；經 `electron/osEncryption.cjs`） | `api.legacy.store` + `api.seal` |
| | 證書例外 `fs.youthandroid2.kugou.com`（`main.cjs:186-205`） | 清單宣告 |
| | 媒體跨域放行 `kugou.com`（`main.cjs:3863-3890`）；歌詞中繼放行 `kugou.com`、`kgimg.com`（`main.cjs:3918-3929`） | `api.media.allow`；清單宣告 |
| | 媒體請求出錯的日誌（`main.cjs:3894-3903` 的 `onErrorOccurred`） | **沒有**（只是日志，可以不要） |
| | 兩條 IPC 通道認主視窗和遙控視窗（`main.cjs:7399-7410`，`isFirstPartyWindowContents`） | 見表後的說明 |
| qq | `store` + `safeStorage`（`main.cjs:449`）；`userData/qq-auth-state/qq-device.json`（`main.cjs:5098`） | `api.legacy.store` + `api.seal`；`api.paths.legacy` |
| | 程序內 HTTP 服務，建視窗前 `await` 啟動（`main.cjs:6468`），退出時 `stop()`（`main.cjs:6796`）；狀態推給所有視窗 | Node 自帶；§5.2 的並行啟動；`api.onBeforeQuit`（§5.5 這一行的「誰在用」沒寫 qq） |
| | 出站連線記錄由宿主建好注入（`main.cjs:5097`）；診斷與自檢同 netease | `api.diagnostics.register` |
| | 媒體跨域放行 `qq.com`、`y.gtimg.cn`；歌詞中繼放行同樣兩個域名 | `api.media.allow`；清單宣告 |
| bodian | `store` + `safeStorage`（`main.cjs:378`） | `api.legacy.store` + `api.seal` |
| | 請求走 Electron `net.request`（`main.cjs:380-384` 的 `requestFactory`，回的是 `ClientRequest`，不是 fetch） | **沒有**：§5.5 只有 `api.net.fetch`。要麼加 `api.net.request`，要麼遷移時把 bodian 改成 fetch |
| | 媒體跨域：登記地址、放行、跟隨重定向（`electron/bodian/mediaCors.cjs`；`main.cjs:3877,3892`） | `api.media.allow` |
| qishui | `store` + `safeStorage`、Electron `net.fetch`（`main.cjs:374`）；媒體跨域同 bodian（`electron/qishui/mediaCors.cjs`） | `api.legacy.store` + `api.seal`；`api.net.fetch`；`api.media.allow` |
| ytm | `store` + `safeStorage`；自己的分割槽 `folia-ytm`，跟系統代理、不帶 cookie（`main.cjs:393-402`） | `api.legacy.store` + `api.seal`；`api.net.session` |
| | 隱藏的沙箱視窗（`electron/ytm/sandbox.cjs`，要 `BrowserWindow`、`session`） | `api.windows.hidden()` |
| | 沙箱只在主視窗還在時幹活（`main.cjs:392` 的 `isAllowed`），主視窗關掉時銷燬（`main.cjs:6245-6246`） | **沒有**：§5.5 只有 `onPlayersOrphaned`，意思是暫停外部播放器，不是「主視窗沒了」的通知 |
| | 介面語言（`main.cjs:404`）；`userData/ytm-sign-in`（`main.cjs:407`）；瀏覽器登入起系統瀏覽器（`child_process`） | `api.host.locale`；`api.paths.legacy`；Node 自帶 |
| | 特權協議放音訊（`main.cjs:180,6430`）；Range 解析用宿主的 `electron/transcode/protocol.cjs` | `api.media.serve`；`parseRangeHeader` **沒有**去處 |
| | 退出前等它收尾（`main.cjs:6702-6716`，最多 3 秒） | `api.onBeforeQuit` |
| spotify | `store` + `safeStorage`；分割槽 `folia-spotify`（`main.cjs:419-428`）；`shell.openExternal`、介面語言、選檔案（`main.cjs:429-446`） | `api.legacy.store` + `api.seal`；`api.net.session`；`api.shell.openExternal`、`api.host.locale`、`api.dialog.pickFile` |
| | 音訊存在使用者設的快取目錄下（`main.cjs:431`），存完叫宿主清一遍（`main.cjs:432`） | `api.cache.dir()` / `requestPrune()` |
| | 宿主反過來問它：列出、刪掉、清空它的快取檔案，和別的媒體快取一起算一個預算（`main.cjs:4873-4884,4909,4966` 的 `audioFiles.list / remove / clear`） | **沒有**：`dir()` / `requestPrune()` 是模組找宿主，這裡是宿主找模組。要麼讓模組登記一個「快取條目」的提供者，要麼約定宿主自己掃 `api.cache.dir()` 里的文件 |
| | `userData/soloist/{data,cache}`（`main.cjs:434-437`）；主視窗沒了時暫停 Soloist（`main.cjs:5424`）；退出前收尾；特權協議（`main.cjs:181,6431`，同樣用 `parseRangeHeader`） | `api.paths.legacy`；`api.onPlayersOrphaned`；`api.onBeforeQuit`；`api.media.serve` |
| | librespot 原生件、`ws`、迴環 HTTP 服務、子程序 | `api.native.load`；其余 Node 自帶 |
| appleMusic | 伴侶程式的路徑：區分打包與開發、開發時可用環境變數覆蓋（`main.cjs:410-416`，`electron/appleMusic/nativePaths.cjs`；遷移後是 `electron/modSystem/nativeFiles.cjs`） | `api.native.path`（開發時的覆蓋要一併支援） |
| | `userData/apple-music-companion`（`main.cjs:417`）；主視窗沒了時暫停（`main.cjs:5421`）；退出時關掉（`main.cjs:7883`，在 `will-quit` 里） | `api.paths.legacy`；`api.onPlayersOrphaned`；`api.onBeforeQuit` |
| | IPC 只認主視窗的主 frame（`electron/appleMusic/companionIpc.cjs`；遷移後刪掉，來源校驗由宿主統一的 `isMainWindowFrame` 接替） | 見表後的說明 |
| | 不用 electron-store，也不用 safeStorage | §5.5 前兩行把它列在「誰在用」裡，只有 `api.paths.legacy` 成立 |
| fnmusic | `store` + `safeStorage`（`main.cjs:373`）；特權協議放音訊和封面（`main.cjs:182,6432`） | `api.legacy.store` + `api.seal`；`api.media.serve` |
| | 直接用 Node 的 `http` / `https` 連使用者自己的伺服器，私網地址的自簽名證書不校驗（`fnmusicApiBridge.cjs:168,302`） | Node 自帶；這是另一種證書例外，§5.5 的「清單宣告的證書例外」只寫了 kugou、qq，建議把它也列進啟用確認 |

§5.5 的表沒覆蓋到的，合起來 **9 項**：

1. 把錯誤交給宿主的當機報告（netease）。
2. app ready 之前的預熱（netease）。
3. 寫在模組目錄、userData、快取目錄之外的檔案（netease 在系統臨時目錄的兩個）。
4. Electron `net.request`（bodian）。
5. 「主視窗在不在」的查詢和「主視窗關了」的通知（ytm）。
6. 宿主反向列出、刪除、清空模組的快取條目（spotify）。
7. 平臺程式碼 `require` 的宿主共用模組：`electron/backendLifecycle.cjs`（netease、qq）、`electron/osEncryption.cjs`（kugou、qq，就是 `api.seal` 要包的東西）、`electron/networkRecorder.cjs`（netease 的 worker 自己建一份）、`shared/networkErrorText.cjs`（netease）、`electron/transcode/protocol.cjs` 的 `parseRangeHeader`（ytm、spotify）。方案 §6.1 規定 `sources/**` 不得 import `electron/**`，這五個要進 kit 或由 `api` 給。
8. 使用者自己伺服器的自簽名證書（fnmusic），要不要進啟用確認。
9. 媒體請求出錯的日誌（kugou），可以不要。

另外兩點不是缺成員，是 S2 做來源校驗時要定的：

- 方案 §5.4 給 `folia-mods:rpc` 加「主視窗來源校驗」。現有平臺通道的信任面有三種：主視窗（qishui、bodian、ytm、spotify、fnmusic）、主視窗加遙控視窗（kugou 的兩條通道和 `loginBackendIpc.cjs` 的全部通道）、主窗口的主 frame（appleMusic）。遙控視窗的程式碼不調 omni（`src/components/remote/` 里只用了 `externalClock`），模組也只在主視窗啟動（`src/bootstrap.tsx:58-61`），所以收緊到主視窗不會斷功能；但 appleMusic 現在多一層主 frame 的檢查，rpc 的校驗建議照它做到 frame。
- `preload.cjs:172-198` 這一段裡，172 行的 `fetchLyricProxy` 宿主自己的 AMLL 來源也在用（`src/utils/lyrics/providers/amllApi.ts`），175-176 行的 `getLoginDiagnostics`、`runLoginSelfCheck` 是按 providerId 的通用通道；`main.cjs:3918-3929` 的歌詞中繼域名錶裡有宿主自己的 `api.amll.dev`。這幾處不能隨平臺塊整段刪。

## 7. 與方案不符之處

共 **11 條**。前三條影響設計，其餘是清單和數字上的出入。

1. **視窗重建後，沒被接手的外部播放不會自動重新播放**（§4.2「新窗口按交接位置重新 `play(item, startSec)`」，§13 第二條）。現在的程式碼：`adoptExternalPlayback`（`src/services/onlineMusic/externalPlayback.ts:595-647`）問一次播放器的狀態；狀態不是這首歌、或者問不到，就回 `false`，路線退回 `web`；呼叫方（`src/components/app/playback/restore/useElectronWindowPlaybackHandoff.ts:386-401`）接著把播放器暫停（失敗只記日誌）、把這首歌顯示成暫停，等使用者按播放才重新開始（`restorePlaybackSource.ts:382-399` 的註釋也是這麼寫的）。過程是乾淨的，不拋錯、不雙重出聲，但結果是「停在原位置、暫停」，不是「重新播放」。`surface` 要做到方案說的效果，S6 得加一段：交接快照說在播、接手失敗、這首歌是 `surface` 路線時，按交接位置調 `play`。音源沒有實現 `adopt` 本身不是問題：`omni.adoptExternalPlayback`（`omni.ts:1135-1137`）用可選鏈調它，沒有就什麼都不做；Spotify 現在就是有 `externalPlayback`、沒有 `adopt` 的音源，接手靠路線自己完成。
2. **25 個開關裡有兩個不能從「成員在不在」推導**（§4.1）。`personalFmModes`：netease、qishui 為 true，可是 `getPersonalFmCatalog` 是 qq、qishui 實現的，兩邊對不上（netease 沒有這個成員，模式表用的是宿主裡的預設表，見第 10 條；qq 有這個成員但開關是 false）。它得在 `recommendations@1` 裡明寫。`wordByWordLyrics`：六家為 true，宿主沒有任何地方讀它，可以直接刪；`userCloud`、`listeningRank` 同樣沒有讀它的地方（宿主直接看 `getCloudCollection`、`getListeningRankCollections` 在不在），這兩個推導得出來，只是不用推導。另外 `songDetail` 沒有任何內建音源設，只有模組適配層在用（`omniProviders.ts:77`，讀在 `src/mods/runtime/omni/omniDto.ts:103`）。
3. **「成員與內部契約的對應子介面一一對應」不成立**（§4.1）。內部是 13 個子介面，公開是 15 個能力：`playback` 拆成 `songs` 和 `playback.audio`；`songMetadata` 沒有對應的能力（由歌曲 DTO 取代）；`covers`、`playback.surface` 沒有內部的前身；頂層還有 13 個成員不屬於任何子介面，其中 4 個歸不進能力（第 4 節）。
4. **§5.5「誰在用」有四處和程式碼對不上**：bodian 用的是 `net.request` 不是 `api.net.fetch`；沒有任何平臺程式碼調 `resolveProxy`（ytm、spotify 用的是分割槽的 `setProxy({ mode: 'system' })`，`resolveProxy` 只在自檢裡，`loginBackendIpc.cjs:104`）；appleMusic 不用 electron-store 和 safeStorage；`api.onBeforeQuit` 的使用者還有 qq。
5. **§5.5 的表缺 9 項設施**，見第 6 節。
6. **§5.5 末段的 `main.cjs` 平臺塊行號清單不全**。清單是 `158-205, 367-449, 3850-3929, 5054-5100, 5419-5427, 6430-6432, 6702-6720, 7378-7463`；漏了 `71-86`（平臺模組的 `require`）、`2945`（`getNeteasePort`）、`4873-4884`、`4909`、`4966`（Spotify 的快取檔案進媒體快取預算）、`6245-6246`（銷燬 YouTube Music 的沙箱窗口）、`6796`（`qqBackend.stop()`）、`7883`（`appleMusicClient.close()`）；`6467-6468` 只在 §5.4 提到。清單裡的 `3850-3929` 和 `preload.cjs:172-198` 各含宿主自己要留的行（第 6 節末尾）。
7. **§2 第 10 條的測試數只算了渲染側**。直接 import `src/services/onlineMusic/<id>/` 的測試檔案是 94 個，和方案一致；import `electron/<id>/` 的測試檔案有 56 個，其中 36 個不在那 94 個裡，合起來 130 個。S4 的夾具和 S5 的路徑批次改要算上這 36 個。
8. **§5.3 的「清除資料」清單漏了網易雲在系統臨時目錄的兩個檔案**（第 6 節）。
9. **§11 引用的 `local-windows-installer-build` 不在儲存庫裡**。`skills/` 下沒有這個 skill，`docs/repository-layout.md` 的 skill 索引裡也沒有；實施的人按名字找不到它。
10. **網易雲的 FM 模式表在宿主里，§7 的去硬編碼表沒有這一行**。`src/services/onlineMusic/fmModes.ts:98-100` 的 `DEFAULT_PERSONAL_FM_CATALOG` 是網易雲的模式和場景；`omni.getPersonalFmCatalog`（`omni.ts:951-953`）在音源沒有 `getPersonalFmCatalog` 時回它。方案 §6.1 把 `fmModes` 整個歸進 kit 的共用函式；這張預設表應當搬進網易雲的模組、由它實現 `getPersonalFmCatalog`，宿主的預設值改成空。
11. **§7 的去硬編碼表漏了兩處**：`src/utils/lyrics/lyricMatchSources.ts:111`（AMLL 候選的副歌寫死問 netease）和同文件第 6 行對 `qq/qqLyricProvider` 的直接 import（第 5 節）。

`deps.asar` 樣例裡發現的三件和方案假設有出入的事，寫在 `dev/folium/folium-2-plan.md` 第 13 節那一條下面，這裡不重複。

核對過、和程式碼一致的：方案裡引用的行號（§2、§4、§5.4、§7 抽查了 43 處，都指到了說的那段程式碼；其中 `modProtocol.cjs:98-128` 是請求處理函式，要改的副檔名表在同文件第 73 行）；「約 30 個同步成員」；`externalPlayback.isStatusForSong` 在 500 ms 輪詢裡（`externalPlayback.ts:25`）；`omni.providers` 是四個方法的簡化音源；bodian 主程序 176 行；直接 import 渲染側平臺目錄的測試 94 個、import `providerRegistry` 或 `omni` 的測試 88 個；網易雲後端沒有關閉入口（`neteaseBackend.cjs:83-90`）；`providerStorage` 的會話鍵是 `online_provider:<id>:<key>`、用它的平臺目錄正好是 netease、kugou、qq 三家；`node_modules` 里有 rolldown、沒有 esbuild；`folia-mod://` 協議已經帶 `stream` 和 `corsEnabled`（`modProtocol.cjs:86-94`）。

## 8. 沒有驗證到的

- 方案 §13 第三條：各平臺依賴閉包的檔案數和體積（網易雲 4778 個檔案 / 47.8 MB、QQ 2567 個檔案）沒有重新量。
- 方案 §8 的「約 40 處判斷，Provider 本身各 1 處」（netease、kugou、qq 區分桌面與網頁的程式碼量）沒有數。
- 「內建實現」一列取自 Node 環境下的執行時物件。九家的 Provider 物件裡沒有按環境增減成員的寫法，但成員內部按環境走不同分支的情況（例如 `getAvailability` 在網頁版回 `runtime-unavailable`）這份表不反映。
- 「宿主讀它的地方」靠語言服務的語義引用。按名字取成員的寫法找到並補了兩類（`askProviderCache`、`providerSupports`）。在 `src/` 裡搜過 `playback?.[名字]` 這種寫法（十三個子介面的名字加 `provider`），平臺目錄之外只有 `providerRegistry.ts:85` 一處；經過中間變數再按名字取的寫法，這種搜法找不到。
- 第 6 節只讀了主程序程式碼怎麼用宿主設施，沒有執行各平臺去核對。Windows 以外系統上的分支（macOS 的 Apple Music 伴侶程式、Linux 的 safeStorage 後端）只讀了程式碼。
- 第 4.1 節建議 `normalizeUser`、`normalizeCollection` 不進契約，前提是舊快照能由適配層整理；九家裡誰的舊快照形狀真的和現在不同，沒有逐家核對。

## 附錄 A：omni 方法 → 宿主呼叫方

只列第 2 節裡出現過的 omni 方法（碰到契約成員的那些）。行號是呼叫處；測試檔案單列在後面。`src/services/onlineMusic/omni.ts` 自己內部的互相呼叫也算在內。

| omni 方法（omni.ts 行號） | 宿主呼叫方 | 測試 |
| --- | --- | --- |
| `omni.getProviderSummaries`（531） | `src/services/onlineMusic/omni.ts:555` `src/library/core/account/providerAccountDeps.service.ts:49` `src/components/app/search/searchSources.ts:67` `src/hooks/useLyricMatchSources.ts:14` `src/services/onlineMusic/playbackReportGate.ts:47` `src/components/app/scratchpad/useScratchpadHistory.ts:22` `src/hooks/useAccountReads.ts:33` `src/mods/runtime/hostAccount.ts:102,126` `src/mods/runtime/omni/omniResolveCache.ts:71,81` `src/mods/runtime/omni/hostOmni.ts:143,433` | `unit/onlineMusic/omni.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.isSongLiked`（560） | `src/services/onlineMusic/omni.ts:578,1519,1525` `src/components/app/AddToPlaylistHost.tsx:188` `src/utils/resolveSongLiked.ts:32` | `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/omniLikePresses.test.ts` |
| `omni.getActiveCapabilities`（583） | `src/library/core/collection/dailyRecommendationLoad.service.ts:12` `src/components/command-palette/commands/navigationCommands.ts:51` `src/components/modal/settings/pages/HomePage.tsx:103` | `unit/onlineMusic/omni.test.ts` |
| `omni.getProviderCapabilities`（587） | `src/library/core/home/online/onlineHomeProvider.service.ts:26` `src/library/core/account/providerAccountDeps.service.ts:38` `src/services/onlineMusic/playbackReportGate.ts:48` `src/hooks/usePersonalFmModeController.ts:70` `src/mods/runtime/omni/hostOmni.ts:144,434` | `unit/onlineMusic/omni.test.ts` |
| `omni.supportsDailySongs`（591） | `src/library/core/home/online/onlineHomeFeedDeps.service.ts:13` | `unit/onlineMusic/bodianReview.test.ts` |
| `omni.getProviderLabel`（595） | `src/components/login/PlatformMark.tsx:16` `src/components/panelTab/OnlineLyricsTab.tsx:46` `src/utils/playerLikeAvailability.ts:39` `src/library/core/home/online/onlineHomeProvider.service.ts:32` `src/library/core/account/providerAccountDeps.service.ts:50` `src/services/onlineMusic/failure/onlineFailureTexts.ts:84` `src/mods/market/ModDetailSections.tsx:51` `src/components/app/search/SearchTabs.tsx:24` `src/components/app/AddToPlaylistHost.tsx:63` `src/components/app/scratchpad/scratchpadModel.ts:14` `src/components/app/dialogs/useProviderSignOut.ts:27` `src/components/app/playback/bridges/useElectronPlaybackBridge.ts:190` `src/components/app/playback/start/useLibraryPlaybackController.ts:475,1769` | `unit/onlineMusic/onlineFailureTexts.test.ts` |
| `omni.searchSongs`（602） | `src/mods/runtime/omni/hostOmni.ts:209` | `unit/onlineMusic/omni.test.ts` |
| `omni.searchProviderSongs`（609） | `src/stores/useSearchNavigationStore.ts:181` `src/components/app/playback/start/useLibraryPlaybackController.ts:1025` `src/components/app/stage/useStagePlayerSearchBridge.ts:30` `src/mods/runtime/omni/hostOmni.ts:205` | `unit/onlineMusic/omni.test.ts` |
| `omni.getProviderSearchKinds`（622） | `src/services/onlineMusic/omni.ts:641` `src/stores/useSearchNavigationStore.ts:91` | `unit/onlineMusic/omniSearchCollections.test.ts` |
| `omni.searchProviderCollections`（635） | `src/stores/useSearchNavigationStore.ts:192` | `unit/onlineMusic/omniSearchCollections.test.ts` |
| `omni.getProviderMark`（651） | `src/components/login/PlatformMark.tsx:16` | `unit/login/loginDoneFrame.test.ts` `unit/login/loginModuleKnowsNoPlatform.test.ts` |
| `omni.getLoginTexts`（656） | `src/library/core/account/providerAccountDeps.service.ts:33` | `unit/login/loginModuleKnowsNoPlatform.test.ts` `unit/login/loginView.test.ts` `unit/onlineMusic/loginFailurePlatforms.test.ts` `unit/onlineMusic/qqLoginMethod.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.watchProviders`（662） | `src/components/app/useProviderNotices.ts:11` | `unit/onlineMusic/providerWatch.test.ts` |
| `omni.getLoginLocalService`（668） | `src/library/core/account/providerAccountDeps.service.ts:34` | `unit/login/loginModuleKnowsNoPlatform.test.ts` |
| `omni.getLoginMethods`（673） | 沒有呼叫方 | `unit/onlineMusic/qqLoginMethod.test.ts` |
| `omni.resolveLoginMethods`（677） | `src/library/core/account/providerAccountDeps.service.ts:25` | `unit/onlineMusic/qqLoginMethod.test.ts` |
| `omni.getLoginForm`（685） | `src/components/login/window/loginView.ts:82` `src/components/login/window/FormLogin.tsx:20` `src/components/login/LoginHost.tsx:54` | `unit/login/formLogin.test.ts` |
| `omni.submitLoginForm`（690） | `src/library/core/account/providerAccountDeps.service.ts:77` | `unit/login/formLogin.test.ts` |
| `omni.startLogin`（697） | `src/library/core/account/providerAccountDeps.service.ts:26` | `unit/onlineMusic/loginFailurePlatforms.test.ts` `unit/onlineMusic/qqLoginMethod.test.ts` `unit/spotify/spotifyLoginFailure.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.confirmsLoginInBrowser`（708） | `src/library/core/account/providerAccountDeps.service.ts:29` | `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.opensLoginPageItself`（714） | `src/library/core/account/providerAccountDeps.service.ts:30` | — |
| `omni.openLoginPage`（718） | `src/library/core/account/providerAccountDeps.service.ts:31` | `unit/spotify/spotifyLoginFailure.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.checkLogin`（724） | `src/library/core/account/providerAccountDeps.service.ts:27` | `unit/onlineMusic/loginFailurePlatforms.test.ts` `unit/spotify/spotifyLoginFailure.test.ts` |
| `omni.cancelLogin`（731） | `src/library/core/account/providerAccountDeps.service.ts:28` | — |
| `omni.getLoginDiagnostics`（736） | `src/library/core/account/providerAccountDeps.service.ts:35` | `unit/login/loginDiagnosticReport.test.ts` `unit/onlineMusic/qqLoginMethod.test.ts` |
| `omni.canRunLoginSelfCheck`（746） | `src/library/core/account/providerAccountDeps.service.ts:36` | — |
| `omni.runLoginSelfCheck`（750） | `src/library/core/account/providerAccountDeps.service.ts:37` | — |
| `omni.checksAfterLogin`（755） | `src/library/core/account/providerAccountDeps.service.ts:39` | — |
| `omni.checkAfterLogin`（760） | `src/library/core/account/providerAccountDeps.service.ts:40` | — |
| `omni.hasSetup`（765） | `src/components/login/LoginHost.tsx:147` `src/library/core/account/providerAccountDeps.service.ts:41` `src/components/command-palette/commands/providerSetupCommand.ts:19` `src/components/app/playback/start/usePlaybackQueueController.ts:221` | `unit/playback/onlinePlaybackStop.test.ts` |
| `omni.getSetup`（769） | `src/library/core/account/providerAccountDeps.service.ts:42` | — |
| `omni.runSetupAction`（773） | `src/library/core/account/providerAccountDeps.service.ts:43` | — |
| `omni.getLoginTtlMs`（780） | `src/library/core/account/providerAccountDeps.service.ts:32` | `unit/onlineMusic/qqLoginMethod.test.ts` `unit/spotify/spotifyProvider.test.ts` |
| `omni.getUserPlaylists`（785） | 沒有呼叫方 | — |
| `omni.readAccount`（793） | `src/library/core/account/providerAccountDeps.service.ts:69` `src/hooks/useAccountReads.ts:34` | `dev/probes/homeBehavior/useHomeProbeHarness.ts` `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/neteaseAccountKept.test.ts` |
| `omni.signOutAccount`（799） | `src/components/app/dialogs/useProviderSignOut.ts:38` | `dev/probes/accountBehavior/useAccountProbeHarness.ts` `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/neteaseAccountKept.test.ts` |
| `omni.refreshProviderPlaylists`（806） | `src/services/onlineMusic/omni.ts:1444,1484,1489` `src/App.tsx:811` | `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/omni.test.ts` |
| `omni.getPlaylistsForSong`（811） | `src/components/app/AddToPlaylistHost.tsx:118,123` | `unit/onlineMusic/omni.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.canAddSongToPlaylist`（829） | `src/services/onlineMusic/omni.ts:842,1467` `src/stores/useAddToPlaylistStore.ts:62` `src/components/app/AddToPlaylistHost.tsx:57` `src/components/app/playback/start/useLibraryPlaybackController.ts:472` | `unit/onlineMusic/omni.test.ts` `unit/qishui/capabilities.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.canCreatePlaylistForSong`（839） | `src/services/onlineMusic/omni.ts:1436` `src/components/app/AddToPlaylistHost.tsx:58` | `unit/qishui/capabilities.test.ts` `unit/spotify/spotifyProvider.test.ts` |
| `omni.canLikeSong`（846） | `src/services/onlineMusic/omni.ts:1511` `src/components/panelTab/FmTab.tsx:59` `src/stores/useAddToPlaylistStore.ts:62` `src/utils/playerLikeAvailability.ts:34` `src/components/app/AddToPlaylistHost.tsx:60,118` `src/components/app/playback/bridges/useElectronPlaybackBridge.ts:186` `src/components/app/playback/start/useLibraryPlaybackController.ts:1765` | `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/qqOmniGates.test.ts` `unit/qishui/capabilities.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.canEditCollectionTracks`（855） | 沒有呼叫方 | `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/qqOmniGates.test.ts` `unit/qishui/capabilities.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.canDislikeSong`（867） | `src/services/onlineMusic/omni.ts:1599` `src/utils/playerLikeAvailability.ts:54` `src/components/app/playback/bridges/usePlaybackInteractionBridge.ts:221` | `unit/onlineMusic/omni.test.ts` `unit/qishui/capabilities.test.ts` |
| `omni.canDislikeCollectionSongs`（876） | 沒有呼叫方 | — |
| `omni.canSubscribeCollection`（882） | `src/services/onlineMusic/omni.ts:1401` | `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/qqOmniGates.test.ts` `unit/qishui/capabilities.test.ts` `unit/spotify/spotifyProvider.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.getUserAlbums`（899） | `src/library/core/home/online/onlineHomeFeedDeps.service.ts:10` | — |
| `omni.getLikedSongIds`（904） | 沒有呼叫方 | — |
| `omni.getProviderLikedSongIds`（908） | `src/services/onlineMusic/omni.ts:463` | — |
| `omni.getCloudCollection`（912） | 沒有呼叫方 | — |
| `omni.getHomeFeed`（916） | `src/library/core/home/online/onlineHomeFeedDeps.service.ts:11` | `unit/library/app/libraryHomePreferenceSaves.test.ts` `unit/onlineMusic/bodianReview.test.ts` `unit/onlineMusic/qqOmniGates.test.ts` |
| `omni.getPersonalFmCatalog`（951） | `src/library/app/createLibraryHomePort.ts:82` `src/hooks/usePersonalFmCatalog.ts:10` | `unit/onlineMusic/omni.test.ts` |
| `omni.getPersonalFmStationCatalog`（956） | `src/library/app/createLibraryHomePort.ts:76` `src/hooks/usePersonalFmCatalog.ts:24` | `unit/onlineMusic/omni.test.ts` |
| `omni.getPersonalFm`（960） | `src/library/app/createLibraryHomePort.ts:109` `src/library/core/collection/resource/createCollectionResource.service.ts:20` `src/components/app/playback/start/usePlaybackQueueController.ts:1397` `src/hooks/usePersonalFmModeController.ts:133` | `unit/onlineMusic/omni.test.ts` |
| `omni.getDailySongs`（964） | `src/library/core/collection/dailyRecommendationLoad.service.ts:19` | — |
| `omni.getRecommendationHistory`（968） | 沒有呼叫方 | — |
| `omni.getRecommendationHistoryDates`（972） | 沒有呼叫方 | — |
| `omni.getRecommendationHistorySongs`（976） | 沒有呼叫方 | — |
| `omni.getDailyStyleGroups`（982） | 沒有呼叫方 | — |
| `omni.getDailyStyleSongs`（986） | `src/library/core/collection/dailyRecommendationLoad.service.ts:15` | — |
| `omni.setDailyStyle`（992） | 沒有呼叫方 | — |
| `omni.supportsRecommendationPreferences`（1003） | `src/components/recommendationPreferences/useRecommendationPreferencesStore.ts:16` | `unit/onlineMusic/recommendationPreferences.test.ts` |
| `omni.getRecommendationPreferenceEntries`（1007） | `src/components/recommendationPreferences/useRecommendationPreferencesStore.ts:31` | `unit/onlineMusic/recommendationPreferences.test.ts` |
| `omni.getRecommendationPreferences`（1014） | `src/components/recommendationPreferences/useRecommendationPreferencesStore.ts:75` | `unit/onlineMusic/recommendationPreferences.test.ts` |
| `omni.saveRecommendationPreferences`（1022） | `src/components/recommendationPreferences/useRecommendationPreferencesStore.ts:106` | `unit/onlineMusic/recommendationPreferences.test.ts` |
| `omni.supportsExplore`（1044） | 沒有呼叫方 | `unit/ytm/ytmOmni.test.ts` |
| `omni.getExploreFeed`（1051） | `src/stores/useExploreFeedStore.ts:105` | `unit/ytm/ytmOmni.test.ts` |
| `omni.getExploreSectionItems`（1055） | `src/stores/useExploreFeedStore.ts:190,448` | `unit/ytm/ytmOmni.test.ts` |
| `omni.exploreSongsShownAs`（1060） | `src/components/app/home/explore/ownSections.ts:35` | — |
| `omni.getSongDetail`（1065） | `src/services/lyricExport/resolveExportMetadata.ts:133` `src/components/app/playback/start/usePlaybackQueueController.ts:1658,1720` `src/components/app/playback/start/useLibraryPlaybackController.ts:1003` | `unit/mod-system/foliumExperimental.test.ts` `unit/qishui/failure.test.ts` |
| `omni.getSongDetails`（1077） | `src/mods/runtime/omni/hostOmni.ts:233,235` | `unit/onlineMusic/omni.test.ts` `unit/qishui/failure.test.ts` |
| `omni.canPlaySong`（1114） | `src/services/onlineMusic/externalPlayback.ts:183` `src/services/prefetchService.ts:315` `src/components/app/playback/playableSong.ts:19,28` `src/components/app/playback/start/usePlaybackQueueController.ts:836` `src/components/app/playback/restore/restorePlaybackSource.ts:401` | `unit/prefetchAnalysisScope.test.ts` `unit/onlineMusic/omni.test.ts` |
| `omni.playSongExternally`（1125） | `src/services/onlineMusic/externalPlayback.ts:248,549` | — |
| `omni.adoptExternalPlayback`（1135） | `src/services/onlineMusic/externalPlayback.ts:633` | — |
| `omni.isExternalPlaybackPrepared`（1139） | `src/components/app/playback/start/usePlaybackQueueController.ts:653` | — |
| `omni.prepareExternalPlaybackQueue`（1143） | `src/services/onlineMusic/externalPlayback.ts:187` | — |
| `omni.pauseExternalPlayback`（1149） | `src/services/onlineMusic/externalPlayback.ts:318,563,730,775,802` | — |
| `omni.resumeExternalPlayback`（1155） | `src/services/onlineMusic/externalPlayback.ts:814` | — |
| `omni.seekExternalPlayback`（1161） | `src/services/onlineMusic/externalPlayback.ts:835` | — |
| `omni.setExternalPlaybackVolume`（1168） | `src/services/onlineMusic/externalPlayback.ts:480` | — |
| `omni.setExternalPlaybackRepeatOne`（1175） | `src/services/onlineMusic/externalPlayback.ts:277,780` | — |
| `omni.getExternalPlaybackStatus`（1182） | `src/services/onlineMusic/externalPlayback.ts:433,580,618` | — |
| `omni.isExternalPlaybackStatusForSong`（1188） | `src/services/onlineMusic/externalPlayback.ts:311,623` | — |
| `omni.getAudioQualityLevels`（1195） | `src/components/panelTab/AccountTab.tsx:69` | `unit/spotify/spotifyRecommendations.test.ts` `unit/ytm/ytmUltra.test.ts` |
| `omni.resolveAudioQuality`（1201） | `src/components/panelTab/AccountTab.tsx:71` `src/services/prefetchService.ts:265` `src/services/onlinePlayback.ts:62` | `unit/spotify/spotifyRecommendations.test.ts` `unit/ytm/ytmUltra.test.ts` |
| `omni.getAudioSource`（1205） | `src/services/prefetchService.ts:278` `src/services/onlinePlayback.ts:146` | `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/omniAudioFailure.test.ts` `unit/onlineMusic/onlineFailurePlatforms.test.ts` `unit/qishui/capabilities.test.ts` `unit/spotify/spotifyRecommendations.test.ts` `unit/ytm/ytmUltra.test.ts` |
| `omni.previewNoticeKey`（1256） | `src/components/app/playback/source/previewNotice.ts:53` | — |
| `omni.canReportPlayback`（1275） | `src/components/app/playback/bridges/usePlaybackReporter.ts:36` | `unit/onlineMusic/omni.test.ts` |
| `omni.reportPlayback`（1281） | `src/services/onlineMusic/playbackReportGate.ts:107` | `unit/onlineMusic/omni.test.ts` |
| `omni.getLyrics`（1289） | `src/services/prefetchService.ts:383` `src/services/onlinePlayback.ts:270` `src/components/app/playback/restore/restorePlaybackSource.ts:464` `src/components/app/playback/start/useLibraryPlaybackController.ts:393,1029,1626` `src/mods/runtime/omni/hostOmni.ts:318` | `unit/mod-system/foliumExperimental.test.ts` `unit/mod-system/foliumOmni.test.ts` `unit/onlineMusic/omni.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.getChorusRanges`（1304） | 沒有呼叫方 | `unit/onlineMusic/omni.test.ts` |
| `omni.prefersOwnWordByWordLyrics`（1311） | `src/services/prefetchService.ts:415` `src/services/onlinePlayback.ts:216` | — |
| `omni.getLyricSearchAlias`（1316） | `src/services/prefetchService.ts:431` `src/services/onlinePlayback.ts:313` `src/components/app/playback/start/useLibraryPlaybackController.ts:1633` | — |
| `omni.getAlternateArtistName`（1321） | `src/services/prefetchService.ts:430` `src/services/onlinePlayback.ts:312` `src/components/app/playback/start/useLibraryPlaybackController.ts:1632` | `unit/ytm/ytmOmni.test.ts` |
| `omni.getSongAvailability`（1325） | `src/mods/runtime/omni/hostOmni.ts:306` | — |
| `omni.getSongReplacement`（1331） | `src/components/app/playback/start/usePlaybackQueueController.ts:788,791` | `unit/playback/onlinePlaybackStop.test.ts` |
| `omni.getCollectionTracks`（1336） | `src/library/core/collection/resource/createCollectionResource.service.ts:18` `src/mods/runtime/omni/hostOmni.ts:408` | `unit/onlineMusic/omni.test.ts` `unit/onlineMusic/onlineFailurePlatforms.test.ts` `unit/qishui/capabilities.test.ts` |
| `omni.getAlbumDetail`（1370） | `src/mods/runtime/omni/hostOmni.ts:369` | — |
| `omni.getCollectionDetail`（1374） | `src/library/core/collection/resource/createCollectionResource.service.ts:19` | — |
| `omni.getArtistDetail`（1381） | `src/library/core/artist/artistResourceDeps.service.ts:13` `src/mods/runtime/omni/hostOmni.ts:369` | — |
| `omni.getArtistSongs`（1385） | `src/library/core/artist/artistResourceDeps.service.ts:14` `src/mods/runtime/omni/hostOmni.ts:408` | — |
| `omni.getArtistAlbums`（1389） | `src/library/core/artist/artistResourceDeps.service.ts:15` `src/mods/runtime/omni/hostOmni.ts:421` | — |
| `omni.getSubscriptionStatus`（1393） | 沒有呼叫方 | `unit/onlineMusic/omni.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.subscribe`（1399） | 沒有呼叫方 | `unit/onlineMusic/omni.test.ts` `unit/ytm/ytmOmni.test.ts` |
| `omni.updateCollectionTracks`（1412） | `src/services/onlineMusic/omni.ts:1478` | `unit/onlineMusic/omni.test.ts` `unit/qishui/capabilities.test.ts` |
| `omni.createPlaylistWithSongs`（1432） | `src/services/onlineMusic/omni.ts:1428` `src/components/app/playback/start/useLibraryPlaybackController.ts:498` | — |
| `omni.addSongsToPlaylist`（1457） | `src/services/onlineMusic/omni.ts:1441,1450` `src/components/app/playback/start/useLibraryPlaybackController.ts:483` | `unit/onlineMusic/omni.test.ts` |
| `omni.pressSongLike`（1509） | `src/services/onlineMusic/omni.ts:1535` `src/components/app/playback/start/useLibraryPlaybackController.ts:1778` | `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/omniLikePresses.test.ts` `unit/player-panel/playerPanelLikedState.test.ts` |
| `omni.endLikedListRead`（1564） | `src/library/core/collection/resource/createCollectionResource.service.ts:26` | `unit/onlineMusic/omniLikePresses.test.ts` `unit/onlineMusic/omniLikedChecks.test.ts` |
| `omni.accountMoment`（1578） | `src/hooks/useAccountReads.ts:42,51` | `unit/onlineMusic/accountRead.test.ts` `unit/onlineMusic/omniAccountMoments.test.ts` `unit/onlineMusic/omniLikedChecks.test.ts` |
| `omni.songsInPlay`（1588） | `src/hooks/useAccountReads.ts:63` | `unit/onlineMusic/omniLikedChecks.test.ts` |
| `omni.dislikeSong`（1597） | `src/components/app/playback/bridges/usePlaybackInteractionBridge.ts:223` | `unit/onlineMusic/omni.test.ts` `unit/qishui/capabilities.test.ts` |
| `omni.canResolveCatalogRef`（1605） | `src/hooks/useOnlineSongMetadataHydration.ts:39` `src/mods/runtime/omni/hostOmni.ts:328` | — |
| `omni.resolveCatalogRefs`（1612） | `src/hooks/useOnlineSongMetadataHydration.ts:43` | — |
| `omni.getSongPageUrl`（1631） | `src/mods/runtime/omni/hostOmni.ts:307` | — |
| `omni.getRawRequestInfo`（1639） | `src/mods/folium/platformRaw.ts:112,131` | `unit/onlineMusic/neteaseRaw.test.ts` |
| `omni.describeRawEndpoint`（1645） | `src/mods/folium/platformRaw.ts:133` | — |
| `omni.checkRawParams`（1651） | `src/mods/folium/platformRaw.ts:146` | — |
| `omni.requestProviderRaw`（1658） | `src/mods/folium/platformRaw.ts:184` | `unit/onlineMusic/neteaseRaw.test.ts` |

第 2 節沒有出現的 omni 方法（不碰契約成員，只管帳號快取、音訊地址的記錄等）：`invalidateActiveRequests`、`getActiveRequestGeneration`、`subscribeProviders`、`getProviderRegistryVersion`、`getActiveProviderSummary`、`toggleSongLike`、`subscribeRecommendationPreferenceSaves`、`canPlayExternally`、`levelOfAudioSource`、`isPreviewAudioSource`、`audioSourceMetadataVersion`、`previewClipStartMsOfAudioSource`、`createPlaylistWithSong`、`addSongToPlaylist`、`likeSong`、`beginLikedListRead`、`getSongCatalogRefs`。

## 附錄 B：繞過 omni 的函式 → 呼叫方

第 2 節裡帶 ⚠ 的位置所在的函式，和呼叫這些函式的地方。S1 去硬編碼、S3 寫適配層時，這些呼叫方看到的行為不能變。

| 函式（檔案:行號） | 呼叫方（不含測試） | 測試 |
| --- | --- | --- |
| `platformAccess`（`src/utils/lyrics/lyricMatchSources.ts:125`） | `src/utils/lyrics/lyricMatchSources.ts:164` | — |
| `matchLyrics`（`src/services/localMusicService.ts:1335`） | `src/components/app/playback/start/useLibraryPlaybackController.ts:538,664` | 1 個檔案：`unit/services/localMusicLyricsMatch.test.ts` |
| `getSongAvailability`（`src/services/onlineMusic/songAvailability.ts:12`） | `src/services/onlineMusic/songAvailability.ts:20,28` | 1 個檔案：`unit/onlineMusic/providerRegistry.test.ts` |
| `getSongReplacement`（`src/services/onlineMusic/songAvailability.ts:38`） | 沒有 | 1 個檔案：`unit/onlineMusic/providerRegistry.test.ts` |
| `askPlayedSong`（`src/services/onlineMusic/songAvailability.ts:49`） | `src/components/app/playback/start/usePlaybackQueueController.ts:576` | — |
| `keepsOwnSongAudio`（`src/services/onlineMusic/providerRegistry.ts:77`） | `src/services/automix/profileService.ts:320,401` `src/services/playedTrackCache.ts:74` | — |
| `canPlayOnlineMusicSong`（`src/services/onlineMusic/providerRegistry.ts:97`） | 沒有 | 1 個檔案：`unit/onlineMusic/providerRegistry.test.ts` |
| `matchUnderArtist`（`src/utils/lyrics/autoMatchBestLyric.ts:172`） | `src/utils/lyrics/autoMatchBestLyric.ts:491,508,521` | — |
| `autoMatchBestLyric`（`src/utils/lyrics/autoMatchBestLyric.ts:485`） | `src/services/prefetchService.ts:426` `src/services/localMusicService.ts:1362` `src/services/onlinePlayback.ts:308` `src/components/app/playback/start/useLibraryPlaybackController.ts:977,1527,1578,1628` | 5 個檔案：`unit/lyrics/autoMatchBestLyric.test.ts` `unit/lyrics/autoMatchNonPlatformSource.test.ts` `unit/lyrics/lyricSourceStoredValues.test.ts` `unit/qishui/localSongMatch.test.ts` `unit/services/localMusicLyricsMatch.test.ts` |
| `fetchAmllDbCandidateLyrics`（`src/utils/lyrics/lyricMatchSources.ts:103`） | `src/utils/lyrics/lyricMatchSources.ts:143` | — |
| `getProviderChorusRanges`（`src/utils/lyrics/autoMatchBestLyric.ts:32`） | `src/utils/lyrics/autoMatchBestLyric.ts:322` | — |
| `getProviderSongMetadata`（`src/services/onlineMusic/songMetadata.ts:10`） | `src/services/onlineMusic/songMetadata.ts:31,35,39,43` `src/services/sync/syncFingerprint.ts:21,40` `src/utils/playbackSongMeta.ts:14,25` `src/components/panelTab/shell/SongHeader.tsx:39` `src/components/panelTab/shell/SongCredits.tsx:42` `src/services/prefetchService.ts:423,494` `src/utils/lyrics/matchResult.ts:17,21,25,29,38` `src/services/onlineMetadataSearchService.ts:77` `src/services/localMusicService.ts:1446` `src/components/command-palette/queueSearchIndex.ts:45,68` `src/utils/songNameFormatter.tsx:11` `src/components/command-palette/queueSongMatches.ts:11,14` `src/components/app/search/SearchResultRow.tsx:51` `src/components/modal/lyric-match/NavidromeSongLyricMatch.tsx:30` `src/components/modal/lyric-match/OnlineSongLyricMatch.tsx:24` `src/components/modal/UnavailableReplacementDialog.tsx:50` `src/services/onlinePlayback.ts:304` `src/utils/stagePlayerSnapshot.ts:34,48,117,123,214` `src/components/app/playback/start/usePlaybackQueueController.ts:245,1603` `src/components/hifi/useHifiMpris.ts:77` `src/utils/appNavidromeLyrics.ts:84` `src/services/playedTrackCache.ts:126` `src/components/app/playback/start/useLibraryPlaybackController.ts:971,1005,1080,1575,1622` `src/hooks/useNavidromeScrobbleReporter.ts:64,86,87` `src/components/app/playback/bridges/usePlaybackReporter.ts:41` `src/components/app/stage/useStagePlayerSearchBridge.ts:15` | — |
| `createProviderAccountController`（`src/library/core/account/providerAccountController.service.ts:160`） | `src/library/app/useLibraryAccountController.ts:29` | 2 個檔案：`dev/probes/loginAccountTab.probe.tsx` `unit/library/core/providerAccountController.test.ts` |
| `createAccountReads`（`src/services/onlineMusic/account/accountRead.ts:161`） | `src/services/onlineMusic/omni.ts:471` | — |
| `playlistsOf`（`src/services/onlineMusic/account/accountRead.ts:145`） | `src/services/onlineMusic/account/accountRead.ts:371,443` | — |
| `canResolveSongCatalogRef`（`src/services/onlineMusic/catalogRefs.ts:20`） | `src/services/onlineMusic/catalogRefs.ts:118,120` `src/components/panelTab/shell/SongCredits.tsx:48,105` `src/library/suites/grid/shared/polaroidCardParts.tsx:144` `src/library/suites/grid/shared/PolaroidCard.tsx:111` `src/library/suites/bravais/BravaisCollection.tsx:208,213` `src/library/suites/bravais/useBravaisArtistLinks.ts:46,51` `src/components/app/search/SearchResultRow.tsx:58,112` `src/library/suites/tui/LibraryTuiArtist.tsx:137,168,256,269` `src/library/suites/tui/LibraryTuiRow.tsx:79,82` `src/library/suites/tui/LibraryTuiView.tsx:202,212` | 1 個檔案：`unit/onlineMusic/catalogRefs.test.ts` |
| `resolveCollectionArtistCatalogId`（`src/services/onlineMusic/catalogRefs.ts:166`） | `src/library/suites/bravais/BravaisCollection.tsx:296` `src/library/suites/grid/collection/GridView.tsx:1616` | 1 個檔案：`unit/onlineMusic/catalogRefs.test.ts` |
| `resolveSongCatalogRef`（`src/services/onlineMusic/catalogRefs.ts:90`） | `src/library/app/GridViewOverlayHost.tsx:406,495` `src/components/app/search/searchCollectionAdapters.ts:48,98` `src/App.tsx:2147,2167` | 2 個檔案：`unit/onlineMusic/catalogRefs.test.ts` `unit/onlineMusic/kugouProvider.test.ts` |
| `resolveSongCatalogRefSet`（`src/services/onlineMusic/catalogRefs.ts:110`） | `src/services/onlineMusic/omni.ts:1625` | — |
| `registerOnlineMusicProvider`（`src/services/onlineMusic/providerRegistry.ts:29`） | `src/services/onlineMusic/providerRegistry.ts:117,118,119,120,121,122,124,126,127` `src/mods/folium/registries/omniProviders.ts:152` | 22 個檔案：`unit/onlineMusic/omniAudioFailure.test.ts` `unit/services/onlineAudioLevelCache.test.ts` `dev/probes/libraryBehavior/fakeProviders.ts` `dev/probes/accountBehavior/useAccountProbeHarness.ts` `dev/probes/artistEntrance.probe.tsx` `dev/probes/collectionGrid.probe.tsx` 等 |
| `isLyricMatchSourceOffered`（`src/utils/lyrics/lyricMatchSources.ts:65`） | `src/utils/lyrics/ownWordTiming.ts:19` `src/utils/lyrics/autoMatchBestLyric.ts:208,228` | 1 個檔案：`unit/qishui/lyricAvailability.test.ts` |
| `providerSupports`（`src/services/onlineMusic/providerRegistry.ts:63`） | `src/services/onlineMusic/providerRegistry.ts:99,100,106` `src/services/onlineMusic/omni.ts:163,604,616,624,628,629,816,817,833,834,850,851,858,860,862,871,878,886,887,1046,1127,1277,1417,1418,1490,1549,1626,1627` | 2 個檔案：`unit/onlineMusic/providerRegistry.test.ts` `unit/onlineMusic/recommendationPreferences.test.ts` |
| `getProviderSongPageUrl`（`src/services/onlineMusic/songMetadata.ts:46`） | `src/components/panelTab/shell/SongCredits.tsx:54` | — |
| `askProviderCache`（`src/services/onlineMusic/providerRegistry.ts:83`） | `src/services/onlineMusic/providerRegistry.ts:92,95` | — |
| `canPlaySongExternally`（`src/services/onlineMusic/providerRegistry.ts:104`） | `src/services/onlineMusic/omni.ts:1116,1122` | — |
| `isSongUnavailable`、`getSongUnavailableLabel`、`getSongTag`（`src/services/onlineMusic/songAvailability.ts:19,23,33`，包着上面的 `getSongAvailability`，同步，列表每一行都調） | 按文件列：`src/components/app/playback/playableSong.ts` `src/components/app/playback/start/usePlaybackQueueController.ts` `src/components/app/search/SearchResultRow.tsx` `src/components/app/search/searchTrackActions.ts` `src/components/command-palette/CommandPaletteQueueRow.tsx` `src/components/panelTab/QueueTab.tsx` `src/components/wall/WallToolsQueueRow.tsx` `src/library/core/artist/useArtistView.ts` `src/library/core/collection/useCollectionView.ts` `src/library/suites/bravais/BravaisHomeExplore.tsx` `src/library/suites/bravais/describeBravaisTrack.ts` `src/library/suites/grid/collection/GridView.tsx` `src/library/suites/grid/collection/gridViewContextActions.ts` `src/library/suites/grid/shared/PolaroidCard.tsx` `src/library/suites/tui/LibraryTuiArtistRows.tsx` `src/library/suites/tui/LibraryTuiRow.tsx` | — |
| `hasProviderKeptSongAudio`（`src/services/onlineMusic/providerRegistry.ts:92`） | `src/services/automix/stems.ts:448` `src/services/playedTrackCache.ts:76` | — |
| `keepProviderSongAudio`（`src/services/onlineMusic/providerRegistry.ts:95`） | `src/services/playedTrackCache.ts:76` | — |

## 附錄 C：成員 → 全部測試檔案

第 2 節裡測試超過四個檔案的成員。數字是這個檔案裡引用它的處數。

- `id`（30 個檔案 46 處）：`unit/login/loginModuleKnowsNoPlatform.test.ts`×7、`unit/ytm/ytmUltra.test.ts`×5、`unit/login/loginDiagnosticReport.test.ts`×3、`unit/login/loginView.test.ts`×3、`unit/onlineMusic/providerRegistry.test.ts`×2、`unit/onlineMusic/recommendationPreferences.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`dev/probes/accountBehavior/useAccountProbeHarness.ts`×1、`dev/probes/collectionGrid.probe.tsx`×1、`dev/probes/exploreSurface.probe.tsx`×1、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/i18n/providerName.test.ts`×1、`unit/library/app/useLibraryAccountController.test.ts`×1、`unit/login/loginDoneFrame.test.ts`×1、`unit/login/loginFailureCase.test.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/authMembers.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1、`unit/onlineMusic/omniSearchCollections.test.ts`×1、`unit/onlineMusic/onlineFailureCase.test.ts`×1、`unit/onlineMusic/providerWatch.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1
- `displayName`（21 個檔案 22 處）：`unit/onlineMusic/providerRegistry.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`dev/probes/collectionGrid.probe.tsx`×1、`dev/probes/exploreSurface.probe.tsx`×1、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/library/app/useLibraryAccountController.test.ts`×1、`unit/mod-system/foliumExperimental.test.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1、`unit/onlineMusic/omniSearchCollections.test.ts`×1、`unit/onlineMusic/recommendationPreferences.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `getAvailability`（6 個檔案 7 處）：`unit/fnmusic/fnmusicProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/qishui/adapter.test.ts`×1
- `capabilities`（28 個檔案 67 處）：`unit/onlineMusic/omni.test.ts`×22、`unit/mod-system/foliumExperimental.test.ts`×6、`unit/onlineMusic/qqProvider.test.ts`×6、`dev/probes/libraryBehavior/fakeProviders.ts`×3、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×3、`unit/appleMusic/appleMusicProvider.test.ts`×3、`unit/onlineMusic/providerRegistry.test.ts`×2、`unit/spotify/spotifySetup.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`dev/probes/collectionGrid.probe.tsx`×1、`dev/probes/exploreSurface.probe.tsx`×1、`unit/appleMusic/appleMusicLibraryAlbums.test.ts`×1、`unit/appleMusic/appleMusicPlaylistMutation.test.ts`×1、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/library/app/useLibraryAccountController.test.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1、`unit/onlineMusic/omniSearchCollections.test.ts`×1、`unit/onlineMusic/recommendationPreferences.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `normalizeSong`（23 個檔案 27 處）：`unit/onlineMusic/providerRegistry.test.ts`×4、`unit/spotify/spotifyRecommendations.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`dev/probes/collectionGrid.probe.tsx`×1、`dev/probes/exploreSurface.probe.tsx`×1、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/library/app/useLibraryAccountController.test.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/neteaseExplore.test.ts`×1、`unit/onlineMusic/neteaseProvider.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1、`unit/onlineMusic/omniSearchCollections.test.ts`×1、`unit/onlineMusic/recommendationPreferences.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `search`（19 個檔案 52 處）：`unit/onlineMusic/kugouProvider.test.ts`×13、`unit/spotify/spotifyProvider.test.ts`×7、`unit/lyrics/autoMatchBestLyric.test.ts`×4、`unit/onlineMusic/neteaseProvider.test.ts`×4、`unit/ytm/ytmProvider.test.ts`×4、`unit/mod-system/foliumExperimental.test.ts`×3、`unit/onlineMusic/bodianProvider.test.ts`×2、`unit/onlineMusic/omni.test.ts`×2、`unit/onlineMusic/omniSearchCollections.test.ts`×2、`unit/qishui/adapter.test.ts`×2、`unit/localLibrary/onlineMetadataSearchService.test.ts`×1、`unit/lyrics/autoMatchNonPlatformSource.test.ts`×1、`unit/lyrics/lyricSourceStoredValues.test.ts`×1、`unit/mod-system/foliumFaultNotice.test.ts`×1、`unit/mod-system/foliumOmni.test.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/qishui/capabilities.test.ts`×1、`unit/qishui/localSongMatch.test.ts`×1
- `playback`（16 個檔案 128 處）：`unit/onlineMusic/qqProvider.test.ts`×45、`unit/onlineMusic/kugouProvider.test.ts`×20、`unit/onlineMusic/neteaseProvider.test.ts`×18、`unit/onlineMusic/omni.test.ts`×13、`unit/ytm/ytmProvider.test.ts`×7、`unit/onlineMusic/bodianProvider.test.ts`×5、`unit/ytm/ytmUltra.test.ts`×5、`unit/qishui/capabilities.test.ts`×4、`unit/fnmusic/fnmusicProvider.test.ts`×2、`unit/mod-system/foliumExperimental.test.ts`×2、`unit/qishui/explore.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/qishui/adapter.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1
- `lyrics`（14 個檔案 40 處）：`unit/ytm/ytmProvider.test.ts`×8、`unit/onlineMusic/kugouProvider.test.ts`×5、`unit/appleMusic/appleMusicProvider.test.ts`×3、`unit/lyrics/autoMatchBestLyric.test.ts`×3、`unit/mod-system/foliumExperimental.test.ts`×3、`unit/onlineMusic/bodianProvider.test.ts`×3、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/onlineMusic/qqProvider.test.ts`×3、`unit/spotify/spotifyProvider.test.ts`×3、`unit/onlineMusic/omni.test.ts`×2、`unit/appleMusic/appleMusicRadio.test.ts`×1、`unit/lyrics/lyricSourceStoredValues.test.ts`×1、`unit/qishui/localSongMatch.test.ts`×1、`unit/ytm/ytmOmni.test.ts`×1
- `auth`（22 個檔案 130 處）：`unit/onlineMusic/qqProvider.test.ts`×40、`unit/onlineMusic/neteaseProvider.test.ts`×16、`unit/ytm/ytmProvider.test.ts`×11、`unit/onlineMusic/kugouProvider.test.ts`×9、`unit/appleMusic/appleMusicProvider.test.ts`×8、`unit/onlineMusic/neteaseAccountKept.test.ts`×7、`unit/ytm/ytmUltra.test.ts`×6、`unit/onlineMusic/kugouQqSignOut.test.ts`×5、`unit/fnmusic/fnmusicProvider.test.ts`×4、`unit/qishui/failure.test.ts`×4、`unit/login/loginDiagnosticReport.test.ts`×3、`unit/spotify/spotifySetup.test.ts`×3、`unit/onlineMusic/qqSessionRefresh.test.ts`×2、`unit/qishui/adapter.test.ts`×2、`unit/qishui/explore.test.ts`×2、`unit/ytm/ytmOmni.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/authMembers.test.ts`×1、`unit/onlineMusic/loginFailurePlatforms.test.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1
- `library`（12 個檔案 89 處）：`unit/onlineMusic/qqProvider.test.ts`×25、`unit/onlineMusic/kugouProvider.test.ts`×21、`unit/spotify/spotifyProvider.test.ts`×14、`unit/onlineMusic/neteaseProvider.test.ts`×10、`unit/ytm/ytmProvider.test.ts`×7、`unit/onlineMusic/omni.test.ts`×5、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1
- `catalog`（13 個檔案 151 處）：`unit/onlineMusic/qqProvider.test.ts`×56、`unit/ytm/ytmProvider.test.ts`×30、`unit/onlineMusic/kugouProvider.test.ts`×17、`unit/onlineMusic/neteaseProvider.test.ts`×15、`unit/onlineMusic/omni.test.ts`×9、`unit/spotify/spotifyProvider.test.ts`×8、`unit/onlineMusic/bodianProvider.test.ts`×4、`dev/probes/libraryBehavior/fakeProviders.ts`×3、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×3、`unit/appleMusic/appleMusicCatalog.test.ts`×2、`unit/onlineMusic/qqLists.test.ts`×2、`dev/probes/collectionGrid.probe.tsx`×1、`unit/ytm/ytmOmni.test.ts`×1
- `recommendations`（16 個檔案 39 處）：`unit/onlineMusic/kugouProvider.test.ts`×10、`unit/spotify/spotifyRecommendations.test.ts`×5、`unit/onlineMusic/bodianProvider.test.ts`×4、`dev/probes/libraryBehavior/fakeProviders.ts`×3、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/onlineMusic/omni.test.ts`×2、`unit/onlineMusic/qqProvider.test.ts`×2、`unit/ytm/ytmProvider.test.ts`×2、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/onlineMusic/bodianReview.test.ts`×1、`unit/onlineMusic/qqOmniGates.test.ts`×1、`unit/onlineMusic/recommendationPreferences.test.ts`×1、`unit/qishui/explore.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×1
- `explore`（6 個檔案 57 處）：`unit/ytm/ytmProvider.test.ts`×36、`unit/spotify/spotifyProvider.test.ts`×16、`unit/ytm/ytmOmni.test.ts`×2、`dev/probes/exploreSurface.probe.tsx`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/spotify/spotifyRecommendations.test.ts`×1
- `mutations`（13 個檔案 75 處）：`unit/onlineMusic/kugouProvider.test.ts`×22、`unit/ytm/ytmProvider.test.ts`×20、`unit/onlineMusic/omni.test.ts`×16、`unit/spotify/spotifyProvider.test.ts`×5、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/ytm/ytmOmni.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×1、`unit/appleMusic/appleMusicPlaylistMutation.test.ts`×1、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/bodianReview.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1
- `search.searchSongs`（12 個檔案 87 處）：`unit/onlineMusic/omni.test.ts`×48、`unit/onlineMusic/kugouProvider.test.ts`×11、`unit/spotify/spotifyProvider.test.ts`×7、`unit/onlineMusic/omniSearchCollections.test.ts`×6、`unit/ytm/ytmProvider.test.ts`×4、`unit/mod-system/foliumExperimental.test.ts`×3、`unit/onlineMusic/bodianProvider.test.ts`×2、`unit/onlineMusic/neteaseProvider.test.ts`×2、`unit/mod-system/foliumFaultNotice.test.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/qishui/capabilities.test.ts`×1
- `playback.getSongDetail`（7 個檔案 29 處）：`unit/onlineMusic/omni.test.ts`×12、`unit/onlineMusic/qqProvider.test.ts`×12、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `playback.getAudioSource`（13 個檔案 78 處）：`unit/onlineMusic/qqProvider.test.ts`×24、`unit/onlineMusic/kugouProvider.test.ts`×20、`unit/onlineMusic/omni.test.ts`×12、`unit/onlineMusic/neteaseProvider.test.ts`×6、`unit/ytm/ytmProvider.test.ts`×6、`unit/onlineMusic/bodianProvider.test.ts`×3、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/fnmusic/fnmusicProvider.test.ts`×1、`unit/mod-system/foliumExperimental.test.ts`×1、`unit/onlineMusic/omniAudioFailure.test.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `playback.audioQualityLevels`（5 個檔案 8 處）：`unit/ytm/ytmUltra.test.ts`×4、`unit/fnmusic/fnmusicProvider.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/services/onlineAudioLevelCache.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1
- `playback.getAvailability`（8 個檔案 18 處）：`unit/onlineMusic/neteaseProvider.test.ts`×6、`unit/qishui/capabilities.test.ts`×4、`unit/onlineMusic/bodianProvider.test.ts`×2、`unit/qishui/explore.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/providerRegistry.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/qishui/adapter.test.ts`×1
- `lyrics.getLyrics`（10 個檔案 23 處）：`unit/ytm/ytmProvider.test.ts`×6、`unit/appleMusic/appleMusicProvider.test.ts`×3、`unit/mod-system/foliumExperimental.test.ts`×3、`unit/spotify/spotifyProvider.test.ts`×3、`unit/onlineMusic/kugouProvider.test.ts`×2、`unit/onlineMusic/omni.test.ts`×2、`unit/appleMusic/appleMusicRadio.test.ts`×1、`unit/onlineMusic/bodianProvider.test.ts`×1、`unit/onlineMusic/neteaseProvider.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1
- `auth.getLoginStatus`（12 個檔案 79 處）：`unit/onlineMusic/accountRead.test.ts`×35、`unit/onlineMusic/qqProvider.test.ts`×14、`unit/onlineMusic/neteaseProvider.test.ts`×9、`unit/ytm/ytmUltra.test.ts`×5、`unit/fnmusic/fnmusicProvider.test.ts`×4、`unit/onlineMusic/kugouProvider.test.ts`×4、`unit/onlineMusic/neteaseAccountKept.test.ts`×2、`unit/ytm/ytmProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1、`unit/onlineMusic/qqSessionRefresh.test.ts`×1
- `auth.logout`（10 個檔案 24 處）：`unit/onlineMusic/accountRead.test.ts`×6、`unit/onlineMusic/kugouQqSignOut.test.ts`×5、`unit/onlineMusic/qqProvider.test.ts`×3、`unit/onlineMusic/kugouProvider.test.ts`×2、`unit/ytm/ytmProvider.test.ts`×2、`unit/ytm/ytmUltra.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/neteaseAccountKept.test.ts`×1、`unit/onlineMusic/qqSessionRefresh.test.ts`×1
- `auth.startLogin`（9 個檔案 23 處）：`unit/ytm/ytmProvider.test.ts`×8、`unit/onlineMusic/qqProvider.test.ts`×4、`unit/appleMusic/appleMusicProvider.test.ts`×3、`unit/onlineMusic/neteaseProvider.test.ts`×2、`unit/qishui/failure.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1、`unit/spotify/spotifySetup.test.ts`×1、`unit/ytm/ytmUltra.test.ts`×1
- `auth.createQr`（6 個檔案 7 處）：`unit/onlineMusic/neteaseProvider.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1
- `auth.checkLogin`（8 個檔案 33 處）：`unit/onlineMusic/qqProvider.test.ts`×13、`unit/ytm/ytmProvider.test.ts`×7、`unit/appleMusic/appleMusicProvider.test.ts`×4、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/onlineMusic/kugouProvider.test.ts`×2、`unit/ytm/ytmUltra.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1
- `auth.cancelLogin`（5 個檔案 11 處）：`unit/ytm/ytmProvider.test.ts`×6、`unit/onlineMusic/qqProvider.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/appleMusic/appleMusicProvider.test.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1
- `auth.getLoginDiagnostics`（6 個檔案 8 處）：`unit/onlineMusic/qqProvider.test.ts`×2、`unit/qishui/failure.test.ts`×2、`dev/probes/accountBehavior/fakeAuthProviders.ts`×1、`unit/login/loginDiagnosticReport.test.ts`×1、`unit/onlineMusic/qqQrDiagnostics.integration.test.ts`×1、`unit/qishui/adapter.test.ts`×1
- `library.getUserPlaylists`（13 個檔案 64 處）：`unit/onlineMusic/accountRead.test.ts`×24、`unit/onlineMusic/qqProvider.test.ts`×8、`unit/onlineMusic/bodianLibrary.test.ts`×6、`unit/onlineMusic/omni.test.ts`×5、`unit/onlineMusic/kugouProvider.test.ts`×4、`unit/qishui/capabilities.test.ts`×4、`unit/ytm/ytmProvider.test.ts`×4、`unit/spotify/spotifyProvider.test.ts`×3、`unit/onlineMusic/omniLikedChecks.test.ts`×2、`unit/onlineMusic/bodianAlbumPaging.test.ts`×1、`unit/onlineMusic/neteaseProvider.test.ts`×1、`unit/onlineMusic/omniAccountMoments.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1
- `library.getLikedSongIds`（13 個檔案 66 處）：`unit/onlineMusic/accountRead.test.ts`×21、`unit/onlineMusic/kugouProvider.test.ts`×11、`unit/onlineMusic/qqProvider.test.ts`×6、`unit/onlineMusic/omniAccountMoments.test.ts`×5、`unit/spotify/spotifyProvider.test.ts`×5、`unit/ytm/ytmProvider.test.ts`×5、`unit/onlineMusic/bodianLibrary.test.ts`×3、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/qishui/capabilities.test.ts`×3、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1、`unit/qishui/packagePaging.test.ts`×1
- `library.getLikedSongCount`（8 個檔案 19 處）：`unit/onlineMusic/omniAccountMoments.test.ts`×4、`unit/spotify/spotifyProvider.test.ts`×4、`unit/onlineMusic/kugouProvider.test.ts`×3、`unit/onlineMusic/bodianLibrary.test.ts`×2、`unit/onlineMusic/neteaseProvider.test.ts`×2、`unit/onlineMusic/qqProvider.test.ts`×2、`unit/onlineMusic/accountRead.test.ts`×1、`unit/onlineMusic/omniLikedChecks.test.ts`×1
- `library.getUserAlbums`（5 個檔案 12 處）：`unit/onlineMusic/qqProvider.test.ts`×6、`unit/onlineMusic/bodianAlbumPaging.test.ts`×2、`unit/onlineMusic/bodianLibrary.test.ts`×2、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1
- `catalog.getPlaylistTracks`（12 個檔案 51 處）：`unit/onlineMusic/qqProvider.test.ts`×14、`unit/ytm/ytmProvider.test.ts`×11、`unit/spotify/spotifyProvider.test.ts`×5、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×3、`unit/gridView/bodianCollectionPaging.test.ts`×3、`unit/onlineMusic/bodianProvider.test.ts`×3、`unit/onlineMusic/kugouProvider.test.ts`×3、`unit/onlineMusic/omni.test.ts`×3、`unit/qishui/packagePaging.test.ts`×3、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`dev/probes/collectionGrid.probe.tsx`×1、`unit/onlineMusic/qqLists.test.ts`×1
- `catalog.getPlaylistDetail`（7 個檔案 17 處）：`unit/onlineMusic/qqProvider.test.ts`×8、`unit/qishui/capabilities.test.ts`×3、`unit/ytm/ytmProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/bodianProvider.test.ts`×1、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/onlineMusic/qqLists.test.ts`×1
- `catalog.getAlbumTracks`（5 個檔案 12 處）：`unit/onlineMusic/qqProvider.test.ts`×5、`unit/onlineMusic/kugouProvider.test.ts`×3、`unit/ytm/ytmProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1
- `catalog.getAlbumDetail`（7 個檔案 23 處）：`unit/ytm/ytmProvider.test.ts`×9、`unit/onlineMusic/qqProvider.test.ts`×5、`unit/onlineMusic/neteaseProvider.test.ts`×4、`unit/onlineMusic/kugouProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/appleMusic/appleMusicCatalog.test.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1
- `catalog.getSubscriptionStatus`（6 個檔案 14 處）：`unit/ytm/ytmProvider.test.ts`×8、`unit/onlineMusic/kugouProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1
- `recommendations.getDailySongs`（5 個檔案 10 處）：`unit/onlineMusic/qqRecommendations.test.ts`×5、`unit/spotify/spotifyRecommendations.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1
- `recommendations.getPersonalFm`（11 個檔案 26 處）：`unit/onlineMusic/qqGuessYouLike.test.ts`×10、`unit/onlineMusic/qqRecommendations.test.ts`×6、`unit/onlineMusic/kugouProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/bodianProvider.test.ts`×1、`unit/onlineMusic/omni.test.ts`×1、`unit/onlineMusic/qqTransport.test.ts`×1、`unit/qishui/fm.test.ts`×1、`unit/spotify/spotifyRecommendations.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1、`unit/ytm/ytmRecommendations.test.ts`×1
- `recommendations.getRecommendedCollections`（12 個檔案 26 處）：`unit/onlineMusic/qqGuessYouLike.test.ts`×6、`unit/onlineMusic/qqRecommendations.test.ts`×5、`unit/onlineMusic/bodianProvider.test.ts`×3、`unit/onlineMusic/kugouProvider.test.ts`×3、`unit/ytm/ytmRecommendations.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/neteaseProvider.test.ts`×1、`unit/qishui/explore.test.ts`×1、`unit/qishui/fm.test.ts`×1、`unit/spotify/spotifyRecommendations.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1、`unit/ytm/ytmWebExplore.test.ts`×1
- `recommendations.dislikeSong`（6 個檔案 13 處）：`unit/onlineMusic/qqRecommendations.test.ts`×8、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/qishui/packagePaging.test.ts`×1、`unit/spotify/spotifyRecommendations.test.ts`×1、`unit/ytm/ytmRecommendations.test.ts`×1
- `recommendations.getRecommendationPreferences`（5 個檔案 40 處）：`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×14、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×13、`unit/onlineMusic/recommendationPreferences.test.ts`×11、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1
- `recommendations.saveRecommendationPreferences`（5 個檔案 40 處）：`unit/recommendationPreferences/recommendationPreferencesPanel.test.ts`×14、`unit/recommendationPreferences/recommendationPreferencesStore.test.ts`×13、`unit/onlineMusic/recommendationPreferences.test.ts`×11、`unit/hooks/useCommandPaletteContext.test.ts`×1、`unit/recommendationPreferences/recommendationPreferencesEntries.test.ts`×1
- `explore.getFeed`（11 個檔案 112 處）：`unit/onlineMusic/neteaseExplore.test.ts`×39、`unit/ytm/ytmProvider.test.ts`×33、`unit/onlineMusic/qqExplore.test.ts`×11、`unit/spotify/spotifyProvider.test.ts`×11、`unit/ytm/ytmWebExplore.test.ts`×8、`unit/qishui/explore.test.ts`×5、`dev/probes/exploreSurface.probe.tsx`×1、`unit/onlineMusic/neteaseExploreRefresh.test.ts`×1、`unit/onlineMusic/qqProvider.test.ts`×1、`unit/spotify/spotifyRecommendations.test.ts`×1、`unit/ytm/ytmRecommendations.test.ts`×1
- `explore.getSectionItems`（7 個檔案 28 處）：`unit/onlineMusic/neteaseExplore.test.ts`×8、`unit/qishui/explore.test.ts`×6、`unit/spotify/spotifyProvider.test.ts`×5、`unit/onlineMusic/qqExplore.test.ts`×4、`unit/ytm/ytmProvider.test.ts`×3、`dev/probes/exploreSurface.probe.tsx`×1、`unit/onlineMusic/neteaseExploreRefresh.test.ts`×1
- `mutations.canAddToPlaylist`（5 個檔案 6 處）：`unit/onlineMusic/omni.test.ts`×2、`unit/onlineMusic/kugouProvider.test.ts`×1、`unit/qishui/capabilities.test.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1、`unit/ytm/ytmProvider.test.ts`×1
- `mutations.likeSong`（11 個檔案 48 處）：`unit/onlineMusic/kugouProvider.test.ts`×19、`unit/onlineMusic/qqMutations.test.ts`×8、`unit/onlineMusic/omni.test.ts`×4、`unit/ytm/ytmProvider.test.ts`×4、`unit/onlineMusic/accountRead.test.ts`×3、`unit/qishui/capabilities.test.ts`×3、`unit/qishui/packagePaging.test.ts`×2、`unit/spotify/spotifyProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/onlineMusic/bodianMutations.test.ts`×1、`unit/onlineMusic/omniLikePresses.test.ts`×1
- `mutations.updatePlaylistTracks`（10 個檔案 38 處）：`unit/onlineMusic/qqMutations.test.ts`×9、`unit/onlineMusic/omni.test.ts`×8、`unit/onlineMusic/bodianMutations.test.ts`×5、`unit/ytm/ytmProvider.test.ts`×5、`unit/onlineMusic/neteaseProvider.test.ts`×3、`unit/qishui/capabilities.test.ts`×3、`unit/qishui/packagePaging.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/appleMusic/appleMusicLibrarySongs.test.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1
- `mutations.subscribeAlbum`（5 個檔案 14 處）：`unit/ytm/ytmProvider.test.ts`×6、`unit/onlineMusic/qqMutations.test.ts`×4、`unit/onlineMusic/kugouProvider.test.ts`×2、`dev/probes/libraryBehavior/fakeProviders.ts`×1、`unit/spotify/spotifyProvider.test.ts`×1

## 9. 遷移之後（2026-11-20）

這份表是 S0 時對著遷移前的程式碼做的，行號和路徑（`src/services/onlineMusic/<id>/`、`electron/<id>/`、`main.cjs` 與 `preload.cjs` 的平臺塊）指的都是那時的位置。九家現在都在 `sources/<id>/` 下，宿主裡那些塊已經刪掉；表裡的歸類仍然有效，路徑不再逐行改。遷移中和這份表對不上的：

- **成員數**：`foliumSourceMembers.test.ts` 釘的是 165 + 3。多的三個是 S6 加的 `OnlineMusicProvider.routeOf?`、`itemKinds?` 和 `OnlineExternalPlaybackProvider.mount?`（`playback.surface@1`）。
- **歌曲 DTO**：`FoliumSourceSong` 多了可選的 `publicId`（QQ 的數字 songid，別的模組經 `folium.omni` 看到的 id）。
- **第 6 節的設施**：遷移時補進 main 入口 `api` 的成員列在方案 §5.5 的第二張表裡（分割槽的本地應答與拒絕許可權、隱藏視窗不節流、`_media` 的一次性 key、`api.cache.legacyDir`、`api.diagnostics.snapshot` / `selfCheck`）。
- **第 7 節第 1 條**（沒被接手的外部播放不會自動重新播放）：S6 給 `surface` 路線加了按交接位置重新播放的一支；`external` 路線保持暫停。視窗交接現在先等交來那首歌自己的平臺註冊好（最多 10 秒）。
- **第 7 節第 8 條**（網易雲在系統臨時目錄的兩個檔案）與第 8 項設施（啟用確認裡的自簽證書）：都還沒做，見方案 §14：網易雲那兩個檔案仍由上游寫在系統臨時目錄、「清除資料」不刪它們；飛牛的自簽證書沒進清單。
