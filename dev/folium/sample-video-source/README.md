# 示範影片源（sample-video-source）

Folium 2.0 `playback.surface@1` 的示範模組（方案 §4.2、§4.4）。音源類模組（`mod.json` 裡聲明瞭 `sources`），在 client
入口裡註冊一個音源 `clips`：

- 三段測試影片（`kind: 'video'`）在模組自己的 `<video>` 裡放。宿主在播放頁下面給一塊容器，`mount` 把這個 `<video>`
  掛進去；播放、暫停、跳轉、音量、單曲迴圈、切歌、結束都經 `playback.surface@1` 的成員走，宿主每半秒問一次
  `getStatus` 跟它的時鐘。聲音不進宿主的音訊圖：均衡器、頻譜、automix、音訊快取、影片匯出都不作用於它。
- 一首歌（`間奏（音訊）`）走宿主自己的音訊（`playback.audio@1`，模組生成的 WAV 音調）。`routeOf` 按條目選：
  影片走 `surface`，歌走 `audio`。
- `itemKinds.video` 寫明影片沒有歌詞、不能喜歡、不上報聽歌（宿主的 `itemTraits`）。

影片是 `media/` 里的三段 12 秒、320×180 的測試片段（ffmpeg 的 `testsrc2`、`smptebars`、`testsrc` 加正弦音），由
main 入口 `index.cjs` 經 `api.media.serve('clips', …)` 放在 `folia-mod://sample-video-source/_media/clips/<文件>`，
帶 Range，`<video>` 才能跳轉。它不宣告 `net.fetch`、`filesystem.data`：音源類模組不需要（方案 §5.2）。不帶簽名：
第三方音源類模組不要求籤名，`dev/folium/` 下的示范不在 `sampleMods.test.ts` 的簽名檢查範圍裡。

視窗重建（比如切換透明模式）時，`<video>` 在舊視窗的頁面裡，隨視窗一起沒了：宿主交接時先把它暫停，新視窗按交接時的
位置再調一次 `play(song, startSec)`（交接前是暫停的就停在原位，等您按播放）。

檢查：

```bash
npm run folium:check dev/folium/sample-video-source
```

單測 `test/unit/mod-system/foliumSampleVideoSource.test.ts` 經 omni 和宿主的外部播放路線走一遍。桌面上試：把這個
資料夾拷進隔離 profile 的 `userData/mods/`，在設定的模組面板裡啟用（第三方音源類模組要確認一次），搜「測試」或
「間奏」，點一段影片，開啟播放頁。
