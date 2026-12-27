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
        '---\ntitle: "Draft"\ndate: 2026-10-09\npublish_status: "draft"\n---\nHidden\n',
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


def test_legacy_draft_key_rejected_loudly(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Legacy Draft Test"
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
    (blog_dir / "2026-10-01-legacy.md").write_text(
        '---\ntitle: "Legacy"\ndate: 2026-10-01\ndraft: true\n---\nBody\n',
        encoding="utf-8",
    )
    cfg = load_site_config(tmp_path)
    with pytest.raises(FrontMatterError, match="removed"):
        discover_site_content(cfg, tmp_path)


def test_underscore_ignore_future_posts_and_autodiscover_warning(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Safety Test"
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
  - id: "serial"
    type: "serial"
    title: "Serial"
    source_dir: "content/serials/s1"
    url_prefix: "/works/s1/"
  - id: "draft-serial"
    type: "serial"
    title: "Draft Serial"
    source_dir: "content/serials/s2"
    url_prefix: "/works/s2/"
""",
        encoding="utf-8",
    )

    # Blog: 1 published, 1 underscore-ignored, 1 future-dated
    blog_dir = tmp_path / "content" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "2026-10-01-live.md").write_text(
        '---\ntitle: "Live"\ndate: 2026-10-01\n---\nLive body.\n', encoding="utf-8"
    )
    (blog_dir / "_scratch.md").write_text(
        '---\ntitle: "Scratch"\ndate: 2026-10-01\n---\nNever published.\n', encoding="utf-8"
    )
    (blog_dir / "2026-12-01-future.md").write_text(
        '---\ntitle: "Future"\ndate: 2026-12-01\n---\nScheduled.\n', encoding="utf-8"
    )

    # Works: 1 valid, 1 underscore-ignored, 1 incomplete folder (warns instead of crashing)
    (tmp_path / "content" / "works" / "ready-work").mkdir(parents=True)
    (tmp_path / "content" / "works" / "ready-work" / "index.md").write_text(
        '---\ntitle: "Ready"\n---\nReady.\n', encoding="utf-8"
    )
    (tmp_path / "content" / "works" / "_wip-work").mkdir(parents=True)
    (tmp_path / "content" / "works" / "_wip-work" / "index.md").write_text(
        '---\ntitle: "WIP"\n---\nShould be ignored.\n', encoding="utf-8"
    )
    (tmp_path / "content" / "works" / "notes-only").mkdir(parents=True)
    (tmp_path / "content" / "works" / "notes-only" / "outline.md").write_text(
        "Just notes.\n", encoding="utf-8"
    )

    # Serial s1: vol-01 published, vol-02 volume.yaml publish_status=draft, _vol-00 ignored
    s1 = tmp_path / "content" / "serials" / "s1"
    (s1 / "vol-01").mkdir(parents=True)
    (s1 / "vol-01" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Ch 1"\n---\nText.\n', encoding="utf-8"
    )
    (s1 / "vol-01" / "_ch-scratch.md").write_text(
        '---\nnumber: 2\ntitle: "Scratch"\n---\nText.\n', encoding="utf-8"
    )
    (s1 / "vol-02").mkdir(parents=True)
    (s1 / "vol-02" / "volume.yaml").write_text(
        'number: 2\ntitle: "Vol 2"\npublish_status: "draft"\n', encoding="utf-8"
    )
    (s1 / "vol-02" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Vol 2 Ch 1"\n---\nHidden.\n', encoding="utf-8"
    )
    (s1 / "_vol-00").mkdir(parents=True)
    (s1 / "_vol-00" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Ignored Vol"\n---\nHidden.\n', encoding="utf-8"
    )

    # Serial s2: whole serial gated via publish_status: draft
    s2 = tmp_path / "content" / "serials" / "s2"
    (s2 / "vol-01").mkdir(parents=True)
    (s2 / "serial.yaml").write_text('title: "S2"\npublish_status: "draft"\n', encoding="utf-8")
    (s2 / "vol-01" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Hidden"\n---\nHidden.\n', encoding="utf-8"
    )

    # Pages & media with underscore prefix
    (tmp_path / "content" / "pages").mkdir(parents=True)
    (tmp_path / "content" / "pages" / "_secret.md").write_text(
        '---\ntitle: "Secret"\n---\nHidden.\n', encoding="utf-8"
    )
    (tmp_path / "assets" / "images").mkdir(parents=True)
    (tmp_path / "assets" / "images" / "_temp.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "assets" / "images" / "ok.svg").write_text("<svg/>", encoding="utf-8")

    cfg = load_site_config(tmp_path)
    now = datetime(2026, 11, 1, tzinfo=timezone.utc)
    content = discover_site_content(cfg, tmp_path, now=now)

    assert [p.title for p in content.blogs["blog"].posts] == ["Live"]
    assert "content/blog/2026-12-01-future.md" in content.skipped_future
    assert set(content.minisites.keys()) == {"ready-work"}
    assert len(content.warnings) == 1
    assert "notes-only" in content.warnings[0]
    assert "serial" in content.serials
    assert len(content.serials["serial"].volumes) == 1
    assert len(content.serials["serial"].timeline) == 1
    assert "draft-serial" not in content.serials
    assert content.pages == []
    assert [m.rel_dest for m in content.media] == ["assets/images/ok.svg"]

    # include_future=True unlocks the future blog post
    content_future = discover_site_content(cfg, tmp_path, now=now, include_future=True)
    assert [p.title for p in content_future.blogs["blog"].posts] == ["Future", "Live"]


def test_explicit_minisite_missing_file_still_raises(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Explicit Missing"
  domain: "https://example.org"
author:
  name: "Tester"
collections:
  - id: "broken-ms"
    type: "minisite"
    source_dir: "content/works/broken-ms"
    url_prefix: "/works/broken-ms/"
""",
        encoding="utf-8",
    )
    (tmp_path / "content" / "works" / "broken-ms").mkdir(parents=True)
    cfg = load_site_config(tmp_path)
    with pytest.raises(FileNotFoundError):
        discover_site_content(cfg, tmp_path)


def test_collection_level_publish_status_draft_gates_all_collection_types(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Collection Gate Test"
  domain: "https://example.org"
author:
  name: "Tester"
auto_discover_minisites: "content/works"
navigation:
  layout: "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Hidden Blog"
      collection: "hidden-blog"
    - label: "Hidden Work"
      collection: "hidden-work"
  sidebar:
    sections:
      - heading: "Hidden"
        items:
          - collection: "hidden-serial"
collections:
  - id: "hidden-blog"
    type: "blog"
    title: "Hidden Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
    publish_status: "draft"
  - id: "hidden-work"
    type: "minisite"
    source_dir: "content/works/hidden-work"
    url_prefix: "/works/hidden-work/"
    publish_status: "draft"
  - id: "hidden-serial"
    type: "serial"
    title: "Hidden Serial"
    source_dir: "content/serials/s1"
    url_prefix: "/works/s1/"
    publish_status: "draft"
  - id: "hidden-books"
    type: "catalog"
    source_file: "data/books.yaml"
    publish_status: "draft"
""",
        encoding="utf-8",
    )
    (tmp_path / "content" / "blog").mkdir(parents=True)
    (tmp_path / "content" / "blog" / "2026-10-01-a.md").write_text(
        '---\ntitle: "A"\ndate: 2026-10-01\n---\nBody\n', encoding="utf-8"
    )
    # Explicit draft minisite under auto_discover_minisites must NOT be auto-discovered
    (tmp_path / "content" / "works" / "hidden-work").mkdir(parents=True)
    (tmp_path / "content" / "works" / "hidden-work" / "index.md").write_text(
        '---\ntitle: "Hidden Work"\n---\nBody\n', encoding="utf-8"
    )
    (tmp_path / "content" / "serials" / "s1" / "vol-01").mkdir(parents=True)
    (tmp_path / "content" / "serials" / "s1" / "vol-01" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Ch 1"\n---\nBody\n', encoding="utf-8"
    )
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "books.yaml").write_text(
        '- id: "b1"\n  title: "Book"\n  url: "https://amzn.example/b1"\n', encoding="utf-8"
    )

    cfg = load_site_config(tmp_path)
    content = discover_site_content(cfg, tmp_path)
    assert content.blogs == {}
    assert content.minisites == {}
    assert content.serials == {}
    assert content.catalogs == {}
    assert len(content.skipped_drafts) == 4
