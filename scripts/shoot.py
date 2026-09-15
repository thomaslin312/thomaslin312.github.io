"""Render the site at phone and desktop widths.

    .venv/bin/python scripts/shoot.py            # full pages + per-viewport slices
    .venv/bin/python scripts/shoot.py --full     # full pages only

Serves the folder over a throwaway local HTTP server (as it will be deployed) and writes to shots/.
Uses the installed Google Chrome, so no browser download is needed.
"""
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shots"
FULL_ONLY = "--full" in sys.argv

SIZES = [("phone", 390, 844, True), ("desk", 1440, 900, False)]


def settle(pg):
    # walk the page once so scroll reveals fire, then return to the top
    height = pg.evaluate("document.documentElement.scrollHeight")
    vh = pg.viewport_size["height"]
    for y in range(0, height, vh // 2):
        pg.evaluate(f"window.scrollTo(0,{y})")
        pg.wait_for_timeout(90)
    pg.wait_for_timeout(700)
    pg.evaluate("window.scrollTo(0,0)")
    pg.wait_for_timeout(300)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    OUT.mkdir(exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        for tag, w, h, mob in SIZES:
            pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=2,
                            is_mobile=mob, has_touch=mob)
            pg.on("pageerror", lambda e, t=tag: errors.append(f"[{t}] {e}"))
            pg.on("console", lambda m, t=tag: m.type == "error" and errors.append(f"[{t}] {m.text}"))
            pg.goto(URL)
            pg.wait_for_timeout(1200)
            settle(pg)
            if not FULL_ONLY:
                height = pg.evaluate("document.documentElement.scrollHeight")
                for i, y in enumerate(range(0, height, h)):
                    pg.evaluate(f"window.scrollTo(0,{y})")
                    pg.wait_for_timeout(250)
                    pg.screenshot(path=str(OUT / f"{tag}-{i:02d}.png"))
                pg.evaluate("window.scrollTo(0,0)")
                pg.wait_for_timeout(200)
            full = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1,
                              is_mobile=mob, has_touch=mob)
            full.goto(URL)
            full.wait_for_timeout(1200)
            settle(full)
            full.screenshot(path=str(OUT / f"{tag}-full.png"), full_page=True)
            overflow = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
            if overflow > 0:
                errors.append(f"[{tag}] horizontal overflow: {overflow}px")
            pg.close()
            full.close()
        b.close()
    srv.shutdown()
    print("\n".join(errors) if errors else "no console errors, no horizontal overflow")


if __name__ == "__main__":
    main()
