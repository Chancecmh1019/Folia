"""Serve one test-only disk image to the browser on the same disposable runner."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sys


def serve(file, port):
    class Artifact(BaseHTTPRequestHandler):
        def do_GET(self):
            self.serve_candidate(send_body=True)

        def do_HEAD(self):
            self.serve_candidate(send_body=False)

        def serve_candidate(self, send_body):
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
            if not send_body:
                return
            sent = 0
            try:
                with file.open("rb") as source:
                    for chunk in iter(lambda: source.read(1024 * 1024), b""):
                        self.wfile.write(chunk)
                        sent += len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                self.log_message("Download connection closed after %d bytes", sent)
                return
            self.log_message("Download response transferred %d bytes", sent)

    with HTTPServer(("127.0.0.1", port), Artifact) as server:
        server.serve_forever()


if __name__ == "__main__":
    serve(Path(sys.argv[1]), int(sys.argv[2]))
