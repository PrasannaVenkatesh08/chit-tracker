"""Tiny local dev server: python3 serve.py [port]. Same as http.server, but:
 - tells the browser never to cache, so a reload always shows the latest code
   (a stale cached file next to a new one is what blanks the page);
 - listens on this computer only, on IPv4 (127.0.0.1) AND IPv6 (::1), because browsers
   resolve "localhost" to either one and nothing else on the network can reach it."""
import socket
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class IPv6Server(ThreadingHTTPServer):
    address_family = socket.AF_INET6


def main(port):
    servers = [ThreadingHTTPServer(("127.0.0.1", port), NoCacheHandler)]
    try:
        servers.append(IPv6Server(("::1", port), NoCacheHandler))
    except OSError:
        pass  # this computer has no IPv6 loopback; IPv4 alone is fine
    for extra in servers[1:]:
        threading.Thread(target=extra.serve_forever, daemon=True).start()
    servers[0].serve_forever()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8000)
