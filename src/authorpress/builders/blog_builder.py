"""Builder for chronological blogs, paginated archives, tag pages, and Atom feeds."""

from __future__ import annotations

import math
from datetime import datetime, timezone

from ..content.discovery import BlogWork
from ..delta.manifest import sha256_file
from .base import BuildContext, slugify_text


def build_blog(blog: BlogWork, ctx: BuildContext) -> None:
    """Compile all posts, paginated archives, tag archives, and Atom feed for a single blog."""
    posts = blog.posts
    per_page = blog.posts_per_page
    total_pages = max(1, math.ceil(len(posts) / per_page))

    post_summaries = [
        {"url": p.url, "title": p.title, "date": p.date.isoformat(), "summary": p.summary}
        for p in posts
    ]

    # 1. Paginated archives
    for page_num in range(1, total_pages + 1):
        start = (page_num - 1) * per_page
        page_posts = posts[start : start + per_page]
        page_url = blog.url if page_num == 1 else f"{blog.url}page/{page_num}/"
        prev_url = (
            None
            if page_num == 1
            else (blog.url if page_num == 2 else f"{blog.url}page/{page_num - 1}/")
        )
        next_url = f"{blog.url}page/{page_num + 1}/" if page_num < total_pages else None
        ctx.render_and_write(
            page_url,
            "blog/archive.html",
            {
                "page_kind": "archive",
                "page_title": blog.title,
                "page_description": blog.description or blog.title,
                "blog": blog,
                "page_posts": page_posts,
                "current_page": page_num,
                "total_pages": total_pages,
                "prev_page_url": prev_url,
                "next_page_url": next_url,
            },
            {"blog_id": blog.id, "page": page_num, "posts": post_summaries},
            deps=[p.source_path.as_posix() for p in page_posts],
        )

    # 2. Individual posts
    for post in posts:
        src_hash = sha256_file(post.source_path)
        neighbor_meta = {
            "prev": post.prev_post.url if post.prev_post else "",
            "next": post.next_post.url if post.next_post else "",
        }
        rel_out = ctx.url_to_rel_output(post.url)
        needs, _ = ctx.planner.needs_rebuild(
            rel_out,
            {"global_hash": ctx.global_hash, "src": src_hash, "neighbors": neighbor_meta},
        )
        if not needs:
            ctx.collected_urls.append(ctx.absolute_url(post.url))
            ctx.report.skipped.append(rel_out)
            continue

        rendered = ctx.markdown.render(post.body_md, source_path=post.source_path)
        ctx.render_and_write(
            post.url,
            "blog/post.html",
            {
                "page_kind": "blog",
                "page_title": post.title,
                "page_description": post.summary or post.subtitle or post.title,
                "og_type": "article",
                "blog": blog,
                "post": post,
                "rendered": rendered,
                "has_mermaid": rendered.has_mermaid,
            },
            {"src": src_hash, "neighbors": neighbor_meta},
            deps=[post.source_path.as_posix()],
        )

    # 3. Tag archive pages
    for tag_name, tag_posts in sorted(blog.tags_map.items()):
        tag_slug = slugify_text(tag_name)
        tag_url = f"{blog.url}tag/{tag_slug}/"
        ctx.render_and_write(
            tag_url,
            "blog/tag.html",
            {
                "page_kind": "archive",
                "page_title": f"#{tag_name} — {blog.title}",
                "page_description": f"Entries tagged {tag_name} in {blog.title}",
                "blog": blog,
                "tag_name": tag_name,
                "tag_posts": tag_posts,
            },
            {
                "blog_id": blog.id,
                "tag": tag_name,
                "posts": [p.url for p in tag_posts],
            },
            deps=[p.source_path.as_posix() for p in tag_posts],
        )

    # 4. Atom feed
    if blog.rss:
        feed_url = f"{blog.url}feed.xml"
        updated = posts[0].date.isoformat() if posts else datetime.now(timezone.utc).isoformat()
        entries = [
            {
                "title": p.title,
                "url": ctx.absolute_url(p.url),
                "updated": p.date.isoformat(),
                "summary": p.summary,
            }
            for p in posts[:20]
        ]
        ctx.render_and_write(
            feed_url,
            "feeds/atom.xml",
            {
                "feed_title": f"{blog.title} — {ctx.config.author.name}",
                "feed_self_url": ctx.absolute_url(feed_url),
                "feed_home_url": ctx.absolute_url(blog.url),
                "feed_updated": updated,
                "author_name": ctx.config.author.name,
                "entries": entries,
            },
            {"feed": blog.id, "entries": entries},
            record_in_sitemap=False,
        )
