"""Pluggable Fence Renderer Registry for code blocks, diagrams, math, and terminal logs."""

from __future__ import annotations

import html
from typing import Protocol

from .code_folding import FenceSpec, parse_fence_info, render_code_block, wrap_in_accordion
from .lexers import TerminalLogLexer


class FenceRenderer(Protocol):
    """Protocol for specialized fenced code block renderers."""

    def render(self, content: str, spec: FenceSpec) -> str:
        """Render the raw code block content into HTML."""


class MermaidFenceRenderer:
    """Renders ```mermaid fences as progressive-enhancement diagram containers."""

    def render(self, content: str, spec: FenceSpec) -> str:
        escaped = html.escape(content.strip())
        inner = (
            f'<div class="ap-mermaid" data-mermaid="true">'
            f'<pre class="mermaid">{escaped}</pre>'
            f"</div>\n"
        )
        if spec.accordion:
            return wrap_in_accordion(
                inner,
                spec.accordion,
                variant=spec.variant or "default",
                badge=spec.badge or "DIAGRAM",
                is_open=spec.open,
            )
        return inner


class MathFenceRenderer:
    """Renders ```math / ```latex fences for KaTeX or clean display fallback."""

    def render(self, content: str, spec: FenceSpec) -> str:
        escaped = html.escape(content.strip())
        inner = f'<div class="ap-math">$$\n{escaped}\n$$</div>\n'
        if spec.accordion:
            return wrap_in_accordion(
                inner,
                spec.accordion,
                variant=spec.variant or "default",
                badge=spec.badge or "MATH",
                is_open=spec.open,
            )
        return inner


class TerminalLogFenceRenderer:
    """Renders ```terminal / ```syslog fences using TerminalLogLexer + code folding."""

    def __init__(self) -> None:
        self._lexer = TerminalLogLexer(stripnl=False)

    def render(self, content: str, spec: FenceSpec) -> str:
        return render_code_block(content, spec, lexer=self._lexer)


class PygmentsFenceRenderer:
    """Universal Pygments syntax highlighter + code folding renderer."""

    def render(self, content: str, spec: FenceSpec) -> str:
        return render_code_block(content, spec)


FENCE_RENDERERS: dict[str, FenceRenderer] = {
    "mermaid": MermaidFenceRenderer(),
    "math": MathFenceRenderer(),
    "latex": MathFenceRenderer(),
    "terminal": TerminalLogFenceRenderer(),
    "syslog": TerminalLogFenceRenderer(),
    "*": PygmentsFenceRenderer(),
}


def register_fence_renderer(language: str, renderer: FenceRenderer) -> None:
    """Register a custom fence renderer for a language identifier."""
    FENCE_RENDERERS[language.strip().lower()] = renderer


def dispatch_fence(content: str, info: str) -> str:
    """Parse fence info and dispatch rendering to the registered fence renderer."""
    spec = parse_fence_info(info)
    renderer = FENCE_RENDERERS.get(spec.lang, FENCE_RENDERERS["*"])
    return renderer.render(content, spec)
