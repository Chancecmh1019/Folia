# lyric-fallback

宿主的匿名歌詞與後設資料保底：某個平臺的音源模組沒裝、沒就緒、啟動失敗或者被熔斷時，宿主用這個包裡那個平臺的匿名網頁介面
取歌詞、歌曲資訊和副歌時間段，用的是平臺自己的 id（`qq` 等），掛在歌詞來源登記表的保底層上（`src/utils/lyrics/lyricSources.ts`）。
什麼時候問哪一家、請求怎麼發出去都由宿主決定（`src/services/lyricFallback/`），包只管拼請求、讀響應、把結果整理成統一形狀。

```ts
import type { FallbackPlatformFactory } from '@folia/lyric-fallback';
import fallbackPlatforms from 'virtual:folia-lyric-fallback-platforms'; // 只在 src/services/lyricFallback/register.ts

const platforms = fallbackPlatforms.map(({ create }) => create({ request, isPureMusicText })); // 都由宿主注入，包內不髮網路請求、不讀設定
```

入口只匯出型別和 `FallbackError`，不列平臺。哪幾家進包是建置的事：宿主建置的虛擬模組 `virtual:folia-lyric-fallback-platforms`
（`dev/build/lyricFallbackPlatforms.mjs`，vite 與 vitest 各掛一次）按建置引數 `FOLIA_LYRIC_FALLBACK_PLATFORMS`（沒設時按建置的去處取
預設清單）只 import 帶著的那幾家的 `src/<id>/index.ts`，建置沒帶的平臺連同它的目錄都不進包。單測帶全部平臺。

別名 `@folia/lyric-fallback` 指向 `src/index.ts`，在這幾處各配一處：根 `tsconfig.json` 的 `paths`、`vite.config.ts` 與
`vitest.config.ts` 的 `resolve.alias`、模組圖（`dev/mcp/ts-code-map/graph/modules.mjs` 的 `ALIAS`）。只從包的入口取。
音源模組不用它（`sources/tsconfig.json` 和 `dev/sources/build.mjs` 裡沒有這個別名）。

## 規矩

- 只有 `src/services/lyricFallback/` 可以 import 這個包（D133）。
- 包里不 import 包外的東西，只有 kit（`@folia/folium-source-kit`）例外，用它的解密（D308，例外登記在
  `test/unit/dedicatus/contracts/packageIndependence.test.ts`）。型別只用 ES2022 和 DOM（`tsconfig.json`，`npm run typecheck` 編它）。
- 每個平臺一個目錄 `src/<id>/`，目錄名是平臺音源模組的短 id，Dedicatus 的 D123 把它當作那個平臺自己的目錄。平臺的請求、
  響應和 id 寫法只寫在那個目錄裡；它的 `index.ts` 匯出 `createFallback(env): FallbackPlatform`（`FallbackPlatformFactory`），
  建置的平臺清單按這個名字取。
- 請求的拼法是這個包自己的一份，不和音源模組共用：模組會帶登入、換客戶端身份，保底永遠匿名。只有解密（格式本身）從 kit 取。
- 歌曲的 id 寫法必須和那個平臺的音源模組一模一樣（`FallbackSong` 就是音源的歌曲 DTO 的形狀，宿主用同一個轉換），否則存著的
  匹配記錄換一條路就認不出來。每家用契約測試和模組自己的函式對照（`test/unit/lyricFallback/`）。
- 請求只發到中轉放行表（`shared/lyricFallbackHosts.mjs`）裡的地址，按表裡的方法、查詢引數和正文規矩：放行表沒有的請求在中轉被拒。
  查詢引數逐個登記名字和取值範圍（寫法見那個檔案開頭），表只放這個包真發的引數，不放寬：公共部署的中轉不能變成平臺其餘介面的匿名代理。
- 平臺的風控回答拋 `FallbackError`，`kind: 'rate-limited'`，宿主的熔斷據此讓這一家暫停一陣；讀不懂的回答 `kind: 'invalid-response'`。
- 純音樂提示語按宿主的規則認（`env.isPureMusicText`），只在那個平臺的音源模組也這樣認時才問它。

## 加一個平臺

1. `src/<id>/index.ts` 匯出 `createFallback(env): FallbackPlatform`。不用在哪裡登記：目錄在、建置帶著它，虛擬模組就把它帶進包。
2. 放行表（`shared/lyricFallbackHosts.mjs`）加它用到的地址和每個地址的查詢引數；平臺清單 `platforms` 和預設清單 `defaults`
   裡要有它（契約測試 `test/unit/dedicatus/contracts/lyricFallbackPlatforms.test.ts` 查：每個平臺目錄都在清單裡，它的每條
   放行規則的地址都有請求用到，它發的每個請求都過得了中轉、發出去的地址和它拼的一字不差）。
3. 宿主的語言檔案加 `lyricProvider.<id>`（保底條目的名字）。
4. 解析用錄下來的響應做夾具（`test/unit/lyricFallback/fixtures/<id>/`），id 寫法和模組對照的契約測試照 QQ 的寫。
   有兩步的呼叫（先找、再取）時，在夾具目錄放 `leading.json`（`{ "<origin+path>": "<夾具檔案>" }`），
   放行表的契約測試用它答第一步，第二步的地址才會被問到。
