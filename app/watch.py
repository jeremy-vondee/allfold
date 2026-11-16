#!/usr/bin/env python3
"""Watchdog for the preview server: keep `serve.py` up.

Starts `serve.py` and relaunches it whenever it exits, so a crash or a killed
child heals instead of leaving the preview 502ing until someone notices. If the
port is already served — a second watchdog, or a `serve.py` started by hand —
this waits rather than spawning a duplicate.

The watchdog survives a closed shell only if it is launched detached
(`setsid`); nothing here can relaunch it after a workspace restart.

Usage: python3 watch.py [port]   (default 12000)
"""
import os
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
RETRY_SECONDS = 1


def port_served(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 12000
    serve = os.path.join(HERE, "serve.py")
    while True:
        if not port_served(port):
            print(f"watch: starting serve.py on {port}", flush=True)
            subprocess.call([sys.executable, serve, str(port)])
            print("watch: serve.py exited; restarting", flush=True)
        time.sleep(RETRY_SECONDS)


if __name__ == "__main__":
    main()
