"""Standard distraction-free reader builder for standalone mini-sites."""

from __future__ import annotations

from ..content.discovery import MiniSiteWork
from ..delta.manifest import sha256_file
from .base import BaseBuilder, BuildContext


class StandardMiniSiteBuilder(BaseBuilder):
    """Compiles a standalone mini-site work into the universal reader HTML layout."""

    def build(self, work: MiniSiteWork, ctx: BuildContext) -> None:
        src_hash = sha256_file(work.source_file)
        rel_out = ctx.url_to_rel_output(work.url)
        needs, _ = ctx.planner.needs_rebuild(
            rel_out,
            {"global_hash": ctx.global_hash, "src": src_hash, "builder": "standard"},
        )
        if not needs:
            ctx.collected_urls.append(ctx.absolute_url(work.url))
            ctx.report.skipped.append(rel_out)
            return

        rendered = ctx.markdown.render(work.body_md, source_path=work.source_file)
        ctx.render_and_write(
            work.url,
            "reader/minisite.html",
            {
                "page_kind": "reader",
                "page_title": work.title,
                "page_description": work.meta.synopsis or work.subtitle,
                "og_type": "article",
                "work": work,
                "rendered": rendered,
                "has_mermaid": rendered.has_mermaid,
            },
            {"src": src_hash, "builder": "standard"},
            deps=[work.source_file.as_posix()],
        )
