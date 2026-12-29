#!/usr/bin/env python3
"""The pages of OFP Studio in a browser, with the real firmware on QEMU's emulated chip behind them. For tests, on any system.
  python tests/emu_server.py [PORT]      then open http://127.0.0.1:8930/#test-board
Needs QEMU, and `bash build.sh` in ../keyway. It never opens a serial port, so it can't touch the board."""
import http.server, json, pathlib, sys, threading, time, urllib.parse
UI = pathlib.Path(__file__).resolve().parent.parent / "ui"
sys.path.insert(0, str(UI.parent.parent / "keyway"))
from keyway import Emulator  # noqa: E402

chip, lock, rest = Emulator(), threading.Lock(), b""


def ask(line, patience=6):
    """One question, and everything up to the next JSON line."""
    global rest
    with lock:
        chip.write(line.encode("ascii") + b"\n")
        work, end = "", time.monotonic() + patience
        while time.monotonic() < end:
            *lines, rest = rest.split(b"\n")
            for i, l in enumerate(lines):
                l = l.decode("ascii", "replace").strip()
                if l.startswith("{") and l != '{"r":"boot"}':
                    rest = b"\n".join([*lines[i + 1:], rest])
                    return {**json.loads(l), "work": work}
                work += l + "\n"
            rest += chip.read()
    raise TimeoutError(line)


class Page(http.server.SimpleHTTPRequestHandler):
    extensions_map = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", "": "application/octet-stream"}

    def __init__(self, *a):
        super().__init__(*a, directory=str(UI))

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path != "/ask":
            return super().do_GET()
        try:
            code, answer = 200, ask(urllib.parse.unquote(query))
        except (OSError, ValueError) as e:
            code, answer = 500, {"r": "err", "m": str(e)}
        data = json.dumps(answer).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8930
for left in range(9, -1, -1):  # the chip needs a moment to start, and hears nothing before that
    try:
        ask("hello", 1.5)
        break
    except TimeoutError:
        if not left:
            sys.exit("The emulated chip doesn't answer. Is firmware/keyway-emu.elf built?")
print(f"http://127.0.0.1:{port}/#test-board", flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", port), Page).serve_forever()
