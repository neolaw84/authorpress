"""Unified MarkdownEngine combining markdown-it-py, Pygments, and Accordions."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from markdown_it import MarkdownIt
from mdit_py_plugins.attrs import attrs_plugin
from mdit_py_plugins.deflist import deflist_plugin
from mdit_py_plugins.footnote import footnote_plugin

from .accordion import accordion_plugin
from .fences import dispatch_fence


@dataclass(slots=True)
class TocItem:
    """Single heading entry extracted for Table of Contents navigation."""

    level: int
    id: str
    text: str


@dataclass(slots=True)
class RenderedDocument:
    """Output of compiling a Markdown manuscript."""

    html: str
    toc: list[TocItem] = field(default_factory=list)
    word_count: int = 0
    reading_minutes: int = 1
    has_mermaid: bool = False
    has_math: bool = False


def slugify_heading(text: str) -> str:
    """Convert heading text into a deterministic URL-safe anchor slug."""
    slug = re.sub(r"[^\w\s-]", "", text.lower()).strip()
    slug = re.sub(r"[\s_]+", "-", slug)
    return slug or "section"


class MarkdownEngine:
    """Stateless-per-render unified Markdown compiler for blogs, mini-sites, and serials."""

    def __init__(self, *, strict_accordions: bool = True, typographer: bool = True) -> None:
        self._md = (
            MarkdownIt("commonmark", {"typographer": typographer, "html": True, "linkify": False})
            .enable(["table", "strikethrough"])
            .use(footnote_plugin)
            .use(deflist_plugin)
            .use(attrs_plugin)
            .use(accordion_plugin, strict=strict_accordions)
        )
        self._install_rules()

    def _install_rules(self) -> None:
        # 1. Custom fenced code block dispatcher (Pygments + code folding + mermaid + terminal)
        def _fence_rule(
            renderer: Any, tokens: Any, idx: int, options: Any, env: dict
        ) -> str:
            token = tokens[idx]
            rendered = dispatch_fence(token.content, token.info or "")
            if 'data-mermaid="true"' in rendered:
                env["has_mermaid"] = True
            if 'class="ap-math"' in rendered:
                env["has_math"] = True
            return rendered

        self._md.add_render_rule("fence", _fence_rule)

        # 2. Scene break styling on <hr>
        def _hr_rule(
            renderer: Any, tokens: Any, idx: int, options: Any, env: dict
        ) -> str:
            return '<hr class="ap-scene-break">\n'

        self._md.add_render_rule("hr", _hr_rule)

        # 3. Deterministic heading IDs and TOC collection
        default_heading_open = self._md.renderer.rules.get("heading_open")

        def _heading_open(
            renderer: Any, tokens: Any, idx: int, options: Any, env: dict
        ) -> str:
            token = tokens[idx]
            level = int(token.tag[1])
            inline_token = tokens[idx + 1] if idx + 1 < len(tokens) else None
            heading_text = inline_token.content.strip() if inline_token else ""

            existing_id = token.attrGet("id")
            used_ids: dict[str, int] = env.setdefault("used_heading_ids", {})
            if existing_id:
                anchor_id = str(existing_id)
            else:
                base = slugify_heading(heading_text)
                count = used_ids.get(base, 0)
                used_ids[base] = count + 1
                anchor_id = base if count == 0 else f"{base}-{count}"
                token.attrSet("id", anchor_id)

            if level in (1, 2, 3) and heading_text:
                env.setdefault("toc", []).append(
                    TocItem(level=level, id=anchor_id, text=heading_text)
                )

            if default_heading_open:
                return default_heading_open(tokens, idx, options, env)
            return renderer.renderToken(tokens, idx, options, env)

        self._md.add_render_rule("heading_open", _heading_open)

    def render(self, markdown_text: str) -> RenderedDocument:
        """Render Markdown text into HTML + TOC + reading stats."""
        env: dict[str, Any] = {}
        html_out = self._md.render(markdown_text, env)
        words = len(re.findall(r"\b\w+\b", markdown_text))
        reading_minutes = max(1, round(words / 200)) if words else 1
        return RenderedDocument(
            html=html_out,
            toc=env.get("toc", []),
            word_count=words,
            reading_minutes=reading_minutes,
            has_mermaid=bool(env.get("has_mermaid", False)),
            has_math=bool(env.get("has_math", False)),
        )
