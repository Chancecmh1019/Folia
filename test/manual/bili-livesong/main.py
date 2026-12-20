import asyncio
import os
import http.cookies
from typing import Optional

import aiohttp
import blivedm
import blivedm.models.web as web_models

# 這是一個示例程式，展示瞭如何監聽B站直播間的彈幕，並將符合條件的點歌請求傳送到本地播放器介面。
# 用法：
# 直播間傳送 "/song 歌曲名稱" 或 "/點歌 歌曲名稱" 的彈幕，即可觸發點歌請求。

# 請替換為您要監聽的直播間ID
ROOM_ID = 12345

# 請替換為您的本地播放器介面地址和API Token
BASE_URL = "http://127.0.0.1:32107"
API_TOKEN = "A4xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxs"

# B站SESSDATA，從cookie中取得，請不要洩露給他人
SESSDATA = os.environ.get("BILIBILI_SESSDATA", "c47dxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxEC")

bili_session: Optional[aiohttp.ClientSession] = None

async def process_song_request(song_name: str):
    headers = {
        "Authorization": f"Bearer {API_TOKEN}",
        "Content-Type": "application/json",
    }

    async with aiohttp.ClientSession() as session:
        try:

            # 1. 搜尋歌曲，限制只返回1條結果

            search_payload = {"query": song_name, "limit": 1}

            async with session.post(
                f"{BASE_URL}/stage/player/search",
                json=search_payload,
                headers=headers,
            ) as res:
                if res.status != 200:
                    body = await res.text()
                    print(f"⚠️ 搜索请求失败，状态码: {res.status}, body={body[:300]}")
                    return
                
            # 2. 解析搜尋結果，取得歌曲ID

                data = await res.json()
                songs = data.get("songs", [])

                if not songs:
                    print(f"❌ 未找到歌曲: {song_name}")
                    return

                target_song = songs[0]
                song_id = target_song["songId"]
                title = target_song.get("title", song_name)
                print(f"🔍 搜索成功: 找到【{title}】 (ID: {song_id})")

            # 3. 將歌曲id推送到 folia 介面
            # appendToQueue = True 表示將歌曲新增到播放佇列末尾，False表示立即播放並替換當前佇列

            play_payload = {"songId": song_id, "appendToQueue": True}

            async with session.post(
                f"{BASE_URL}/stage/player/play",
                json=play_payload,
                headers=headers,
            ) as res:
                if res.status in (200, 201, 204):
                    print(f"✅ 成功将【{title}】加入本地播放列表！")
                else:
                    body = await res.text()
                    print(f"⚠️ 添加失败，状态码: {res.status}, body={body[:300]}")

        except aiohttp.ClientError as e:
            print(f"❌ 无法连接到本地播放器接口: {e}")
        except Exception as e:
            print(f"❌ 发生未知错误: {e}")


class MyHandler(blivedm.BaseHandler):
    def _on_danmaku(self, client: blivedm.BLiveClient, message: web_models.DanmakuMessage):
        text = message.msg.strip()
        user = message.uname

        print(f"[{user}]: {text}")

        if text.startswith(("/song ", "/点歌 ")):
            parts = text.split(" ", 1)
            if len(parts) < 2:
                return

            song_name = parts[1].strip()
            if song_name:
                print(f"🎵 收到 {user} 的点歌请求: {song_name}，正在处理...")
                asyncio.create_task(process_song_request(song_name))


def init_bili_session():
    global bili_session

    cookies = http.cookies.SimpleCookie()

    if SESSDATA:
        cookies["SESSDATA"] = SESSDATA
        cookies["SESSDATA"]["domain"] = "bilibili.com"

    bili_session = aiohttp.ClientSession()
    bili_session.cookie_jar.update_cookies(cookies)


async def main():
    init_bili_session()

    client = blivedm.BLiveClient(ROOM_ID, session=bili_session)
    client.set_handler(MyHandler())

    client.start()
    print(f"🚀 已启动监听直播间 {ROOM_ID} 的弹幕点歌...")

    try:
        await client.join()
    finally:
        await client.stop_and_close()
        if bili_session:
            await bili_session.close()


if __name__ == "__main__":
    asyncio.run(main())