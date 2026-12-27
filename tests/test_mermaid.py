"""Tests for Mermaid rendering modes (cdn, bundled, disabled), assets, and draft nav safety."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest
from bs4 import BeautifulSoup

from authorpress.audit import audit_site
from authorpress.builders import SiteBuilder


def _create_mermaid_site(root: Path, mermaid_cfg: str, *, base_url: str = "/") -> None:
    root.mkdir(parents=True, exist_ok=True)
    (root / "site.yaml").write_text(
        f"""
site:
  title: "Mermaid Site"
  domain: "https://mermaid.example"
  base_url: "{base_url}"
author:
  name: "Tester"
integrations:
{mermaid_cfg}
collections:
  - id: "blog"
    type: "blog"
    title: "Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
""",
        encoding="utf-8",
    )
    blog = root / "content" / "blog"
    blog.mkdir(parents=True)
    (blog / "2026-10-01-diagram.md").write_text(
        """---
title: "Diagram Post"
date: 2026-10-01
---
:::accordion[Expand Diagram]{open=false}
```mermaid
graph LR
  A --> B
```
:::
""",
        encoding="utf-8",
    )
    (blog / "2026-10-02-plain.md").write_text(
        '---\ntitle: "Plain Post"\ndate: 2026-10-02\n---\nNo diagram here.\n',
        encoding="utf-8",
    )


def test_mermaid_cdn_mode_and_runtime_hooks(tmp_path: Path) -> None:
    _create_mermaid_site(tmp_path, '  mermaid_mode: "cdn"')
    now = datetime(2026, 11, 1, tzinfo=timezone.utc)
    res = SiteBuilder().build(tmp_path, now=now)
    dist = res.dist_dir

    diag_html = (dist / "blog" / "20261001" / "diagram" / "index.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(diag_html, "html.parser")
    init_script = soup.find("script", attrs={"data-mermaid-src": True})
    assert init_script is not None
    assert init_script["src"] == "/_ap/js/mermaid-init.js"
    assert init_script["data-mermaid-mode"] == "cdn"
    assert "cdn.jsdelivr.net" in init_script["data-mermaid-src"]

    # Plain post must not load mermaid-init.js
    plain_html = (dist / "blog" / "20261002" / "plain" / "index.html").read_text(encoding="utf-8")
    assert "mermaid-init.js" not in plain_html

    # Bundled runtime JS files contain theme-change and details toggle hooks
    ap_js = (dist / "_ap" / "js" / "authorpress.js").read_text(encoding="utf-8")
    init_js = (dist / "_ap" / "js" / "mermaid-init.js").read_text(encoding="utf-8")
    assert "ap:theme-change" in ap_js
    assert "ap:theme-change" in init_js
    assert '"toggle"' in init_js
    assert audit_site(dist).passed is True


def test_mermaid_bundled_default_and_custom_paths_no_cdn(tmp_path: Path) -> None:
    site1 = tmp_path / "default-bundle"
    _create_mermaid_site(site1, '  mermaid_mode: "bundled"', base_url="/sub/")
    (site1 / "assets" / "js").mkdir(parents=True)
    (site1 / "assets" / "js" / "mermaid.min.js").write_text(
        "window.mermaid = { initialize() {}, run() {} };", encoding="utf-8"
    )
    now = datetime(2026, 11, 1, tzinfo=timezone.utc)
    res1 = SiteBuilder().build(site1, now=now)
    dist1 = res1.dist_dir
    assert (dist1 / "assets" / "js" / "mermaid.min.js").exists()

    diag1 = (dist1 / "blog" / "20261001" / "diagram" / "index.html").read_text(encoding="utf-8")
    assert "cdn.jsdelivr.net" not in diag1
    soup1 = BeautifulSoup(diag1, "html.parser")
    script1 = soup1.find("script", attrs={"data-mermaid-src": True})
    assert script1 is not None
    assert script1["src"] == "/sub/_ap/js/mermaid-init.js"
    assert script1["data-mermaid-src"] == "/sub/assets/js/mermaid.min.js"
    assert audit_site(dist1, base_url="/sub/").passed is True

    # Custom mermaid_bundle_path
    site2 = tmp_path / "custom-bundle"
    _create_mermaid_site(
        site2,
        '  mermaid_mode: "bundled"\n  mermaid_bundle_path: "vendor/mermaid.esm.min.mjs"',
    )
    (site2 / "vendor").mkdir()
    (site2 / "vendor" / "mermaid.esm.min.mjs").write_text(
        "export default { initialize() {}, run() {} };", encoding="utf-8"
    )
    res2 = SiteBuilder().build(site2, now=now)
    dist2 = res2.dist_dir
    assert (dist2 / "vendor" / "mermaid.esm.min.mjs").exists()
    diag2 = (dist2 / "blog" / "20261001" / "diagram" / "index.html").read_text(encoding="utf-8")
    assert "cdn.jsdelivr.net" not in diag2
    assert 'data-mermaid-src="/vendor/mermaid.esm.min.mjs"' in diag2
    assert audit_site(dist2).passed is True


def test_mermaid_bundled_missing_raises_and_disabled_omits(tmp_path: Path) -> None:
    site_missing = tmp_path / "missing-bundle"
    _create_mermaid_site(site_missing, '  mermaid_mode: "bundled"')
    with pytest.raises(FileNotFoundError, match="mermaid_mode is 'bundled'"):
        SiteBuilder().build(site_missing)

    site_disabled = tmp_path / "disabled"
    _create_mermaid_site(site_disabled, '  mermaid_mode: "disabled"')
    res = SiteBuilder().build(site_disabled, now=datetime(2026, 11, 1, tzinfo=timezone.utc))
    diag = (res.dist_dir / "blog" / "20261001" / "diagram" / "index.html").read_text(
        encoding="utf-8"
    )
    assert "mermaid-init.js" not in diag
    assert "cdn.jsdelivr.net" not in diag


def test_draft_minisite_omitted_from_navigation_and_passes_audit(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Draft Nav Test"
  domain: "https://nav.example"
author:
  name: "Tester"
navigation:
  layout: "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Works"
      children:
        - label: "Secret Work"
          collection: "secret-work"
  sidebar:
    sections:
      - heading: "Works"
        items:
          - collection: "secret-work"
collections:
  - id: "secret-work"
    type: "minisite"
    source_dir: "content/works/secret-work"
    url_prefix: "/works/secret-work/"
""",
        encoding="utf-8",
    )
    ms_dir = tmp_path / "content" / "works" / "secret-work"
    ms_dir.mkdir(parents=True)
    (ms_dir / "index.md").write_text(
        '---\ntitle: "Secret"\npublish_status: "draft"\n---\nDraft work.\n',
        encoding="utf-8",
    )

    res = SiteBuilder().build(tmp_path)
    home_html = (res.dist_dir / "index.html").read_text(encoding="utf-8")
    assert "Secret Work" not in home_html
    assert "/works/secret-work/" not in home_html
    assert audit_site(res.dist_dir).passed is True
