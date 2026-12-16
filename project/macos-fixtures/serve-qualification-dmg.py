"""Serve one test-only disk image to Safari on the same disposable runner."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import shutil
import sys


def serve(file, port):
    class Artifact(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/ready":
                self.send_response(204)
                self.end_headers()
                return
            if self.path != "/candidate.dmg":
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/x-apple-diskimage")
            self.send_header("Content-Disposition", 'attachment; filename="Folia-Download-Probe.dmg"')
            self.send_header("Content-Length", str(file.stat().st_size))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with file.open("rb") as source:
                shutil.copyfileobj(source, self.wfile)

    with HTTPServer(("127.0.0.1", port), Artifact) as server:
        server.serve_forever()


if __name__ == "__main__":
    serve(Path(sys.argv[1]), int(sys.argv[2]))
