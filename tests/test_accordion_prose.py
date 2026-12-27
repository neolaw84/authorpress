"""Tests for prose :::accordion containers and unified MarkdownEngine features."""

from __future__ import annotations

import pytest
from bs4 import BeautifulSoup

from authorpress.markdown import AccordionSyntaxError, MarkdownEngine


def test_prose_accordion_basic_and_variants() -> None:
    md = (
        "# Chapter 1\n\n"
        ":::accordion[Thinking Process: Attrition Model]"
        '{badge="AGENT_THOUGHT_TRACE" variant="thought" id="trace-1"}\n'
        "Modeling replenishment cycle for *Cold-Chain Coolant*.\n\n"
        "- Burn rate: `5,000 tons/day`\n"
        "- Depletion: **13 days**\n"
        ":::\n"
    )
    engine = MarkdownEngine()
    doc = engine.render(md)
    soup = BeautifulSoup(doc.html, "html.parser")

    details = soup.find("details", id="trace-1")
    assert details is not None
    assert "ap-accordion--thought" in details["class"]
    assert details.get("open") is None

    summary = details.find("summary", class_="ap-accordion__summary")
    assert "Thinking Process: Attrition Model" in summary.get_text()
    badge = summary.find("span", class_="ap-accordion__badge")
    assert badge.get_text(strip=True) == "AGENT_THOUGHT_TRACE"

    body = details.find("div", class_="ap-accordion__body")
    assert body.find("em").get_text() == "Cold-Chain Coolant"
    assert len(body.find_all("li")) == 2
    assert doc.toc[0].id == "chapter-1"
    assert doc.word_count > 10


def test_prose_accordion_nested_and_with_code_inside() -> None:
    md = """
::::accordion[Outer Spoiler]{variant="spoiler" open=true}
Outer text.

:::accordion[Inner Evidence]
```python {title="calc.py"}
def ratio(a: int, b: int) -> float:
    return a / b
```
:::
::::
"""
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")

    outer = soup.find("details", class_="ap-accordion--spoiler")
    assert outer is not None
    assert outer.has_attr("open")
    inner = outer.find("details", class_="ap-accordion--default")
    assert inner is not None
    assert "Inner Evidence" in inner.find("summary").get_text()
    codeblock = inner.find("div", class_="ap-codeblock")
    assert codeblock is not None
    assert codeblock["data-lang"] == "python"


def test_prose_accordion_unclosed_raises_in_strict_mode() -> None:
    md = ":::accordion[Unclosed]\nMissing end fence.\n"
    with pytest.raises(AccordionSyntaxError, match="Unclosed prose accordion 'Unclosed'"):
        MarkdownEngine(strict_accordions=True).render(md)

    # Non-strict mode renders gracefully without crashing
    doc = MarkdownEngine(strict_accordions=False).render(md)
    assert "<details" in doc.html


def test_markdown_engine_toc_deduplication_and_scene_breaks() -> None:
    md = """
## Intro

First section.

***

## Intro

Second section with duplicate title.[^1]

[^1]: Footnote detail.
"""
    doc = MarkdownEngine().render(md)
    assert [t.id for t in doc.toc] == ["intro", "intro-1"]
    assert '<hr class="ap-scene-break">' in doc.html
    assert "Footnote detail." in doc.html
