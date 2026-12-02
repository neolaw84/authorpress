"""Builder for serialized stories: landing page, volume/chapter reader, and Atom feed."""

from __future__ import annotations

from datetime import datetime, timezone

from ..content.serial import SerialWork
from ..delta.manifest import sha256_file
from .base import BuildContext


def build_serial(serial: SerialWork, ctx: BuildContext) -> None:
    """Compile serial landing page, all published chapters, and Atom feed."""
    timeline_meta = [
        {
            "url": ch.url,
            "title": ch.title,
            "vol": ch.volume_number,
            "num": ch.number,
            "pub": ch.publish_date.isoformat() if ch.publish_date else "",
        }
        for ch in serial.timeline
    ]
    anchors_sig = {
        "entry": serial.entry_chapter.url if serial.entry_chapter else "",
        "vol_start": serial.current_volume_start.url if serial.current_volume_start else "",
        "latest": serial.latest_chapter.url if serial.latest_chapter else "",
        "count": len(serial.timeline),
    }

    # 1. Serial landing page
    ctx.render_and_write(
        serial.url,
        "reader/serial_index.html",
        {
            "page_kind": "reader",
            "page_title": serial.title,
            "page_description": serial.synopsis or serial.subtitle or serial.title,
            "serial": serial,
        },
        {"serial_id": serial.id, "timeline": timeline_meta, "anchors": anchors_sig},
    )

    # 2. Individual chapters (incremental: earlier chapters skip unless anchors/neighbors change)
    for ch in serial.timeline:
        src_hash = sha256_file(ch.source_path)
        nav_sig = {
            "prev": ch.prev_chapter.url if ch.prev_chapter else "",
            "prev_title": ch.prev_chapter.title if ch.prev_chapter else "",
            "next": ch.next_chapter.url if ch.next_chapter else "",
            "next_title": ch.next_chapter.title if ch.next_chapter else "",
            "anchors": anchors_sig,
        }
        rel_out = ctx.url_to_rel_output(ch.url)
        needs, _ = ctx.planner.needs_rebuild(
            rel_out,
            {"global_hash": ctx.global_hash, "src": src_hash, "nav": nav_sig},
        )
        if not needs:
            ctx.collected_urls.append(ctx.absolute_url(ch.url))
            ctx.report.skipped.append(rel_out)
            continue

        rendered = ctx.markdown.render(ch.body_md, source_path=ch.source_path)
        author_note_html = (
            ctx.markdown.render(ch.author_note, source_path=ch.source_path).html
            if ch.author_note
            else ""
        )
        ctx.render_and_write(
            ch.url,
            "reader/serial_chapter.html",
            {
                "page_kind": "reader",
                "page_title": f"Ch. {ch.number}: {ch.title} — {serial.title}",
                "page_description": ch.summary or f"{serial.title} Chapter {ch.number}",
                "og_type": "article",
                "serial": serial,
                "chapter": ch,
                "rendered": rendered,
                "author_note_html": author_note_html,
                "has_mermaid": rendered.has_mermaid,
            },
            {"src": src_hash, "nav": nav_sig},
            deps=[ch.source_path.as_posix()],
        )

    # 3. Serial Atom feed (newest chapters first)
    if serial.rss:
        feed_url = f"{serial.url}feed.xml"
        newest = list(reversed(serial.timeline))[:20]
        updated = (
            newest[0].publish_date.isoformat()
            if newest and newest[0].publish_date
            else datetime.now(timezone.utc).isoformat()
        )
        entries = [
            {
                "title": f"{serial.title} — Vol. {c.volume_number}, Ch. {c.number}: {c.title}",
                "url": ctx.absolute_url(c.url),
                "updated": c.publish_date.isoformat() if c.publish_date else updated,
                "summary": c.summary,
            }
            for c in newest
        ]
        ctx.render_and_write(
            feed_url,
            "feeds/atom.xml",
            {
                "feed_title": f"{serial.title} — {ctx.config.author.name}",
                "feed_self_url": ctx.absolute_url(feed_url),
                "feed_home_url": ctx.absolute_url(serial.url),
                "feed_updated": updated,
                "author_name": ctx.config.author.name,
                "entries": entries,
            },
            {"feed": serial.id, "entries": entries},
            record_in_sitemap=False,
        )
