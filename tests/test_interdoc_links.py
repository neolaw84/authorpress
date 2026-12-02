"""Tests for inter-document .md link resolution and subpath base_url rewriting."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from bs4 import BeautifulSoup
from PIL import Image

from authorpress.audit import audit_site
from authorpress.builders import SiteBuilder


def _build_interlinked_site(root: Path, base_url: str = "/") -> Path:
    (root / "assets" / "images").mkdir(parents=True)
    Image.new("RGB", (16, 16), color=(20, 40, 60)).save(
        root / "assets" / "images" / "fig.png", format="PNG"
    )
    (root / "site.yaml").write_text(
        f"""
site:
  title: "Linked Works"
  domain: "https://linked.example"
  base_url: "{base_url}"
author:
  name: "Author"
collections:
  - id: "blog"
    type: "blog"
    title: "Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
  - id: "iron"
    type: "minisite"
    title: "Iron Archive"
    source_dir: "content/works/iron"
    url_prefix: "/works/iron/"
  - id: "ashes"
    type: "serial"
    title: "Ashes"
    source_dir: "content/serials/ashes"
    url_prefix: "/works/ashes/"
""",
        encoding="utf-8",
    )

    blog_dir = root / "content" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "2026-10-01-alpha.md").write_text(
        """---
title: "Alpha Post"
date: 2026-10-01
---
## Deep Section

Read [Beta Post](./2026-10-02-beta.md#notes),
[Iron Archive](../works/iron/index.md#part-1),
[Iron Dir](../works/iron/),
[Ashes Ch 1](../serials/ashes/vol-01/ch-001.md),
[Direct URL](/works/iron/),
[External](https://example.com),
and [Local](#deep-section).

![Diagram](/assets/images/fig.png)
""",
        encoding="utf-8",
    )
    (blog_dir / "2026-10-02-beta.md").write_text(
        """---
title: "Beta Post"
date: 2026-10-02
---
## Notes

Back to [Alpha](./2026-10-01-alpha.md).
""",
        encoding="utf-8",
    )

    ms_dir = root / "content" / "works" / "iron"
    ms_dir.mkdir(parents=True)
    (ms_dir / "index.md").write_text(
        """---
title: "Iron Archive"
---
# Part 1

See [Alpha Post](../../blog/2026-10-01-alpha.md).
""",
        encoding="utf-8",
    )

    ch_dir = root / "content" / "serials" / "ashes" / "vol-01"
    ch_dir.mkdir(parents=True)
    (ch_dir / "volume.yaml").write_text('number: 1\ntitle: "Vol 1"\n', encoding="utf-8")
    (ch_dir / "ch-001.md").write_text(
        """---
number: 1
title: "Opening"
publish_date: 2026-09-01
author_note: "Related essay: [Alpha](../../../blog/2026-10-01-alpha.md)."
---
Link to [Iron Archive](../../../works/iron/index.md).
""",
        encoding="utf-8",
    )
    return root


def test_interdoc_md_links_resolve_and_pass_audit(tmp_path: Path) -> None:
    _build_interlinked_site(tmp_path, base_url="/")
    res = SiteBuilder().build(tmp_path, now=datetime(2026, 11, 1, tzinfo=timezone.utc))
    dist = res.dist_dir

    alpha_html = (dist / "blog" / "20261001" / "alpha" / "index.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(alpha_html, "html.parser")
    hrefs = {a.get_text(strip=True): a["href"] for a in soup.find_all("a")}

    assert hrefs["Beta Post"] == "/blog/20261002/beta/#notes"
    assert hrefs["Iron Archive"] == "/works/iron/#part-1"
    assert hrefs["Iron Dir"] == "/works/iron/"
    assert hrefs["Ashes Ch 1"] == "/works/ashes/vol-01/ch-001/"
    assert hrefs["Direct URL"] == "/works/iron/"
    assert hrefs["External"] == "https://example.com"
    assert hrefs["Local"] == "#deep-section"

    # Serial chapter body & author note links resolved too
    ch1_html = (dist / "works" / "ashes" / "vol-01" / "ch-001" / "index.html").read_text(
        encoding="utf-8"
    )
    assert 'href="/blog/20261001/alpha/"' in ch1_html
    assert 'href="/works/iron/"' in ch1_html

    report = audit_site(dist)
    assert report.passed is True, f"Audit errors: {report.errors}"


def test_interdoc_links_and_images_respect_subpath_base_url(tmp_path: Path) -> None:
    _build_interlinked_site(tmp_path, base_url="/reader/")
    res = SiteBuilder().build(tmp_path, now=datetime(2026, 11, 1, tzinfo=timezone.utc))
    dist = res.dist_dir

    alpha_html = (dist / "blog" / "20261001" / "alpha" / "index.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(alpha_html, "html.parser")
    hrefs = {a.get_text(strip=True): a["href"] for a in soup.find_all("a")}

    assert hrefs["Beta Post"] == "/reader/blog/20261002/beta/#notes"
    assert hrefs["Iron Archive"] == "/reader/works/iron/#part-1"
    assert hrefs["Direct URL"] == "/reader/works/iron/"
    assert hrefs["External"] == "https://example.com"

    img = soup.find("img", alt="Diagram")
    assert img is not None and img["src"] == "/reader/assets/images/fig.png"

    report = audit_site(dist, base_url="/reader/")
    assert report.passed is True, f"Audit errors: {report.errors}"
