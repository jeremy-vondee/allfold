#!/usr/bin/env python3
"""Dev server for the built web app in `dist/`.

Sends no-store on every response, so a reload always picks up the current
bundle. Plain `python -m http.server` lets the browser cache `index.html`, which
then keeps loading an old JS bundle after a rebuild — the same trap the
prototype's serve.py exists to avoid.

Usage: python3 serve.py [port]   (default 12000)
"""
import functools
import http.server
import os
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    # Some Python builds do not map woff2, which would serve fonts as
    # octet-stream and make the browser refuse them.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".woff2": "font/woff2",
        ".woff": "font/woff",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 12000
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist")
    handler = functools.partial(NoCacheHandler, directory=root)
    http.server.ThreadingHTTPServer(("0.0.0.0", port), handler).serve_forever()


if __name__ == "__main__":
    main()
