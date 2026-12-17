"""Local HTTP server exposing the Pehle API routes for frontend development."""

from __future__ import annotations

import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND / "src") not in sys.path:
    sys.path.insert(0, str(BACKEND / "src"))
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from lambdas.api import DEFAULT_APP  # noqa: E402


class LocalApiHandler(BaseHTTPRequestHandler):
    """Bridge stdlib HTTPServer requests into the Lambda API router."""

    app = DEFAULT_APP

    def _dispatch(self, method: str) -> None:
        parsed = urlsplit(self.path)
        query = {k: v[-1] for k, v in parse_qs(parsed.query).items()}
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw_body = self.rfile.read(length).decode("utf-8") if length > 0 else ""
        headers = {k: v for k, v in self.headers.items()}
        event = {
            "httpMethod": method,
            "rawPath": parsed.path,
            "queryStringParameters": query,
            "headers": headers,
            "body": raw_body,
        }
        response = self.app.handle(event)
        status = int(response.get("statusCode", 200))
        self.send_response(status)
        for key, value in (response.get("headers") or {}).items():
            self.send_header(key, value)
        self.end_headers()
        body_text = response.get("body") or ""
        if body_text:
            self.wfile.write(body_text.encode("utf-8"))

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._dispatch("OPTIONS")

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch("POST")

    def do_PUT(self) -> None:  # noqa: N802
        self._dispatch("PUT")

    def log_message(self, format: str, *args: object) -> None:  # noqa: A003
        # Keep query strings/PII minimal in stdout logs.
        sys.stderr.write(f"[pehle-api] {self.command} {urlsplit(self.path).path}\n")


def main() -> None:
    host = os.getenv("PEHLE_API_HOST", "127.0.0.1")
    port = int(os.getenv("PEHLE_API_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), LocalApiHandler)
    print(f"Pehle local API listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
