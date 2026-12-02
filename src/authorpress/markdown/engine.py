"""Unified MarkdownEngine combining markdown-it-py, Pygments, and Accordions."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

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


_EXTERNAL_SCHEMES = ("http://", "https://", "//", "mailto:", "tel:", "javascript:", "data:")


class MarkdownEngine:
    """Stateless-per-render unified Markdown compiler for blogs, mini-sites, and serials."""

    def __init__(
        self,
        *,
        strict_accordions: bool = True,
        typographer: bool = True,
        link_map: dict[Path, str] | None = None,
        site_root: Path | None = None,
        base_url: str = "/",
    ) -> None:
        self._link_map: dict[Path, str] = {
            p.resolve(): url for p, url in (link_map or {}).items()
        }
        self._site_root = site_root.resolve() if site_root else None
        self._base_url = base_url or "/"
        self._md = (
            MarkdownIt("commonmark", {"typographer": typographer, "html": True, "linkify": False})
            .enable(["table", "strikethrough"])
            .use(footnote_plugin)
            .use(deflist_plugin)
            .use(attrs_plugin)
            .use(accordion_plugin, strict=strict_accordions)
        )
        self._install_rules()

    def _rewrite_href(self, raw_href: str, source_path: Path | None) -> str:
        href = raw_href.strip()
        if not href or href.startswith("#") or href.startswith(_EXTERNAL_SCHEMES):
            return raw_href

        parsed = urlsplit(href)
        path_part = parsed.path
        suffix = ""
        if parsed.query:
            suffix += f"?{parsed.query}"
        if parsed.fragment:
            suffix += f"#{parsed.fragment}"

        # 1. Resolve source-file links (.md or content directory) against link_map
        if path_part and self._link_map:
            candidate: Path | None = None
            if not path_part.startswith("/") and source_path is not None:
                candidate = (source_path.parent / path_part).resolve()
            elif path_part.startswith("/") and self._site_root is not None:
                candidate = (self._site_root / path_part.lstrip("/")).resolve()
            if candidate is not None and candidate in self._link_map:
                return self._link_map[candidate] + suffix

        # 2. Prefix site-root-relative paths with non-root site.base_url
        if path_part.startswith("/") and self._base_url != "/":
            prefix = self._base_url.rstrip("/")
            if not (path_part == prefix or path_part.startswith(prefix + "/")):
                return f"{prefix}{path_part}{suffix}"

        return raw_href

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

        # 4. Inter-document .md link resolution & non-root base_url rewriting
        default_link_open = self._md.renderer.rules.get("link_open")

        def _link_open(
            renderer: Any, tokens: Any, idx: int, options: Any, env: dict
        ) -> str:
            token = tokens[idx]
            href = token.attrGet("href")
            if isinstance(href, str):
                rewritten = self._rewrite_href(href, env.get("source_path"))
                if rewritten != href:
                    token.attrSet("href", rewritten)
            if default_link_open:
                return default_link_open(tokens, idx, options, env)
            return renderer.renderToken(tokens, idx, options, env)

        self._md.add_render_rule("link_open", _link_open)

        default_image = self._md.renderer.rules.get("image")

        def _image_rule(
            renderer: Any, tokens: Any, idx: int, options: Any, env: dict
        ) -> str:
            token = tokens[idx]
            src = token.attrGet("src")
            if isinstance(src, str):
                rewritten = self._rewrite_href(src, env.get("source_path"))
                if rewritten != src:
                    token.attrSet("src", rewritten)
            if default_image:
                return default_image(tokens, idx, options, env)
            return renderer.renderToken(tokens, idx, options, env)

        self._md.add_render_rule("image", _image_rule)

    def render(self, markdown_text: str, *, source_path: Path | None = None) -> RenderedDocument:
        """Render Markdown text into HTML + TOC + reading stats."""
        env: dict[str, Any] = {}
        if source_path is not None:
            env["source_path"] = source_path.resolve()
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
