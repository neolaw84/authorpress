"""Tests for DossierBuilder archetype and author-local custom builder plugins."""

from __future__ import annotations

from pathlib import Path

from bs4 import BeautifulSoup

from authorpress.builders import BUILDER_REGISTRY, SiteBuilder


def test_dossier_builder_external_css_and_accordions(tmp_path: Path) -> None:
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Dossier Author"
  domain: "https://dossier.example"
author:
  name: "K. V. Meridian"
collections:
  - id: "incident-dossier"
    type: "minisite"
    source_dir: "content/works/incident-dossier"
    url_prefix: "/works/incident-dossier/"
    builder: "dossier"
""",
        encoding="utf-8",
    )
    work_dir = tmp_path / "content" / "works" / "incident-dossier"
    work_dir.mkdir(parents=True)
    (work_dir / "index.md").write_text(
        """---
title: "The Relay Incident"
subtitle: "Found-Footage Dossier"
stamp: "DECLASSIFIED"
dossier_ref: "SECTOR 7 // COLD-CHAIN ARCHIVE"
dossier_footer: "ARCHIVAL EDITION"
---

# Appendix 0: Internal Memo

:::accordion[Redacted Risk Analysis]{variant="thought" badge="MEMO"}
Semantic bridging risk is **critical**.
:::

# Appendix 7: Personal Terminal Log

```terminal {title="NODE 44-ALPHA"}
COMMAND: @Agent_Alpha Run supply projection.
>>> accordion: Thinking Process: Depletion Model {badge="AGENT_THOUGHT_TRACE"}
Current Burn Rate: 5,000 tons/day.
Estimated Depletion: 13 days.
<<< accordion
RESULT: CRITICAL SHORTAGE IMMINENT
```
""",
        encoding="utf-8",
    )

    res = SiteBuilder().build(tmp_path)
    out_html = res.dist_dir / "works" / "incident-dossier" / "index.html"
    assert out_html.exists()
    soup = BeautifulSoup(out_html.read_text(encoding="utf-8"), "html.parser")

    # Zero inline <style> or style=""
    assert soup.find("style") is None
    assert not soup.find_all(attrs={"style": True})

    # Links external dossier.css
    links = [lnk.get("href", "") for lnk in soup.find_all("link", rel="stylesheet")]
    assert any("css/archetypes/dossier.css" in href for href in links)

    # Renders both segmented document cards and both accordions
    sections = soup.find_all("section", class_="ap-dossier-section")
    assert len(sections) == 2
    assert soup.find("span", class_="ap-dossier-stamp").get_text() == "DECLASSIFIED"
    assert soup.find("details", class_="ap-accordion--thought") is not None
    assert soup.find("details", class_="ap-code-fold") is not None

    # Delta rebuild skips dossier cleanly
    res2 = SiteBuilder().build(tmp_path)
    assert "works/incident-dossier/index.html" in res2.report.skipped


def test_author_local_custom_builder_plugin_loading(tmp_path: Path) -> None:
    (tmp_path / "plugins").mkdir()
    (tmp_path / "plugins" / "letter_builder.py").write_text(
        """
from authorpress.builders import BaseBuilder, register_builder
from authorpress.delta import write_if_changed

class LetterBuilder(BaseBuilder):
    def build(self, work, ctx):
        rel = ctx.url_to_rel_output(work.url)
        rendered = ctx.markdown.render(work.body_md)
        html = (
            "<!DOCTYPE html><html><body>"
            f"<main class='letter'>{rendered.html}</main></body></html>"
        )
        write_if_changed(ctx.dist_dir / rel, html, dist_dir=ctx.dist_dir, report=ctx.report)
        ctx.planner.active_outputs.add(rel)

register_builder("letter", LetterBuilder)
""",
        encoding="utf-8",
    )
    (tmp_path / "site.yaml").write_text(
        """
site:
  title: "Plugin Test"
  domain: "https://plugin.example"
author:
  name: "Tester"
plugins:
  - "plugins/letter_builder.py"
collections:
  - id: "epistle"
    type: "minisite"
    source_dir: "content/works/epistle"
    url_prefix: "/works/epistle/"
    builder: "letter"
""",
        encoding="utf-8",
    )
    (tmp_path / "content" / "works" / "epistle").mkdir(parents=True)
    (tmp_path / "content" / "works" / "epistle" / "index.md").write_text(
        '---\ntitle: "Dear Reader"\n---\nWarm regards.\n', encoding="utf-8"
    )

    try:
        res = SiteBuilder().build(tmp_path)
        out = (res.dist_dir / "works" / "epistle" / "index.html").read_text(encoding="utf-8")
        assert "<main class='letter'>" in out
        assert "Warm regards." in out
    finally:
        BUILDER_REGISTRY.pop("letter", None)
