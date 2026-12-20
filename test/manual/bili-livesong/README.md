# Bili Live Song Demo

這是一個使用 Folia Stage API 的示例程序。

它的主要功能是接收直播間點歌請求，並通過 Stage API 把點中的歌曲交給 Folia 播放。

## 使用方式

1. 在 Folia 桌面端開啟 Stage Mode，複製 Bearer token。
2. 安裝示例依賴：

```bash
pip install aiohttp blivedm
```

3. 編輯 `main.py` 頂部的 `ROOM_ID`、`BASE_URL` 和 `API_TOKEN`。也可以通過環境變數提供 B 站 `SESSDATA`：

```bash
BILIBILI_SESSDATA="your-sessdata" python main.py
```

4. 啟動程式後，在直播間傳送 `/song 歌曲名稱` 或 `/點歌 歌曲名稱`。

示例會先呼叫 `POST /stage/player/search`，取第一條結果，再呼叫 `POST /stage/player/play` 並使用 `appendToQueue: true` 將歌曲加入 Folia 主佇列。請不要把真實的 Stage token 或 B 站 Cookie 提交到儲存庫。
