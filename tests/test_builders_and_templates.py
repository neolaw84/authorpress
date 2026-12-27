"""Integration tests for CSS separation, Jinja2 templates, builders, and delta builds."""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

from bs4 import BeautifulSoup
from PIL import Image

from authorpress.builders import SiteBuilder


def _create_sample_site(root: Path) -> None:
    (root / "assets" / "images").mkdir(parents=True)
    Image.new("RGB", (24, 24), color=(50, 100, 150)).save(
        root / "assets" / "images" / "cover.png", format="PNG"
    )
    (root / "assets" / "css").mkdir(parents=True)
    (root / "assets" / "css" / "custom.css").write_text(
        "@layer custom { :root { --ap-accent: #e08a2e; } }\n", encoding="utf-8"
    )

    (root / "site.yaml").write_text(
        """
site:
  title: "K. V. Meridian"
  domain: "https://kvmeridian.org"
  storage_prefix: "kvm_"
author:
  name: "K. V. Meridian"
  tagline: "Systems Essays & Serials"
  bio: "Writing under a pseudonym."
  copyright: "2026 K. V. Meridian"
integrations:
  google_fonts_url: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap"
  mermaid_mode: "cdn"
  adsense_client_id: "ca-pub-99999999"
  ads_txt: "google.com, pub-99999999, DIRECT, f08c47fec0942fa0"
theme:
  preset: "slate-amber"
  default_mode: "dark"
  custom_css: ["assets/css/custom.css"]
navigation:
  layout: "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Articles"
      collection: "articles"
    - label: "Mini-Sites"
      children:
        - label: "The Iron Archive"
          collection: "iron-archive"
  sidebar:
    show_on: ["home", "blog", "archive"]
    sections:
      - heading: "Blogs"
        items:
          - collection: "articles"
          - collection: "stories"
      - heading: "Serials"
        items:
          - collection: "ashes"
            show_serial_anchors: true
collections:
  - id: "articles"
    type: "blog"
    title: "Articles"
    source_dir: "content/articles"
    url_prefix: "/articles/"
    posts_per_page: 2
    rss: true
  - id: "stories"
    type: "blog"
    title: "Short Stories"
    source_dir: "content/stories"
    url_prefix: "/stories/"
    rss: true
  - id: "ashes"
    type: "serial"
    title: "Ashes of Meridian"
    source_dir: "content/serials/ashes"
    url_prefix: "/works/ashes/"
    status: "ongoing"
    schedule: "Tue & Fri"
    rss: true
  - id: "iron-archive"
    type: "minisite"
    title: "The Iron Archive"
    source_dir: "content/works/iron-archive"
    url_prefix: "/works/iron-archive/"
  - id: "books"
    type: "catalog"
    source_file: "data/books.yaml"
homepage:
  sections:
    - type: "hero"
      headline: "Resilient Systems Fiction"
      lead: "Independent publishing."
    - type: "serial_spotlight"
      collection: "ashes"
    - type: "works_grid"
      title: "Mini-Sites"
      collections: ["iron-archive"]
    - type: "catalog_grid"
      title: "Commercial Editions"
      collection: "books"
    - type: "recent_posts"
      collection: "articles"
      limit: 2
    - type: "about"
""",
        encoding="utf-8",
    )

    # Blog 1: 3 posts so pagination creates 2 archive pages
    (root / "content" / "articles").mkdir(parents=True)
    for i in range(1, 4):
        (root / "content" / "articles" / f"2026-10-0{i}-post-{i}.md").write_text(
            f"""---
title: "Article {i}"
date: 2026-10-0{i}
type: "Essay"
tags: ["Systems", "Cold Chain"]
summary: "Summary for article {i}"
---
## Section {i}

```python {{linenos=true}}
# >>> accordion: Constants
K = {i}
# <<< accordion
print(K)
```
""",
            encoding="utf-8",
        )

    # Blog 2: Mermaid + Prose Accordion
    (root / "content" / "stories").mkdir(parents=True)
    (root / "content" / "stories" / "2026-10-10-signal.md").write_text(
        """---
title: "The Signal"
date: 2026-10-10
type: "Short Story"
tags: ["Fiction"]
summary: "A short signal story."
---
:::accordion[Declassified Note]{variant="thought" badge="MEMO"}
Hidden note inside story.
:::

```mermaid
graph LR
  A --> B
```
""",
        encoding="utf-8",
    )

    # Serial with 2 volumes
    s_dir = root / "content" / "serials" / "ashes"
    (s_dir / "vol-01").mkdir(parents=True)
    (s_dir / "vol-01" / "volume.yaml").write_text(
        'number: 1\ntitle: "Book I"\n', encoding="utf-8"
    )
    (s_dir / "vol-01" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Dawn"\npublish_date: 2026-09-01\n---\nCh 1 prose.\n',
        encoding="utf-8",
    )
    (s_dir / "vol-02").mkdir(parents=True)
    (s_dir / "vol-02" / "volume.yaml").write_text(
        'number: 2\ntitle: "Book II"\n', encoding="utf-8"
    )
    (s_dir / "vol-02" / "ch-001.md").write_text(
        '---\nnumber: 1\ntitle: "Noon"\npublish_date: 2026-10-01\n'
        'author_note: "Hello!"\n---\nCh 2 prose.\n',
        encoding="utf-8",
    )

    # Mini-site
    ms_dir = root / "content" / "works" / "iron-archive"
    ms_dir.mkdir(parents=True)
    (ms_dir / "index.md").write_text(
        """---
title: "The Iron Archive"
subtitle: "Standalone Novella"
excerpt_html: "<p>Opening excerpt.</p>"
---
# Part 1

Opening scene.

## Subsection

Details.
""",
        encoding="utf-8",
    )

    # Catalog
    (root / "data").mkdir()
    (root / "data" / "books.yaml").write_text(
        """
- id: "broken-arrow"
  title: "The Broken Arrow"
  url: "https://amzn.example/ba"
  cover_type: "image"
  cover_image: "assets/images/cover.png"
  excerpt_html: "<p>Sample chapter.</p>"
""",
        encoding="utf-8",
    )

    # Standalone page
    (root / "content" / "pages").mkdir(parents=True)
    (root / "content" / "pages" / "colophon.md").write_text(
        '---\ntitle: "Colophon"\n---\nBuilt cleanly.\n', encoding="utf-8"
    )


def test_full_build_zero_inline_css_and_valid_outputs(tmp_path: Path) -> None:
    _create_sample_site(tmp_path)
    changed_json = tmp_path / "changed.json"
    now = datetime(2026, 11, 1, tzinfo=timezone.utc)
    res = SiteBuilder().build(tmp_path, now=now, emit_changed_urls=changed_json)

    dist = res.dist_dir
    assert (dist / "_ap" / "css" / "authorpress.css").exists()
    assert (dist / "_ap" / "js" / "authorpress.js").exists()
    assert (dist / "ads.txt").exists()
    assert (dist / "robots.txt").exists()

    # Every HTML file must have ZERO <style> tags and ZERO style="" attributes
    html_files = list(dist.rglob("*.html"))
    assert len(html_files) >= 12
    for html_file in html_files:
        soup = BeautifulSoup(html_file.read_text(encoding="utf-8"), "html.parser")
        assert soup.find("style") is None, f"Found forbidden <style> tag in {html_file}"
        for tag in soup.find_all(attrs={"style": True}):
            raise AssertionError(f"Found forbidden inline style on {tag.name} in {html_file}")

    # Homepage checks: 3 serial anchors + AdSense + Google Fonts + modal excerpt
    home_soup = BeautifulSoup((dist / "index.html").read_text(encoding="utf-8"), "html.parser")
    assert home_soup.find("a", attrs={"data-anchor": "entry"}) is not None
    assert home_soup.find("a", attrs={"data-anchor": "current-volume"}) is not None
    assert home_soup.find("a", attrs={"data-anchor": "latest"}) is not None
    assert "pagead2.googlesyndication.com" in str(home_soup)
    assert "fonts.googleapis.com" in str(home_soup)
    assert home_soup.find("aside", id="ap-sidebar") is not None

    # Serial volume transition banner on Vol 2 Ch 1
    v2_ch1 = (dist / "works" / "ashes" / "vol-02" / "ch-001" / "index.html").read_text(
        encoding="utf-8"
    )
    assert "Beginning Book II" in v2_ch1
    assert "Author's Note" in v2_ch1

    # Valid XML feeds & sitemap
    for xml_path in [
        dist / "sitemap.xml",
        dist / "articles" / "feed.xml",
        dist / "stories" / "feed.xml",
        dist / "works" / "ashes" / "feed.xml",
    ]:
        ET.fromstring(xml_path.read_text(encoding="utf-8"))

    # Delta rebuild with no changes skips images & HTML
    cover_mtime = (dist / "assets" / "images" / "cover.png").stat().st_mtime_ns
    res2 = SiteBuilder().build(tmp_path, now=now, emit_changed_urls=changed_json)
    assert (dist / "assets" / "images" / "cover.png").stat().st_mtime_ns == cover_mtime
    payload = json.loads(changed_json.read_text(encoding="utf-8"))
    assert payload["added"] == []
    assert payload["modified"] == []
    assert len(res2.report.skipped) >= 12


def test_theme_css_mode_replace_omits_builtin_stylesheets(tmp_path: Path) -> None:
    (tmp_path / "assets" / "css").mkdir(parents=True)
    (tmp_path / "assets" / "css" / "custom.css").write_text(
        "body { background: #111; color: #eee; }\n", encoding="utf-8"
    )
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Replace CSS Author"
  domain: "https://replace.example"
author:
  name: "Author"
theme:
  preset: "slate-amber"
  css_mode: "replace"
  custom_css: ["assets/css/custom.css"]
""",
        encoding="utf-8",
    )
    (tmp_path / "content" / "pages").mkdir(parents=True)
    (tmp_path / "content" / "pages" / "about.md").write_text(
        '---\ntitle: "About"\n---\nHello world.\n', encoding="utf-8"
    )

    res = SiteBuilder().build(tmp_path)
    html_text = (res.dist_dir / "index.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(html_text, "html.parser")
    hrefs = [lnk.get("href", "") for lnk in soup.find_all("link", rel="stylesheet")]

    assert not any("authorpress.css" in h for h in hrefs)
    assert not any("themes/slate-amber.css" in h for h in hrefs)
    assert any("assets/css/custom.css" in h for h in hrefs)
    assert soup.find("style") is None
    assert not soup.find_all(attrs={"style": True})
