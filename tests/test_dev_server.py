"""Tests for DevServer HTTP serving and incremental rebuilds."""

from __future__ import annotations

import threading
import time
import urllib.request
from pathlib import Path

from authorpress.scaffold import init_site
from authorpress.server import DevServer


def test_dev_server_serves_built_site_and_rebuilds(tmp_path: Path) -> None:
    site_dir = tmp_path / "preview"
    init_site(site_dir, preset="minimal", cdn="cloudflare")

    server = DevServer(site_dir, port=0)
    res = server.rebuild_once()
    assert (res.dist_dir / "index.html").exists()
    assert server._watch_filter(None, str(site_dir / "content" / "blog" / "a.md")) is True
    assert server._watch_filter(None, str(site_dir / "dist" / "index.html")) is False
    assert server._watch_filter(None, str(site_dir / ".authorpress-cache" / "m.json")) is False

    # Exercise live HTTP thread briefly on ephemeral port
    import functools
    from http.server import ThreadingHTTPServer

    from authorpress.server.dev_server import _QuietHandler

    handler = functools.partial(_QuietHandler, directory=str(server.dist_dir))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        time.sleep(0.05)
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/") as resp:
            assert resp.status == 200
            body = resp.read().decode("utf-8")
            assert "Minimal Author Hub" in body
    finally:
        httpd.shutdown()
        httpd.server_close()
        t.join(timeout=2)
