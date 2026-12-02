"""Tests for Pygments highlighting, terminal lexer, mermaid, math, and fence registry."""

from __future__ import annotations

from bs4 import BeautifulSoup

from authorpress.markdown import MarkdownEngine, register_fence_renderer
from authorpress.markdown.code_folding import FenceSpec


def test_terminal_log_lexer_highlights_timestamps_levels_and_subsystems() -> None:
    md = """
```terminal
2035-10-22 08:35:16 WARN BATTLE-SCRIBE_CORE: CORE INTERRUPT | QTY: 500
2035-10-22 08:36:10 CRITICAL LOGI-MIND: COST: $14.50 USD (+11,000%)
```
"""
    doc = MarkdownEngine().render(md)
    assert 'data-lang="terminal"' in doc.html
    assert "BATTLE-SCRIBE_CORE" in doc.html
    # Pygments span classes present
    assert '<span class="cs">2035-10-22 08:35:16</span>' in doc.html
    assert '<span class="gd">WARN</span>' in doc.html
    assert '<span class="gr">CRITICAL</span>' in doc.html
    assert '<span class="nn">BATTLE-SCRIBE_CORE</span>' in doc.html


def test_mermaid_and_math_fences_and_accordion_wrapping() -> None:
    md = """
```mermaid {accordion="System Architecture Diagram"}
graph LR
  A[Start] --> B[End]
```

```math {accordion="Heat Flux Equation" open=true}
Q = U \\cdot A \\cdot \\Delta T
```
"""
    doc = MarkdownEngine().render(md)
    assert doc.has_mermaid is True
    assert doc.has_math is True
    soup = BeautifulSoup(doc.html, "html.parser")
    assert soup.find("div", class_="ap-mermaid") is not None
    assert soup.find("div", class_="ap-math") is not None
    assert len(soup.find_all("details", class_="ap-accordion")) == 2


def test_unrecognized_language_falls_back_gracefully() -> None:
    md = """
```nonexistentlang999
hello world
```
"""
    doc = MarkdownEngine().render(md)
    assert 'data-lang="nonexistentlang999"' in doc.html
    assert "hello world" in doc.html


def test_custom_fence_renderer_registration() -> None:
    class CalloutFence:
        def render(self, content: str, spec: FenceSpec) -> str:
            return f'<aside class="custom-callout">{content.strip()}</aside>\n'

    register_fence_renderer("callout-custom", CalloutFence())
    doc = MarkdownEngine().render("```callout-custom\nWatch the cold chain.\n```\n")
    assert '<aside class="custom-callout">Watch the cold chain.</aside>' in doc.html
