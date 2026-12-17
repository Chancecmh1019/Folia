"""Private, bounded Mornye on-demand backend for explicitly cleared audio.

The catalog stores metadata and approved remote file paths, not audio.
This service does not use Mornye's default download providers or registrations.
"""
import asyncio
import hashlib
import json
import os
import re
import tempfile
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI
from fastapi.responses import Response
from mornye.webapi.subsonic import build_subsonic_router
from mornye.webapi.subsonic_on_demand import OnDemand

MAX_TRACKS = 500
MAX_FILE_BYTES = 24 * 1024 * 1024
MAX_CACHE_BYTES = 256 * 1024 * 1024
FORMS = {".mp3": "audio/mpeg", ".flac": "audio/flac", ".m4a": "audio/mp4",
         ".ogg": "audio/ogg", ".wav": "audio/wav"}
ID = re.compile(r"[A-Za-z0-9]{22}\Z")
SHA256 = re.compile(r"[a-f0-9]{64}\Z")
PATH = re.compile(r"/[A-Za-z0-9_.~-]+(?:/[A-Za-z0-9_.~-]+)*\Z")


def fold(value):
    return unicodedata.normalize("NFKC", value).casefold().strip()


def read_catalog(source, origin, *, allow_http_fixture=False):
    url = urlsplit(origin)
    loopback = allow_http_fixture and url.scheme == "http" and url.hostname == "127.0.0.1"
    if (url.scheme != "https" and not loopback or not url.hostname or
            url.username is not None or url.password is not None or
            url.path not in ("", "/") or url.query or url.fragment):
        raise ValueError("The media origin must be a dedicated HTTPS origin")
    if not isinstance(source, list) or not 1 <= len(source) <= MAX_TRACKS:
        raise ValueError("Invalid catalog size")
    tracks = {}
    for row in source:
        ident = row["id"]
        path = row["path"]
        ext = Path(path).suffix.lower()
        if (not ID.fullmatch(ident) or ident in tracks or not PATH.fullmatch(path)
                or any(piece in (".", "..") for piece in path.split("/")) or ext not in FORMS):
            raise ValueError("Invalid track ID or media path")
        title = row["title"].strip()[:400]
        artist = row["artist"].strip()[:400]
        album = row.get("album", "").strip()[:400]
        duration = row["duration_ms"]
        size = row["bytes"]
        sha256 = row["sha256"]
        if (not title or not artist or type(duration) is not int or not 0 < duration < 86_400_000 or
                type(size) is not int or not 0 < size <= MAX_FILE_BYTES or not SHA256.fullmatch(sha256)):
            raise ValueError("Invalid track metadata")
        tracks[ident] = {"id": ident, "title": title, "artist": artist, "album": album,
                         "duration_ms": duration, "size": size, "path": path, "ext": ext, "sha256": sha256}
    return f"{url.scheme}://{url.netloc}", tracks


class ApprovedOnDemand(OnDemand):
    def __init__(self, tracks, origin, cache):
        self.tracks = tracks
        self.origin = origin
        self.cache = Path(cache)
        self.cache.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.running = {}
        self.reserved = 0
        self.verified_cache = set()
        super().__init__(self.search_catalog, self.acquire)

    async def search_catalog(self, query, limit):
        terms = fold(query[:100]).split()
        if not terms:
            return {"tracks": []}
        rows = []
        for row in self.tracks.values():
            haystack = fold(" ".join(row[key] for key in ("title", "artist", "album")))
            if all(term in haystack for term in terms):
                rows.append({key: row[key] for key in ("id", "title", "artist", "album", "duration_ms")})
                if len(rows) >= min(limit, 25):
                    break
        return {"tracks": rows}

    async def fetch(self, song_id):
        # Keep cached titles searchable; stock OnDemand removes downloaded titles
        # expecting the private local library scan to re-publish them.
        track = self.get(song_id)
        if track is None or track.spotify_id not in self.tracks:
            raise LookupError("Track is unavailable")
        ident = track.spotify_id
        if ident not in self.running:
            if len(self.running) >= 2:
                raise LookupError("The playback service is busy")
            task = asyncio.create_task(self.acquire(ident))
            self.running[ident] = task
            task.add_done_callback(lambda _: self.running.pop(ident, None))
        result = await asyncio.shield(self.running[ident])
        if not result:
            raise LookupError("Audio could not be prepared")
        return result

    async def acquire(self, ident):
        row = self.tracks[ident]
        final = self.cache / (ident + row["ext"])
        if final.is_file() and not final.is_symlink() and final.stat().st_size == row["size"]:
            if ident not in self.verified_cache:
                def cached_hash():
                    with final.open("rb") as media:
                        return hashlib.file_digest(media, "sha256").hexdigest()
                if await asyncio.to_thread(cached_hash) == row["sha256"]:
                    self.verified_cache.add(ident)
            if ident in self.verified_cache:
                return str(final)
        used = sum(item.stat().st_size for item in self.cache.iterdir()
                   if not item.is_symlink() and item.is_file() and item.suffix in FORMS)
        if used + self.reserved + row["size"] > MAX_CACHE_BYTES:
            return None
        self.reserved += row["size"]
        temp = None
        try:
            async with asyncio.timeout(30):
                async with httpx.AsyncClient(timeout=5, follow_redirects=False, trust_env=False) as client:
                    async with client.stream("GET", self.origin + row["path"], headers={"Accept-Encoding": "identity"}) as resp:
                        if (resp.status_code != 200 or resp.headers.get("content-type", "").split(";")[0].lower() != FORMS[row["ext"]]
                                or resp.headers.get("content-encoding", "identity").lower() != "identity"
                                or resp.headers.get("content-length") not in (None, str(row["size"]))):
                            return None
                        with tempfile.NamedTemporaryFile(dir=self.cache, prefix=".partial-", delete=False) as output:
                            temp = Path(output.name)
                            size = 0
                            digest = hashlib.sha256()
                            async for data in resp.aiter_raw(chunk_size=64 * 1024):
                                size += len(data)
                                if size > row["size"]:
                                    return None
                                output.write(data)
                                digest.update(data)
                            if size != row["size"] or digest.hexdigest() != row["sha256"]:
                                return None
                temp.replace(final)
                self.verified_cache.add(ident)
                return str(final)
        except (OSError, httpx.HTTPError, TimeoutError):
            return None
        finally:
            self.reserved -= row["size"]
            if temp is not None:
                temp.unlink(missing_ok=True)


def make_app(on_demand):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    @app.middleware("http")
    async def read_only(request, call_next):
        paths = {"/rest/ping.view", "/rest/search3.view", "/rest/getSong.view", "/rest/stream.view"}
        if request.method != "GET" or request.url.path not in paths:
            return Response(status_code=404)
        return await call_next(request)
    app.include_router(build_subsonic_router(lambda: [], on_demand=on_demand))
    # This service is private even with Subsonic authentication enabled.
    # Don't ship any of its other server endpoints through a public proxy.
    return app


def create_app():
    key = os.environ.get("MORNYE_SUBSONIC_API_KEY", "").strip()
    if len(key) < 32 or os.environ.get("MORNYE_SUBSONIC_PASSWORD"):
        raise ValueError("Configure a dedicated API key, without password authentication")
    catalog = Path(os.environ["FOLIA_MORNYE_ON_DEMAND_CATALOG"])
    with catalog.open("rb") as source:
        raw = source.read(512 * 1024 + 1)
    if len(raw) > 512 * 1024:
        raise ValueError("Catalog is too large")
    origin, tracks = read_catalog(json.loads(raw), os.environ["FOLIA_MORNYE_ON_DEMAND_MEDIA_ORIGIN"])
    return make_app(ApprovedOnDemand(tracks, origin, os.environ["FOLIA_MORNYE_ON_DEMAND_CACHE"]))
