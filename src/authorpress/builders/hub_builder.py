"""Builder for homepage, standalone pages, sitemap.xml, and robots.txt."""

from __future__ import annotations

from typing import Any

from ..delta.manifest import sha256_file
from .base import BuildContext, CardItem


def _minisite_to_card(work_id: str, ctx: BuildContext) -> CardItem | None:
    ms = ctx.content.minisites.get(work_id)
    if ms is None:
        return None
    return CardItem(
        id=ms.id,
        title=ms.title,
        subtitle=ms.subtitle,
        badge=ms.badge,
        url=ms.url,
        cover_type=ms.meta.cover_type,
        cover_image=ms.meta.cover_image,
        stamp=ms.meta.stamp,
        dossier_ref=ms.meta.dossier_ref,
        tags=ms.meta.tags,
        synopsis=ms.meta.synopsis or ms.subtitle,
        primary_action_label=ms.meta.primary_action_label,
        is_external=False,
        excerpt_title=ms.meta.excerpt_title,
        excerpt_buy_url=ms.url,
        excerpt_buy_label=ms.meta.excerpt_buy_label,
        excerpt_html=ms.meta.excerpt_html,
    )


def _serial_to_card(serial_id: str, ctx: BuildContext) -> CardItem | None:
    s = ctx.content.serials.get(serial_id)
    if s is None:
        return None
    return CardItem(
        id=s.id,
        title=s.title,
        subtitle=s.subtitle,
        badge=s.badge,
        url=s.url,
        cover_type=s.cover_type,
        cover_image=s.cover_image,
        stamp=s.stamp,
        tags=s.tags,
        synopsis=s.synopsis,
        primary_action_label="Read Serial",
        is_external=False,
    )


def _build_default_homepage_sections(ctx: BuildContext) -> list[dict[str, Any]]:
    sections: list[dict[str, Any]] = [
        {
            "type": "hero",
            "headline": ctx.config.site.title,
            "lead": ctx.config.site.description or ctx.config.author.tagline,
            "badge": ctx.config.author.tagline,
        }
    ]
    for s in ctx.content.serials.values():
        sections.append({"type": "serial_spotlight", "serial": s})

    work_cards: list[CardItem] = []
    for wid in ctx.content.minisites:
        card = _minisite_to_card(wid, ctx)
        if card:
            work_cards.append(card)
    if work_cards:
        sections.append({"type": "works_grid", "title": "Mini-Sites & Works", "cards": work_cards})

    for blog in ctx.content.blogs.values():
        sections.append(
            {"type": "recent_posts", "blog": blog, "posts": blog.posts[:6], "title": blog.title}
        )

    for cat_id, cat_items in ctx.content.catalogs.items():
        sections.append(
            {
                "type": "catalog_grid",
                "title": cat_id.replace("-", " ").title(),
                "cards": [
                    CardItem(
                        id=it.id,
                        title=it.title,
                        subtitle=it.subtitle,
                        badge=it.badge,
                        url=it.url,
                        cover_type=it.cover_type,
                        cover_image=it.cover_image,
                        stamp=it.stamp,
                        dossier_ref=it.dossier_ref,
                        tags=it.tags,
                        synopsis=it.synopsis,
                        primary_action_label=it.primary_action_label,
                        is_external=True,
                        excerpt_title=it.excerpt_title,
                        excerpt_buy_url=it.excerpt_buy_url or it.url,
                        excerpt_buy_label=it.excerpt_buy_label,
                        excerpt_html=it.excerpt_html,
                    )
                    for it in cat_items
                ],
            }
        )

    if ctx.config.author.bio:
        sections.append(
            {
                "type": "about",
                "rendered_html": ctx.markdown.render(ctx.config.author.bio).html,
            }
        )
    return sections


def build_hub(ctx: BuildContext) -> None:
    """Compile homepage, standalone pages, sitemap.xml, and robots.txt."""
    hp_sections: list[dict[str, Any]] = []
    hp_sig: list[dict[str, Any]] = []

    if not ctx.config.homepage.sections:
        hp_sections = _build_default_homepage_sections(ctx)
        hp_sig = [
            {
                "type": s["type"],
                "title": s.get("title", ""),
                "ids": [it.id for it in s.get("cards", [])],
                "posts": [p.url for p in s.get("posts", [])],
                "serial_latest": (
                    s["serial"].latest_chapter.url
                    if s.get("serial") and s["serial"].latest_chapter
                    else ""
                ),
            }
            for s in hp_sections
        ]
    else:
        for sec in ctx.config.homepage.sections:
            item: dict[str, Any] = {
                "type": sec.type,
                "title": sec.title,
                "eyebrow": sec.eyebrow,
                "description": sec.description,
                "headline": sec.headline,
                "lead": sec.lead,
                "badge": sec.badge,
            }
            sig: dict[str, Any] = {"type": sec.type, "title": sec.title, "headline": sec.headline}

            if sec.type == "serial_spotlight" and sec.collection:
                serial = ctx.content.serials.get(sec.collection)
                item["serial"] = serial
                sig["serial_latest"] = (
                    serial.latest_chapter.url if serial and serial.latest_chapter else ""
                )
            elif sec.type == "works_grid":
                col_ids = sec.collections or list(ctx.content.minisites.keys())
                cards: list[CardItem] = []
                for cid in col_ids:
                    c = _minisite_to_card(cid, ctx) or _serial_to_card(cid, ctx)
                    if c:
                        cards.append(c)
                item["cards"] = cards
                sig["items"] = [(c.id, c.title, c.synopsis) for c in cards]
            elif sec.type == "catalog_grid" and sec.collection:
                cat_items = ctx.content.catalogs.get(sec.collection, [])
                cards = [
                    CardItem(
                        id=it.id,
                        title=it.title,
                        subtitle=it.subtitle,
                        badge=it.badge,
                        url=it.url,
                        cover_type=it.cover_type,
                        cover_image=it.cover_image,
                        stamp=it.stamp,
                        dossier_ref=it.dossier_ref,
                        tags=it.tags,
                        synopsis=it.synopsis,
                        primary_action_label=it.primary_action_label,
                        is_external=True,
                        excerpt_title=it.excerpt_title,
                        excerpt_buy_url=it.excerpt_buy_url or it.url,
                        excerpt_buy_label=it.excerpt_buy_label,
                        excerpt_html=it.excerpt_html,
                    )
                    for it in cat_items
                ]
                item["cards"] = cards
                sig["items"] = [c.id for c in cards]
            elif sec.type == "recent_posts" and sec.collection:
                blog = ctx.content.blogs.get(sec.collection)
                posts = blog.posts[: sec.limit] if blog else []
                item["blog"] = blog
                item["posts"] = posts
                sig["posts"] = [(p.url, p.title) for p in posts]
            elif sec.type == "about":
                bio_src = sec.content or ctx.config.author.bio
                item["rendered_html"] = ctx.markdown.render(bio_src).html if bio_src else ""
                sig["bio"] = bio_src
            elif sec.type == "markdown_block" and sec.content:
                item["rendered_html"] = ctx.markdown.render(sec.content).html
                sig["content"] = sec.content

            hp_sections.append(item)
            hp_sig.append(sig)

    home_url = ctx.config.site.base_url
    ctx.render_and_write(
        home_url,
        "hub/index.html",
        {
            "page_kind": "home",
            "page_title": "",
            "homepage_sections": hp_sections,
        },
        {"homepage": hp_sig},
    )

    # Standalone pages
    for page in ctx.content.pages:
        src_hash = sha256_file(page.source_path)
        rendered = ctx.markdown.render(page.body_md, source_path=page.source_path)
        ctx.render_and_write(
            page.url,
            "hub/page.html",
            {
                "page_kind": "page",
                "page_title": page.title,
                "page_description": page.description or page.subtitle,
                "page": page,
                "body_html": rendered.html,
                "has_mermaid": rendered.has_mermaid,
            },
            {"page": page.slug, "src": src_hash},
            deps=[page.source_path.as_posix()],
        )


def build_sitemap_and_robots(ctx: BuildContext) -> None:
    """Write sitemap.xml and robots.txt from collected site URLs."""
    base = ctx.config.site.base_url.rstrip("/")
    sitemap_url = f"{base}/sitemap.xml" if base else "/sitemap.xml"
    robots_url = f"{base}/robots.txt" if base else "/robots.txt"
    unique_urls = sorted(set(ctx.collected_urls))

    ctx.render_and_write(
        sitemap_url,
        "feeds/sitemap.xml",
        {"urls": unique_urls},
        {"sitemap_urls": unique_urls},
        record_in_sitemap=False,
    )
    ctx.render_and_write(
        robots_url,
        "feeds/robots.txt",
        {"sitemap_url": ctx.absolute_url(sitemap_url)},
        {"robots": ctx.config.site.domain},
        record_in_sitemap=False,
    )
