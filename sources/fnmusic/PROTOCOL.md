# 飛牛音樂伺服器協議

> 狀態：**介面路徑、登入流程、核心欄位依據飛牛音樂服務端介面實測整理**。
> 說明：介面以飛牛音樂服務實際響應為準。
> 少量欄位（歌詞項）為合理推斷，程式碼中以「待實機確認」標註。

## 基礎資訊

- 服務：飛牛音樂伺服器（fnOS NAS 上的飛牛音樂 Web 服務，`/music` 路徑）。
- **API 基礎路徑：`{origin}/music/api/v1/`**（v2 通道為 `/music/api/v2`；國際版 `/music/api/intl/v1`）。
  - 之前誤用 `/music/api/`（缺 `/v1`），伺服器對未註冊路徑回退 SPA index.html。
- 埠：跟隨 fnOS Web 連接埠（HTTP 5666 / HTTPS 5667）。
- 響應信封：`{ code, msg, data }`；`code ∈ {0, 200}` 為成功，其餘為業務錯誤（`msg` 為錯誤資訊）。

## 請求籤名

飛牛音樂網頁端對 API 請求附加 `authx` 頭；**2026-10-28 服務端實測，`password-login` 與 `track/stream` 不帶 `authx` 同樣返回成功（登入 code 0、播放 200 audio/x-flac）**，因此本實現不簽名、不保留任何客戶端金鑰（不保留客戶端標識、簽名或協議實現）。橋裡不再內嵌 `API_SECRET` / `API_KEY`。

## 認證（登入 + 會話）

- 登入：`POST /music/api/v1/user/password-login`
  - 請求體：`{ "username": 帳號, "password": sha256(明文密碼), "deviceId": 32位hex }`
  - deviceId：隨機 32 位小寫 hex，同一臺機器持久複用（單獨存在 store 的 `fnmusic-device-id`，登出後也保留，不產生新裝置）。
  - 響應：`data: { userToken, user }`。
- 會話認證：後續請求帶 `Cookie: music-token={userToken}`（網頁端 `credentials:'include'` 自動攜帶）。
  - 渲染程序無法設定 Cookie 受限頭 → 桌面端由主程序橋寫入。
- 登出：`POST /music/api/v1/user/logout`。
- 當前使用者：`GET /music/api/v1/user/me`。

## 憑據與播放/封面（桌面端）

- 伺服器地址與 token 經 `api.seal` 加密存進 `api.legacy.store`（`fnmusic-config`，受信表認領的遷移前的鍵），視窗只發操作、不持有明文。
- 系統加密不可用（`api.seal.available()` 為假，含 Linux `basic_text`）時退回只在本次執行內儲存。
- **播放與封面走模組的 `_media` 路由**（`api.media.serve('stream' | 'cover')`）：
  - 播放：`folia-mod://fnmusic/_media/stream?guid={trackGUID}` → 主程序轉發 `GET /music/api/v1/track/stream`（回原始檔案，不分音質；只列一檔音質）
  - 封面：`folia-mod://fnmusic/_media/cover?coverId={coverId}&size={可選}` → 主程序轉發 `GET /music/api/v1/static/cover`
  - 轉發時帶 `Cookie: music-token=…` 與 Range；自簽名 HTTPS 只對私網地址放行證書校驗（`rejectUnauthorized: false`），公網 FN Connect 中繼等仍嚴格校驗。
  - 地址穩定，重啟不變（歌曲的 `data` 里存 `coverId`）。
  - 遷成模組之前的 `folia-fnmusic://stream?guid=…`、`folia-fnmusic://cover?coverId=…` 仍然有效：存下的歌（播放歷史、佇列、歌單、速記簿）帶著它們，宿主按受信表（`electron/modSystem/builtinSources.cjs` 的 `legacyMediaSchemes`）把這個協議交給同樣的兩條路由。

## 核心介面（方法來自介面登入檔）

| 模組 | 路徑 | 方法 | 引數 | 響應要點 |
| --- | --- | --- | --- | --- |
| 搜索歌曲 | `/music/api/v1/search/track` | GET | `q`（關鍵詞）、`page`、`size` | `{ total, list }` |
| 搜尋專輯/歌手/歌單 | `/music/api/v1/search/album` `/search/artist` `/search/playlist` | GET | `q,page,size` | `{ total, list }` |
| 搜尋建議 | `/music/api/v1/search/suggest` | GET | `q` | - |
| 歌曲後設資料 | `/music/api/v1/track/metadata` | GET | `trackGUID` | 歌曲物件 |
| 歌曲列表 | `/music/api/v1/track/list` | GET | `page,size` | `{ total, list }` |
| 播放源 | `/music/api/v1/track/stream` | GET | `guid`（即 trackGUID） | 音訊流（實測 200 audio/x-flac） |
| 轉碼 | `/music/api/v1/track/transcode` | POST | - | - |
| 歌詞 | `/music/api/v1/lyric/list` | GET | `trackGUID` | `{ list, preferred }` |
| 專輯列表/詳情 | `/music/api/v1/album/list` `/album/detail` | GET | 分頁 / id | `{ total, list }` / 專輯 |
| 歌手列表/詳情 | `/music/api/v1/artist/list` `/artist/detail` | GET | - | - |
| 歌單列表/詳情 | `/music/api/v1/playlist/list` `/playlist/detail` | GET | - | - |
| 收藏 | `/music/api/v1/favorite-track/create` `/delete` `/list` | POST/GET | `trackGUID` | - |
| 播放歷史 | `/music/api/v1/play-history/list` | GET | - | - |
| 封面 | `/music/api/v1/static/cover` | GET | `coverId`、可加 `size` | 圖片 |

## 歌曲物件欄位（網頁端對映器確認）

```
guid          歌曲 id（介面引數統一用 trackGUID=guid）
title         標題
artists       [{ guid, name }]
album         { guid, name, coverId, artists, ... }
duration      毫秒
coverId       封面 id（→ /music/api/v1/static/cover?coverId=）
trackNo / discNo
audioSpec     { path, format, bitDepth, bitrate(bps), channel, codec, sampleRate, size }
isFavorite / isCue
createdAt / updatedAt     Unix 秒
```

專輯：`{ guid, name, artists, coverId, trackCount, originalReleaseYear|originalReleaseDate }`；
歌手：`{ guid, name, coverId, albumCount, trackCount }`。

## 已驗證/未驗證清單

- [x] 基礎路徑 `/music/api/v1`（含 `/v1`）
- [x] 信封 `{code,msg,data}`，成功碼 0/200
- [x] 登入不帶 authx 即可成功（2026-10-28 實測）
- [x] 登入介面路徑、引數（username/sha256 密碼/deviceId）、響應 `{userToken,user}`
- [x] 搜尋引數 `q/page/size`、響應 `{total,list}`
- [x] `track/stream` 引數 `guid`，實測返回 200 音訊流
- [x] 封面路徑 `/music/api/v1/static/cover?coverId=`（實測生效）
- [x] 歌詞引數 `trackGUID`、響應 `{list,preferred}`
- [x] 歌曲字段映射（Sj 映射器）
- [ ] 歌詞單項欄位名（lyric/lyrics/content？）——程式碼已做多候選兜底

## 實機驗證命令（更新版）

在 Windows PowerShell（純 ASCII 注意編碼）或任意終端，對 `http://192.168.x.x:5666` 執行：

```bash
# 1. 登入（密碼先做 sha256，無需 authx）
curl -s -X POST "http://192.168.x.x:5666/music/api/v1/user/password-login" \
  -H "Content-Type: application/json" \
  -d '{"username":"您的帳號","password":"<sha256hex>","deviceId":"<32hex>"}'
# 2. 帶 Cookie 搜索
curl -s "http://192.168.x.x:5666/music/api/v1/search/track?q=%E5%91%A8%E6%9D%B0%E4%BC%A6&page=1&size=5" \
  -H "Cookie: music-token=<userToken>"
# 3. 歌詞
curl -s "http://192.168.x.x:5666/music/api/v1/lyric/list?trackGUID=<guid>" -H "Cookie: music-token=<userToken>"
```
