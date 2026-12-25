# 外部網頁音源模組（網頁版、Docker）

**繁體中文** · [English](web-sources.en.md) · [日本語](web-sources.ja.md) · [한국어](web-sources.ko.md)

網頁版不會執行桌面模組。網站維護者可在建置或部署時新增支援 V1 契約的 ES 模組。桌面整合請參閱音源模組指南。

[Folium sources](sources.md) · [Cloudflare](../../deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](../../deploy/docker/README.md)

## 部署設定

靜態站點與 Cloudflare 使用建置時的 JSON 陣列。修改設定後須重新建置。以下為示意位址，不是可用供應商。

```env
VITE_FOLIA_WEB_SOURCES=[{"module":"https://source.example/_folia/web.mjs","apiBase":"https://source.example"}]
```

Docker 的 `FOLIA_EXTRA_SOURCES=<id>=<上游>` 會在 `/runtime-config.js` 提供 `webSources`，並將 `/<id>/` 轉送至該服務；服務須在 `/_folia/web.mjs` 提供模組。Docker 設定在建置設定之前，同一模組網址只採用第一筆。`module` 可用網頁相對路徑或 HTTP(S) 網址；`apiBase` 必須是同來源絕對路徑或 HTTP(S) 絕對網址，不使用 `//host`，末尾斜線會移除。

## 模組契約 V1

| 成员 | 说明 |
| --- | --- |
| `modId` | `manifest.id` |
| `call(name, …args)` | 网页没有 main 入口：总是失败 |
| `text(key, params?)` | 模组语言表里的一条文字，交回 [`FoliumText`](api.md#foliumtext) |
| `translate(key, params?)` | 同一条文字按当前界面语言写出来 |
| `error(code, message, details?)` | 宿主读得懂的错，[`FoliumSourceError`](api.md#foliumsourceerror) |
| `isPureMusicText(text)` | 一段歌词是不是“纯音乐”提示，按宿主的规则 |
| `pageStore(sourceId)` | 页面内的同步存储，[`FoliumSourcePageStore`](api.md#foliumsourcepagestore) |
| `folium` | 宿主的 Folium 版本 `{ major, minor }`，同桌面版的 `folium.host.folium`。Folium 2.3 起才给：没有它的是更早的网页版 |
| `web.apiBase` | 部署者配置的后端地址，不带结尾斜杠；可能是同源路径（`/demo`）或绝对地址 |

`manifest` 與桌面 `mod.json` 相容；需含 `id`、`name`、`version` 以及至少一項 `sources`。模組 ID 格式為 `[a-z0-9][a-z0-9-]*`；音源 ID 格式為 `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`，使用它本身，不加模組前綴。音源名稱可用字串或語言對照表，可選 `requires`、`keepForMatching`。請分別提供各語言的資源檔。

`createSource(env)` 可回傳一個定義或一組定義，每個 ID 都須在清單內。一個定義不合格時，同一模組的音源都不登錄。`env` 提供 `modId`、`text`、`translate`、`error`、`isPureMusicText`、`pageStore`、`folium` 及 `web.apiBase`；網頁沒有桌面主程序，`env.call` 不可用。

[Types](api.md#foliumsourcedef) · [Loader](../../src/services/onlineMusic/web/externalWebSources.ts) · [Configuration parser](../../src/services/onlineMusic/web/externalWebSourceConfig.ts)

## 載入、排錯與存取限制

瀏覽器平行匯入模組，每個最多等 15 秒；依設定順序登錄，啟動與會話恢復最多先等 3 秒。失敗的項目不影響其餘項目；看主控台的 `[ExternalWebSources]`。模組、音源 ID 不可重複，也不可覆蓋目前建置已內建的音源。

模組應自帶依賴。HTTPS 網站請使用 HTTPS 模組；跨來源時，模組與後端都須允許網站來源，模組也須回傳 JavaScript MIME 類型。若站點設有 CSP，僅在 `script-src` 與 `connect-src` 加入實際需要的來源。不要把 ZIP 或強制下載附件當成 ES 模組網址。

外部 ES 模組在網頁自身的執行環境中運作，能存取該網頁可讀的本機儲存資料；並非桌面沙盒。只載入您已審查、信任的模組，且不要把任何金鑰放到前端建置變數。

## 匿名歌詞備援

網頁使用同網域的 `/api/lyric-proxy` 提供匿名歌詞備援。Cloudflare Pages 將請求交給已綁定的 Folia Worker；純靜態託管不會部署這個端點。網頁端預設 QQ 音樂與酷狗，桌面及 Docker 預設另含網易雲。若設定 `FOLIA_LYRIC_FALLBACK_PLATFORMS`，須讓建置與後端的值相同（逗號分隔；空值停用）。整合同名音源時，請維持曲目 ID 與宿主規格一致。

## 桌面擴充與網頁的相容性

`env.folium` 自 Folium 2.3 起提供 `{ major, minor }`。如需使用新版介面，請先確認宿主能力；例如，只有支援 `submitLoginMethodForm` 的音源才會顯示個別登入方式的自訂表單。不要以應用程式發行版本取代 API 能力檢查。

- **可共用**：像 QQ 音樂與酷狗，兩端可共用搜尋、資料轉換與音源定義；網頁使用 HTTP 後端，桌面使用 Folium 主程序。共用邏輯不代表登入或完整播放已驗收。
- **需要改寫接合層**：純 CSS 或 Canvas 視覺效果、控制面板可保留畫面和演算法，但桌面模組的註冊、播放控制與儲存 API 不是網頁音源模組的契約。需透過各自的受限介面整合。
- **不能原封不動移植**：依賴 Electron 主程序、系統媒體工作階段、原生程序、本機檔案權限或特定登入工作階段的功能，不能直接在瀏覽器執行。替代方案需獨立驗證，不能把桌面主程序或任意擴充腳本放上公開後端。
