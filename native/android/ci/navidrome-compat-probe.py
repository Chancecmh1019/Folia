"""Validate Folia's form-POST contract against an isolated real Navidrome server."""
import argparse
import json
import os
import pathlib
import secrets
import socket
import ssl
import string
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def tag_audio(directory):
    track = directory / "FoliaAuthorizedFixture.wav"
    subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
         "sine=frequency=440:sample_rate=8000:duration=18", "-metadata", "title=FoliaAuthorizedFixture",
         "-metadata", "artist=Folia CI", "-metadata", "album=Disposable test library", str(track)],
        check=True, timeout=15,
    )
    return track


def run(binary, scratch):
    music = scratch / "music"
    data = scratch / "db"
    music.mkdir()
    data.mkdir()
    original = tag_audio(music).read_bytes()
    key_file, cert = scratch / "server.key", scratch / "server.pem"
    subprocess.run(
        ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
         "-subj", "/CN=Folia-Compatibility-Test", "-addext", "subjectAltName=IP:127.0.0.1",
         "-keyout", str(key_file), "-out", str(cert)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15,
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"https://127.0.0.1:{port}"
    tls = ssl.create_default_context(cafile=str(cert))
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}),
                                        urllib.request.HTTPSHandler(context=tls), NoRedirect)

    def http(path, payload=None, headers=None):
        request = urllib.request.Request(base + path, data=payload, headers=headers or {})
        try:
            return opener.open(request, timeout=6)
        except urllib.error.HTTPError as failed:
            # Only our static API path, never the token, form body or response body.
            raise RuntimeError(f"Local Navidrome {request.get_method()} {path.split('?')[0]} returned HTTP {failed.code}") from None

    def json_reply(path, params=None, method="form", headers=None):
        outbound = dict(headers or {})
        payload = None
        if params is not None:
            if method == "json":
                outbound["Content-Type"] = "application/json"
                payload = json.dumps(params).encode("utf-8")
            else:
                outbound["Content-Type"] = "application/x-www-form-urlencoded"
                payload = urllib.parse.urlencode(params).encode("ascii")
        with http(path, payload, outbound) as response:
            require(response.headers.get_content_type() == "application/json", "Expected JSON reply")
            content = response.read(512 * 1024 + 1)
        require(len(content) <= 512 * 1024, "JSON reply exceeded bound")
        return json.loads(content)

    # No inherited deployment settings, secrets, proxies, account or music library.
    env = {name: os.environ[name] for name in ("PATH", "LANG") if name in os.environ}
    env.update({"HOME": str(scratch), "ND_ADDRESS": "127.0.0.1", "ND_PORT": str(port),
                "ND_DATAFOLDER": str(data), "ND_MUSICFOLDER": str(music),
                "ND_TLSCERT": str(cert), "ND_TLSKEY": str(key_file), "ND_BASEURL": "/compat",
                "ND_ENABLEINSIGHTSCOLLECTOR": "false", "ND_ENABLEEXTERNALSERVICES": "false",
                "ND_LOGLEVEL": "error"})
    with (scratch / "service.log").open("xb") as log:
        server = subprocess.Popen([str(binary)], env=env, cwd=scratch, stdout=log, stderr=log)
    try:
        for _ in range(30):
            require(server.poll() is None, "Disposable Navidrome exited during startup")
            try:
                extensions = json_reply("/compat/rest/getOpenSubsonicExtensions?f=json")["subsonic-response"]
                break
            except (OSError, urllib.error.URLError):
                time.sleep(0.4)
        else:
            raise RuntimeError("Navidrome did not expose HTTPS capabilities")
        names = {entry["name"] for entry in extensions["openSubsonicExtensions"]}
        require({"apiKeyAuthentication", "formPost"}.issubset(names), "Incomplete server capabilities")
        print("PASS real Navidrome advertised form POST and API-key capabilities.", flush=True)
        credentials = {"username": "folia-ci", "password": secrets.token_urlsafe(27)}
        session = json_reply("/compat/auth/createAdmin", credentials, "json")
        token = session["token"]
        require(isinstance(token, str) and bool(token), "Disposable administrator token is absent")
        player_key = "nds_" + "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(22))
        created = json_reply("/compat/api/player", {"name": "Folia CI", "apiKey": player_key}, "json",
                             {"X-ND-Authorization": "Bearer " + token})
        require(bool(created["id"]), "Disposable player was not created")
        print("PASS real Navidrome issued a disposable player key.", flush=True)
        fields = {"c": "Folia", "v": "1.16.1", "f": "json", "apiKey": player_key}
        catalog = dict(fields, query="FoliaAuthorizedFixture", albumCount=0, artistCount=0, songCount=30)
        for _ in range(24):
            data_reply = json_reply("/compat/rest/search3", catalog)["subsonic-response"]
            require(data_reply["status"] == "ok", "Navidrome refused authorized search")
            found = data_reply.get("searchResult3", {}).get("song", [])
            if found:
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("Disposable library did not index its generated WAV")
        require(found[0]["title"] == "FoliaAuthorizedFixture", "The catalog did not return the generated song")
        # Write only to this disposable, loopback-only fixture library. The app
        # itself only calls getPlaylists/getPlaylist; the write seeds test data.
        track_id = found[0]["id"]
        seeded = json_reply("/compat/rest/createPlaylist",
                            dict(fields, name="Folia authorized fixture", songId=track_id))["subsonic-response"]
        require(seeded["status"] == "ok", "Could not seed the disposable Navidrome playlist")
        library_playlists = json_reply("/compat/rest/getPlaylists", fields)["subsonic-response"]
        require(library_playlists["status"] == "ok", "Navidrome refused authorized playlist enumeration")
        rows = library_playlists.get("playlists", {}).get("playlist", [])
        matches = [row for row in rows if row.get("name") == "Folia authorized fixture"]
        require(len(matches) == 1 and bool(matches[0].get("id")), "Expected one authorized playlist")
        result = json_reply("/compat/rest/getPlaylist", dict(fields, id=matches[0]["id"]))["subsonic-response"]
        require(result["status"] == "ok" and result.get("playlist", {}).get("id") == matches[0]["id"]
                and [row.get("id") for row in result["playlist"].get("entry", [])] == [track_id],
                "Navidrome playlist did not preserve the source recording")
        print("PASS real Navidrome authorized playlist enumeration and original recording identity.", flush=True)
        form = urllib.parse.urlencode(dict(fields, id=track_id, format="raw")).encode("ascii")
        first, last = 140000, 141023
        with http("/compat/rest/stream", form, {"Content-Type": "application/x-www-form-urlencoded",
                                                "Range": f"bytes={first}-{last}",
                                                "Accept-Encoding": "identity"}) as response:
            require(response.status == 206, "Real Navidrome did not honor form POST byte range")
            require(response.headers.get_content_type().startswith("audio/"), "Expected original WAV content type")
            require(response.headers.get("Content-Range") == f"bytes {first}-{last}/{len(original)}",
                    "Real Navidrome returned a different range")
            payload = response.read(last - first + 2)
        require(payload == original[first:last + 1], "Bytes returned by Navidrome differ from source")
        print("PASS real Navidrome HTTPS capabilities, scoped API-key search, form-POST 206 and original WAV bytes.")
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait(timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--verified-binary", type=pathlib.Path, required=True)
    options = parser.parse_args()
    if options.verified_binary.is_absolute() and options.verified_binary.is_file():
        try:
            with tempfile.TemporaryDirectory(prefix="folia-nv-compat-") as work:
                run(options.verified_binary, pathlib.Path(work))
        except RuntimeError as failure:
            raise SystemExit(str(failure)) from None
    else:
        raise SystemExit("Expected a verified local Navidrome binary.")
