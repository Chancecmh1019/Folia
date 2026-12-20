# folium-source-kit

Folium 2.0 音源模組共用的純 TypeScript 函式（方案 `dev/folium/folium-2-plan.md` §6.1）。儲存庫裡的音源模組
（`sources/<id>/`）不能 import `src/`、`electron/`，它們和宿主都要用的東西放在這裡。宿主的匿名歌詞保底包
（`packages/lyric-fallback`）也從這裡取，是唯一可以 import 它的包（D308 的例外，見那個包的 README）。

```ts
import { createHandedOut, errorFields, krcDecrypt, personalFmModes, qrcDecrypt, withLoginRequestLimit } from '@folia/folium-source-kit';
```

別名 `@folia/folium-source-kit` 指向 `src/index.ts`，在這幾處各配一處：根 `tsconfig.json` 與 `sources/tsconfig.json` 的
`paths`、`vite.config.ts` 與 `vitest.config.ts` 的 `resolve.alias`、`dev/sources/build.mjs`、模組圖
（`dev/mcp/ts-code-map/graph/modules.mjs` 的 `ALIAS`）。只從包的入口取，不深入子路徑。

## 規矩

- 只放純函式：不 import 包外的任何東西（D308，`test/unit/dedicatus/contracts/packageIndependence.test.ts`），
  執行時零依賴；不認識任何平臺。
- 型別只用 ES2022 和 DOM（`tsconfig.json` 沒有 Node 的型別）：渲染程序和主程序都能跑。
- 每個音源模組把用到的部分打進自己的 bundle，**各有一份**。所以有模組級狀態或者靠 `instanceof` 認的東西，
  跨模組就不是同一份了，見下面的注意。

## 清單

| 模組 | 內容 | 原來在 | 誰在用 |
| --- | --- | --- | --- |
| `errorText.ts` | `errorMessage`、`errorFields`、`codeText`：把丟擲的錯拆成原文的欄位 | `src/utils/errorText.ts`（那裡留著轉出） | 網易雲、酷狗、QQ、YouTube Music、Spotify 與宿主 |
| `exploreReads.ts` | 探索頁反覆從頭讀時的輪換（`createHandedOut`）與游標裡的讀次（`stampCursor`、`cursorWords`） | `src/services/onlineMusic/exploreReads.ts` | 網易雲、QQ、YouTube Music、Spotify 的探索頁（經宿主的那份） |
| `fmModes.ts` | 私人 FM 的標準模式（`PERSONAL_FM_MODE_INFO`：id、順序、英文後備名、拼音關鍵詞）；`personalFmModes(ids, label)` 按標準順序拼出 `getPersonalFmCatalog` 的 `modes`，名字由音源自己的語言表給（`label` 交 `folium.i18n.key(…)`） | `src/services/onlineMusic/fmModes.ts` 的模式表（宿主在它上面加自己的 i18n key；場景表是網易雲的，留在宿主） | 網易雲（遷時）的 FM 模式；宿主的模式選擇器 |
| `krcDecrypt.ts` | KRC 歌詞解密與解壓 | `src/services/onlineMusic/kugou/krcDecrypt.ts` | 酷狗的歌詞、宿主的本地 KRC 文件 |
| `qrcDecrypt.ts` | QRC 歌詞解密與解壓（十六進位制文本或位元組） | `sources/qq/core/qrcDecrypt.ts` | QQ 的歌詞、宿主的匿名歌詞保底（`packages/lyric-fallback`，經 `src/services/lyricFallback/` 打進宿主） |
| `loginRequestLimit.ts` | 登入請求的 20 秒時限（`withLoginRequestLimit`、`LoginRequestTimeout`、`isLoginRequestTimeout`、`dropLoginRequestLimits`） | `src/services/onlineMusic/login/loginRequestLimit.ts` | 網易雲、酷狗、QQ 的登入，宿主的登入失敗歸類與取消登入 |

## 注意

- `loginRequestLimit.ts` 有模組級的計時器表，宿主取消登入時調 `dropLoginRequestLimits()` 清它：九家還在宿主裡時只有一份；
  一家遷成模組以後，它 bundle 裡的那一份宿主夠不著，取消登入要另想辦法（例如經 `auth@1` 告訴音源），遷第一家用到它的平臺
  （酷狗）時處理。超時的歸類已經按名字認（`isLoginRequestTimeout`，宿主的 `loginFailureCase.ts` 用它），不靠 `instanceof`。
- 同樣的道理，以後進 kit 的東西不要靠 `instanceof` 或模組級狀態跨模組共享。
