# 契約測試音源（sample-source-full）

Folium 2.0 的示範模組和契約測試：一個音源類模組（`mod.json` 裡聲明瞭 `sources`），在 client 入口里用
`folium.sources.register` 註冊兩個音源：

- `fixture`：實現了每個標準能力族，`search@1`、`songs@1`、`playback.audio@1`、`reports@1`、`lyrics@1`
  （帶 `crossSource`，能給別的歌配歌詞）、`auth@1`（假的掃碼登入：再檢查兩次就算登入成功）、`library@1`、
  `catalog@1`、`recommendations@1`、`explore@1`、`mutations@1`、`covers@1`（圖床 `covers.sample-source.invalid`
  的尺寸規則）、`raw@1`，外加一個自定義能力 `x.sample-source-full.stats@1`。
- `fixture-external`：歌在它自己的“外部播放器”里放（`playback.external@1`，一個時鐘），聲音不進宿主。

資料都是寫在 `client.mjs` 裡的假資料，歌曲的聲音是模組自己生成的 6 秒音調（8 位 WAV，`data:` 地址），
不連任何真實平臺。名字和說明一部分來自模組自己的語言表（`locales/`，經 `folium.i18n.key`），一部分是按語言寫的
標籤。main 入口 `index.cjs` 只演示 `folium.rpc` 和音源類模組的 `api.seal`、`api.onBeforeUnload`。

它不宣告 `net.fetch`、`filesystem.data`：音源類模組不需要（方案 §5.2）。

檢查：

```bash
npm run folium:check dev/folium/sample-source-full
```

單測 `test/unit/mod-system/foliumSampleSourceFull.test.ts` 經 omni 逐個能力族走一遍。桌面上試：把這個資料夾拷進
隔離 profile 的 `userData/mods/`，在設定的模組面板裡啟用（第三方音源類模組要確認一次）。
