"""Disposable TLS OpenSubsonic fixture; no external services or real keys."""
import argparse
import io
import json
import math
import re
import ssl
import struct
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

KEY = "fixture-dev-key"
TRACK = "fixture-song"
MAX_WINDOW = 128 * 1024


def audio():
    payload = io.BytesIO()
    with wave.open(payload, "wb") as target:
        target.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        second = b"".join(struct.pack("<h", int(1800 * math.sin(2 * math.pi * 440 * i / 8000)))
                          for i in range(8000))
        target.writeframes(second * 18)
    return payload.getvalue()


AUDIO = audio()
SLOW_STARTED = threading.Event()
SLOW_RELEASED = threading.Event()


class Fixture(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        # Test receipts are only nonsecret action names, never request lines or forms.
        return

    def reply(self, status, payload, mime, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError, ssl.SSLEOFError):
            # A client may cancel a slow test range before its response arrives.
            return

    def okay(self, **fields):
        self.reply(200, json.dumps({"subsonic-response": dict(status="ok", **fields)}).encode(),
                   "application/json")

    def failed(self, code):
        self.reply(200, json.dumps({"subsonic-response": dict(status="failed", error={"code": code})}).encode(),
                   "application/json")

    def ready(self):
        self.reply(200, b"ready", "text/plain")

    def do_GET(self):
        route = urlsplit(self.path)
        if route.path == "/ready":
            self.ready()
            return
        if route.path == "/slow-started":
            self.reply(200, b"started" if SLOW_STARTED.is_set() else b"pending", "text/plain")
            return
        if route.path == "/slow-release":
            SLOW_RELEASED.set()
            self.reply(200, b"released", "text/plain")
            return
        if route.path == "/sink":
            print("UNEXPECTED_REDIRECT", flush=True)
            self.reply(500, b"", "text/plain")
            return
        if not route.path.endswith("/rest/getOpenSubsonicExtensions") or parse_qs(route.query) != {"f": ["json"]}:
            self.reply(400, b"", "text/plain")
            return
        self.okay(openSubsonicExtensions=[{"name": "apiKeyAuthentication", "versions": [1]},
                                            {"name": "formPost", "versions": [1]}])

    def do_POST(self):
        route = urlsplit(self.path)
        if route.path == "/sink":
            print("UNEXPECTED_REDIRECT", flush=True)
            self.reply(500, b"", "text/plain")
            return
        try:
            count = int(self.headers.get("Content-Length", "0"))
            if route.query or not 0 < count < 4096 or self.headers.get("Content-Type") != "application/x-www-form-urlencoded":
                self.reply(400, b"", "text/plain")
                return
            fields = parse_qs(self.rfile.read(count).decode("utf-8"), strict_parsing=True)
        except (UnicodeError, ValueError):
            self.reply(400, b"", "text/plain")
            return
        if set(fields).intersection({"u", "p", "t", "s"}) or fields.get("c") != ["Folia"]:
            self.reply(400, b"", "text/plain")
            return
        if fields.get("apiKey") != [KEY]:
            print("AUTH_REFUSED", flush=True)
            self.failed(40)
            return
        if route.path.startswith("/redirect/"):
            self.reply(307, b"", "text/plain", {"Location": "/sink"})
            return
        if route.path.startswith("/limited/"):
            self.reply(429, b"", "text/plain")
            return
        if route.path.endswith("/rest/getPlaylists"):
            if "username" in fields:
                self.reply(400, b"", "text/plain")
                return
            self.okay(playlists={"playlist": [
                {"id": "fixture-playlist", "name": "Authorized fixture", "songCount": 4},
                {"id": "empty-playlist", "name": "Empty fixture", "songCount": 0},
            ]})
            return
        if route.path.endswith("/rest/getPlaylist"):
            playlist = fields.get("id")
            if playlist == ["empty-playlist"]:
                self.okay(playlist={"id": "empty-playlist", "songCount": 0})
                return
            if playlist != ["fixture-playlist"]:
                self.failed(70)
                return
            playable = {"id": TRACK, "title": "Native fixture", "artist": "Folia CI", "album": "Local",
                        "duration": 18}
            self.okay(playlist={"id": "fixture-playlist", "entry": [
                {"id": "catalog-second", "title": "Other track", "duration": 12},
                {"id": "skip", "title": "Video entry", "isVideo": True},
                playable, playable,
            ]})
            return
        if route.path.endswith("/rest/search3"):
            if fields.get("songCount") != ["30"]:
                self.reply(400, b"", "text/plain")
                return
            songs = [] if fields.get("query") == ["empty"] else [
                {"id": TRACK, "title": "Native fixture", "artist": "Folia CI", "album": "Local",
                 "duration": 18},
                {"id": "directory", "title": "skip directory", "isDir": True},
            ]
            self.okay(searchResult3={"song": songs})
            return
        if not route.path.endswith("/rest/stream") or fields.get("format") != ["raw"] or fields.get("id") != [TRACK]:
            self.reply(400, b"", "text/plain")
            return
        bounds = re.fullmatch(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
        if not bounds:
            self.reply(400, b"", "text/plain")
            return
        low, high = map(int, bounds.groups())
        if low >= len(AUDIO) or high < low or high - low + 1 > MAX_WINDOW:
            self.reply(416, b"", "text/plain")
            return
        high = min(high, len(AUDIO) - 1)
        if route.path.startswith("/ignores-range/"):
            self.reply(200, AUDIO, "audio/wav")
            return
        if route.path.startswith("/wrong-range/"):
            self.reply(206, AUDIO[low:high + 1], "audio/wav",
                       {"Content-Range": f"bytes {low + 1}-{high}/{len(AUDIO)}"})
            return
        tag = '"folia-generated-audio"'
        validator = self.headers.get("If-Range")
        if validator is not None and validator != tag:
            self.reply(412, b"", "text/plain")
            return
        if route.path.startswith("/slow-range/") and low > 0:
            print("SLOW_RANGE_START", flush=True)
            SLOW_STARTED.set()
            SLOW_RELEASED.wait(timeout=12)
        print(f"RANGE_OK {low}-{high}", flush=True)
        self.reply(206, AUDIO[low:high + 1], "audio/wav",
                   {"Content-Range": f"bytes {low}-{high}/{len(AUDIO)}", "ETag": tag})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cert", required=True)
    parser.add_argument("--key", required=True)
    parser.add_argument("--port-file", required=True)
    options = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        server.daemon_threads = True
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(options.cert, options.key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        with open(options.port_file, "x", encoding="ascii") as port:
            port.write(str(server.server_port))
        server.serve_forever()


if __name__ == "__main__":
    main()
