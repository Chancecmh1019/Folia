# sources/

Folia 的內建音源模組（Folium 2.0，方案 `dev/folium/folium-2-plan.md` §6）。每個子目錄是一家平臺，目錄名就是它的短音源 id
（如 `bodian`、`appleMusic`，也是受信表 `electron/modSystem/builtinSources.cjs` 裡那一行認領的 id）。宿主不靜態註冊任何一家；
`src/services/onlineMusic/<id>/` 和 `electron/<id>/` 是作廢的舊路徑。有哪幾家看這個目錄和受信表。

- 音源模組怎麼寫（清單 `sources[]`、能力、`playback.surface`、main 入口的 `api`）：[`docs/folium/sources.md`](../docs/folium/sources.md)；
  簽名以生成的 [`docs/folium/api.md`](../docs/folium/api.md) 為準。往儲存庫里加一家的步驟：`src/services/onlineMusic/README.md` 的「接入一個新平臺」。
- 佈局、建置、依賴的宣告與做法、安裝包帶哪幾家：`dev/sources/README.md`（`npm run sources:build` 建置到 `dist-mods/`）。
- 每家的 `README.md` 寫它靠哪個上游、版本釘在哪、我們改了什麼、上游變了怎麼跟。
- 只用公開介面：不 import `src/`、`electron/`（Dedicatus D130），只對著 `mods/folium.d.ts`（`@folia/folium`）和
  `packages/folium-source-kit`（`@folia/folium-source-kit`）編譯（這裡的 `tsconfig.json`，`npm run typecheck` 跑它）。
  宿主只有 `src/services/onlineMusic/web/*` 可以 import `sources/*/core`（D131）。
- 清單要過內建清單校驗（`dev/sources/manifestCheck.mjs`，`test/unit/sources/builtinManifests.test.ts`）：模組 id 在受信表里，
  目錄名是那一行的短 id，校驗要求的每種語言的名字齊全，`zh-TW.json` 不手寫，不帶簽名檔案。內建副本不簽名，改了不用重籤。
- 單測裡由 `test/unit/helpers/builtinSources.ts`（vitest 的 setupFiles）給第一行寫了 `// @builtin-sources` 的測試檔案註冊：
  有 `core/index.ts` 的 `createSource` 就用測試 env 調它，否則調 `client/index.ts` 的 `activate`；到 main 入口的呼叫由測試用
  `setBuiltinSourceRpc` 接住。測試仍放 `test/unit/`。
- 安裝包可以不帶某幾家（`FOLIA_BUNDLED_SOURCES`）；不帶的那家用 `npm run sources:pack -- <id>` 打成 zip，經「從 zip 安裝」接管它的
  短 id 和舊資料（`claims`）。聲明瞭原生件的（spotify 的 librespot、appleMusic 的 Windows 伴侶程式）按系統把那一份帶進包裡的
  `native/<名字>/<系統>/`，接管副本經 `api.native` 用它；macOS 的伴侶程式不帶。見 `dev/sources/README.md` 的「打成 zip」。
- 一個音源能只憑 id 說出別家的歌在自己這邊是哪一首的，在 `songs@1` 裡寫 `counterpartSources` 和 `getCounterparts`
  （「對應歌曲」，`docs/folium/sources.md` 第 3 節）：只做精確對應、只讀、不聯網，拿到的只有那首歌公開的 id 和後設資料。
  例子是 `lxmusic`。別家要被問到，靠的是歌的 `id` / `publicId` 是平臺公開的穩定標識：
  改這兩個欄位的含義前先看誰在按它換算（`sources/lxmusic/client/lxCounterparts.ts`）。
- 一個音源的歌手名和本地檔案、別家寫法不同（另一種文字）時，可以在 `lyrics@1` 裡寫 `getArtistAliases`（「歌手別名」，
  `docs/folium/sources.md` 第 3 節），給跨源配歌詞、配資訊用。別名只讀平臺給這位歌手登記的資料（原文名、外文名），
  不讀歌的簡介、備註、歌詞、專輯名這類自由文字：那裡寫的常是別的歌手（翻唱的「原唱」）。
- 桌面上拿不到真帳號時，`test/manual/fakeSourceNetwork/` 給一家寫張路由表就能把它的網路換成假應答（驗證管道，不驗證真實介面）。
