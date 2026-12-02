"""Local preview server with watchfiles incremental rebuild."""

from __future__ import annotations

import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from watchfiles import watch

from ..builders import BuildResult, SiteBuilder


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


class DevServer:
    """Serves dist/ locally and rebuilds incrementally when source files change."""

    def __init__(self, site_root: Path, *, port: int = 4000, host: str = "127.0.0.1") -> None:
        self.site_root = site_root.resolve()
        self.port = port
        self.host = host
        self.builder = SiteBuilder()
        self.dist_dir = self.site_root / "dist"
        self.stop_event = threading.Event()

    def rebuild_once(self, *, include_future: bool = True) -> BuildResult:
        """Perform one incremental delta build."""
        return self.builder.build(self.site_root, include_future=include_future)

    def _watch_filter(self, _change: object, path_str: str) -> bool:
        p = Path(path_str)
        parts = set(p.parts)
        return not bool(parts & {"dist", ".authorpress-cache", ".git", "__pycache__"})

    def serve(self, *, watch_changes: bool = True) -> None:
        """Build initially, start HTTP server, and watch for edits until interrupted."""
        self.rebuild_once()
        handler = functools.partial(_QuietHandler, directory=str(self.dist_dir))
        httpd = ThreadingHTTPServer((self.host, self.port), handler)

        watcher_thread: threading.Thread | None = None
        if watch_changes:

            def _watch_loop() -> None:
                for _changes in watch(
                    self.site_root,
                    watch_filter=self._watch_filter,
                    stop_event=self.stop_event,
                ):
                    try:
                        self.rebuild_once()
                    except Exception:
                        pass

            watcher_thread = threading.Thread(target=_watch_loop, daemon=True)
            watcher_thread.start()

        try:
            httpd.serve_forever()
        finally:
            self.stop_event.set()
            httpd.shutdown()
            httpd.server_close()
            if watcher_thread is not None:
                watcher_thread.join(timeout=2)
