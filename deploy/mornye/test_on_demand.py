import asyncio
import hashlib
import io
import os
import tempfile
import unittest
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from unittest.mock import patch

import httpx
from on_demand import ApprovedOnDemand, make_app, read_catalog

ID = "FoliaOwnMusicFixture01"
KEY = "not-a-secret-local-fixture-only-12345"
wav = io.BytesIO()
with wave.open(wav, "wb") as f:
    f.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    f.writeframes(b"\0\0" * 16000)
AUDIO = wav.getvalue()
TRACK = {"id": ID, "title": "Folia original test", "artist": "Folia", "duration_ms": 1000,
         "path": "/song.wav", "bytes": len(AUDIO), "sha256": hashlib.sha256(AUDIO).hexdigest()}


class Fixture(BaseHTTPRequestHandler):
    count = 0

    def do_GET(self):
        type(self).count += 1
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(AUDIO)))
        self.end_headers()
        self.wfile.write(AUDIO)

    def log_message(self, *_):
        pass


class TestOnDemand(unittest.IsolatedAsyncioTestCase):
    async def test_real_router_acquires_on_first_play_and_serves_future_ranges(self):
        Fixture.count = 0
        media = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
        thread = Thread(target=media.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"MORNYE_SUBSONIC_API_KEY": KEY}):
                os.environ["MORNYE_DB_PATH"] = str(Path(tmp, "fixture.db"))
                origin, rows = read_catalog([TRACK], f"http://127.0.0.1:{media.server_port}", allow_http_fixture=True)
                cache = Path(tmp, "audio")
                app = make_app(ApprovedOnDemand(rows, origin, cache))
                auth = {"apiKey": KEY, "v": "1.16.1", "c": "Folia", "f": "json"}
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as c:
                    denied = await c.get("/rest/search3.view", params={**auth, "apiKey": "wrong", "query": "original"})
                    self.assertEqual(denied.json()["subsonic-response"]["status"], "failed")
                    found = await c.get("/rest/search3.view", params={**auth, "query": "folia ORIGINAL"})
                    found_id = found.json()["subsonic-response"]["searchResult3"]["song"][0]["id"]
                    self.assertEqual(found_id, "sp-" + ID)
                    self.assertEqual(list(cache.iterdir()), [])
                    self.assertEqual(Fixture.count, 0)
                    # Two concurrent first plays trigger a single origin fetch.
                    one, two = await asyncio.gather(*[
                        c.get("/rest/stream.view", params={**auth, "id": found_id}, headers={"Range": "bytes=0-999"})
                        for _ in range(2)
                    ])
                    for result in (one, two):
                        self.assertEqual(result.status_code, 206)
                        self.assertEqual(result.content, AUDIO[:1000])
                    self.assertEqual(Fixture.count, 1)
                    full = await c.get("/rest/stream.view", params={**auth, "id": found_id})
                    self.assertEqual(full.content, AUDIO)
                    self.assertEqual(Fixture.count, 1)
                    found_again = await c.get("/rest/search3.view", params={**auth, "query": "original"})
                    self.assertEqual(found_again.json()["subsonic-response"]["searchResult3"]["song"][0]["id"], found_id)
                    self.assertEqual((await c.get("/rest/download.view", params={**auth, "id": found_id})).status_code, 404)
        finally:
            media.shutdown()
            media.server_close()
            thread.join()

    def test_catalog_refuses_user_urls_and_unapproved_paths(self):
        for path in ("//example.org/test.wav", "https://example.org/test.wav", "/../test.wav", "/%2e/test.wav"):
            with self.assertRaises(ValueError):
                read_catalog([{**TRACK, "path": path}], "https://artists.example")
        with self.assertRaises(ValueError):
            read_catalog([TRACK], "http://artists.example")
