# 各平臺依賴的上游

每個線上平臺靠什麼拿到資料和音訊、版本釘在哪裡、我們在上面包了或改了什麼、上游變了怎麼跟。平臺清單以 `sources/` 下的目錄為準（每個目錄是一個音源模組，目錄名就是短音源 id）；接入一個新平臺見同目錄 `README.md` 的“接入一個新平臺”。

Folium 2.0 起每個平臺是儲存庫內的一個音源模組（`sources/<id>/`），原來這裡的各家一節都搬進了它自己的 `sources/<id>/README.md`：

| 平台 | 去哪里看 |
| --- | --- |
| 酷狗音樂 | [`sources/kugou/README.md`](../../../sources/kugou/README.md) |
| QQ 音樂 | [`sources/qq/README.md`](../../../sources/qq/README.md) |
| 波點 | [`sources/bodian/README.md`](../../../sources/bodian/README.md) |
| YouTube Music | [`sources/ytm/README.md`](../../../sources/ytm/README.md) |
| Spotify | [`sources/spotify/README.md`](../../../sources/spotify/README.md) |
| Apple Music | [`sources/appleMusic/README.md`](../../../sources/appleMusic/README.md) |
| 飛牛音樂 | [`sources/fnmusic/README.md`](../../../sources/fnmusic/README.md) |
| 洛雪音源（使用者匯入的自定義源指令碼） | [`sources/lxmusic/README.md`](../../../sources/lxmusic/README.md) |

網易雲音樂不隨包（受信表 `electron/modSystem/builtinSources.cjs` 里是 `external` 行），由外部音源模組接管，它的上游不在這裡跟。

新平臺的那一節也寫在它自己的 `sources/<id>/README.md` 裡，不加到這裡。這裡只剩各平臺通用的事實和不是 Omni provider 的 Navidrome。

幾條各平臺通用的事實：

- 上游庫的版本釘在這一家的 `sources/<id>/package.json`（建置核對裝著的版本，不一致就報錯），依賴怎麼打進模組見 `dev/sources/README.md`。版本以 `package-lock.json` 為準。`npm ci` 按鎖檔案裝，`package.json` 裡寫的範圍只在改依賴時起作用。
- 網頁版內建的兩個平臺（酷狗、QQ）要一個部署好的服務，地址寫在環境變數裡（`.env.example` 的 `VITE_KUGOU_API_BASE`、`VITE_QQ_API_BASE`）；別的平臺經外部網頁音源模組接入，見 [`docs/folium/web-sources.md`](../../../docs/folium/web-sources.md)。Docker 部署的那份在 `deploy/docker/<平台>-api/package.json`，版本和根目錄的分開釘，升級時兩處都要改。
- `deploy/docker/**` 有改動時，CI 的 `docker-stack-check` 會建置映象，並用 `deploy/docker/scripts/smoke-test.sh` 請求一次 `/kugou/`、`/qq/login/status`。
- 下面“哪些測試能抓到”只算單元測試。大多數測試用替身代替上游的包，上游換了答覆的樣子它們照樣通過；這種情況寫明“抓不到”，升級後要在應用裡用真帳號試。

## Navidrome（不是 Omni 的 provider）

- **上游**：使用者自己的 Navidrome 服務，走 Subsonic API（`/rest/<接口>`），入口是 `src/services/navidromeService.ts`。歌詞等擴充套件先問 `getOpenSubsonicExtensions` 再決定用不用。
- **版本**：請求裡寫 `v=1.16.1`（Subsonic API 版本）、`c=Folia`；鑑權用 `md5(密碼 + salt)` 的 token。沒有要裝的包。
- **上游變了怎麼跟**：Subsonic 是公開的協議，服務端版本由使用者自己定。`test/unit/navidrome/navidromeService.test.ts` 用替身代替服務端，管的是我們拼請求和讀答覆的寫法。
