"""Tests for site-wide content discovery (blogs, mini-sites, pages, catalog, media)."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest

from authorpress.config import load_site_config
from authorpress.content import FrontMatterError, discover_site_content


def test_discover_blogs_auto_minisites_catalog_pages_and_media(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Multi Discovery"
  domain: "https://example.org"
author:
  name: "Tester"
auto_discover_minisites: "content/works"
collections:
  - id: "blog"
    type: "blog"
    title: "Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
  - id: "books"
    type: "catalog"
    source_file: "data/books.yaml"
  - id: "pinned-work"
    type: "minisite"
    source_dir: "content/works/pinned-work"
    url_prefix: "/works/pinned-work/"
    builder: "dossier"
""",
        encoding="utf-8",
    )

    blog_dir = tmp_path / "content" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "2026-10-01-first-post.md").write_text(
        '---\ntitle: "First"\ndate: 2026-10-01\ntags: ["SciFi"]\n---\nHello\n',
        encoding="utf-8",
    )
    (blog_dir / "2026-10-05-second-post.md").write_text(
        '---\ntitle: "Second"\ndate: 2026-10-05\ntags: ["SciFi", "Tech"]\n---\nWorld\n',
        encoding="utf-8",
    )
    (blog_dir / "2026-10-09-draft-post.md").write_text(
        '---\ntitle: "Draft"\ndate: 2026-10-09\ndraft: true\n---\nHidden\n',
        encoding="utf-8",
    )

    # Explicit + auto-discovered mini-sites + local asset
    (tmp_path / "content" / "works" / "pinned-work").mkdir(parents=True)
    (tmp_path / "content" / "works" / "pinned-work" / "index.md").write_text(
        '---\ntitle: "Pinned Work"\n---\n# Doc\n', encoding="utf-8"
    )
    (tmp_path / "content" / "works" / "auto-work").mkdir(parents=True)
    (tmp_path / "content" / "works" / "auto-work" / "manuscript.md").write_text(
        '---\ntitle: "Auto Work"\n---\n# Auto\n', encoding="utf-8"
    )
    (tmp_path / "content" / "works" / "auto-work" / "diagram.svg").write_text(
        "<svg></svg>", encoding="utf-8"
    )

    # Catalog
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "books.yaml").write_text(
        '- id: "b1"\n  title: "Book One"\n  url: "https://amzn.example/b1"\n', encoding="utf-8"
    )

    # Standalone page
    (tmp_path / "content" / "pages").mkdir(parents=True)
    (tmp_path / "content" / "pages" / "about.md").write_text(
        '---\ntitle: "About"\n---\nAbout page.\n', encoding="utf-8"
    )

    # Global media
    (tmp_path / "assets" / "images").mkdir(parents=True)
    (tmp_path / "assets" / "images" / "logo.svg").write_text("<svg></svg>", encoding="utf-8")

    cfg = load_site_config(tmp_path)
    content = discover_site_content(cfg, tmp_path, now=datetime(2026, 11, 1, tzinfo=timezone.utc))

    blog = content.blogs["blog"]
    assert [p.title for p in blog.posts] == ["Second", "First"]
    assert blog.posts[0].prev_post.title == "First"
    assert blog.posts[1].next_post.title == "Second"
    assert len(blog.tags_map["SciFi"]) == 2

    assert set(content.minisites.keys()) == {"pinned-work", "auto-work"}
    assert content.minisites["pinned-work"].builder == "dossier"
    assert content.minisites["auto-work"].builder == "standard"
    assert len(content.catalogs["books"]) == 1
    assert [p.slug for p in content.pages] == ["about"]

    dests = {m.rel_dest for m in content.media}
    assert "assets/images/logo.svg" in dests
    assert "works/auto-work/diagram.svg" in dests


def test_frontmatter_error_on_malformed_yaml(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Bad FM"
  domain: "https://example.org"
author:
  name: "Tester"
collections:
  - id: "blog"
    type: "blog"
    title: "Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
""",
        encoding="utf-8",
    )
    blog_dir = tmp_path / "content" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "2026-10-01-broken.md").write_text(
        "---\ntitle: [unclosed\n---\nBody\n", encoding="utf-8"
    )
    cfg = load_site_config(tmp_path)
    with pytest.raises(FrontMatterError, match="Invalid YAML front-matter"):
        discover_site_content(cfg, tmp_path)
