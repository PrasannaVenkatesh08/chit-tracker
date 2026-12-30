"""Tiny local dev server: python3 serve.py [port]. Same as http.server, but tells the browser never to cache,
so a reload always shows the latest code (a stale cached file next to a new one is what blanks the page)."""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    ThreadingHTTPServer(("", port), NoCacheHandler).serve_forever()
