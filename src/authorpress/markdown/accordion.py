"""Prose accordion container plugin (`:::accordion[Title]{...}`) for markdown-it-py."""

from __future__ import annotations

import html
import re
from collections.abc import Sequence

from markdown_it import MarkdownIt
from markdown_it.renderer import RendererHTML
from markdown_it.rules_block import StateBlock
from markdown_it.token import Token

from .code_folding import AccordionSyntaxError, parse_attr_string

_OPEN_RE = re.compile(
    r"^\s*accordion(?:\[(?P<title>[^\]]*)\])?(?:\{(?P<attrs>[^}]*)\})?\s*$"
)


def accordion_plugin(md: MarkdownIt, *, strict: bool = True) -> None:
    """Register nestable `:::accordion[Title]{...}` block containers on a MarkdownIt instance."""

    def _accordion_rule(
        state: StateBlock, start_line: int, end_line: int, silent: bool
    ) -> bool:
        pos = state.bMarks[start_line] + state.tShift[start_line]
        maximum = state.eMarks[start_line]

        if state.sCount[start_line] - state.blkIndent >= 4:
            return False

        src = state.src
        if pos >= maximum or src[pos] != ":":
            return False

        # Count opening colons (must be >= 3)
        marker_end = pos
        while marker_end < maximum and src[marker_end] == ":":
            marker_end += 1
        marker_len = marker_end - pos
        if marker_len < 3:
            return False

        params = src[marker_end:maximum]
        match = _OPEN_RE.match(params)
        if not match:
            return False

        if silent:
            return True

        title = (match.group("title") or "Details").strip()
        attrs_raw = match.group("attrs") or ""
        attrs = parse_attr_string(attrs_raw) if attrs_raw else {}

        # Search for matching closing fence of at least marker_len colons
        next_line = start_line
        auto_closed = False
        while True:
            next_line += 1
            if next_line >= end_line:
                break

            line_pos = state.bMarks[next_line] + state.tShift[next_line]
            line_max = state.eMarks[next_line]
            if line_pos < line_max and state.sCount[next_line] < state.blkIndent:
                break
            if state.sCount[next_line] - state.blkIndent >= 4:
                continue
            if line_pos >= line_max or src[line_pos] != ":":
                continue

            close_end = line_pos
            while close_end < line_max and src[close_end] == ":":
                close_end += 1
            if close_end - line_pos < marker_len:
                continue
            if src[close_end:line_max].strip() == "":
                auto_closed = True
                break

        if not auto_closed and strict:
            raise AccordionSyntaxError(
                f"Unclosed prose accordion '{title}' opened at line {start_line + 1}.",
                line=start_line + 1,
            )

        old_parent = state.parentType
        old_line_max = state.lineMax
        state.parentType = "container"
        state.lineMax = next_line

        open_token = state.push("accordion_open", "details", 1)
        open_token.markup = ":" * marker_len
        open_token.block = True
        open_token.map = [start_line, next_line]
        open_token.meta = {
            "title": title,
            "variant": attrs.get("variant", "default") or "default",
            "badge": attrs.get("badge", ""),
            "open": attrs.get("open", "false").lower() in {"1", "true", "yes", "on"},
            "id": attrs.get("id", ""),
        }

        state.md.block.tokenize(state, start_line + 1, next_line)

        close_token = state.push("accordion_close", "details", -1)
        close_token.markup = ":" * marker_len
        close_token.block = True

        state.parentType = old_parent
        state.lineMax = old_line_max
        state.line = next_line + (1 if auto_closed else 0)
        return True

    def _render_open(
        self: RendererHTML,
        tokens: Sequence[Token],
        idx: int,
        options: object,
        env: dict,
    ) -> str:
        meta = tokens[idx].meta or {}
        title = meta.get("title", "Details")
        variant_raw = str(meta.get("variant", "default")).lower()
        variant = re.sub(r"[^a-z0-9_-]", "", variant_raw) or "default"
        badge = str(meta.get("badge", ""))
        is_open = bool(meta.get("open", False))
        anchor_id = str(meta.get("id", ""))

        open_attr = " open" if is_open else ""
        id_attr = f' id="{html.escape(anchor_id)}"' if anchor_id else ""
        badge_html = (
            f'<span class="ap-accordion__badge">{html.escape(badge)}</span>'
            if badge
            else ""
        )
        return (
            f'<details class="ap-accordion ap-accordion--{variant}"'
            f'{id_attr}{open_attr} data-variant="{variant}">\n'
            f'  <summary class="ap-accordion__summary">\n'
            f'    <span class="ap-accordion__title">{html.escape(title)}</span>\n'
            f"    {badge_html}\n"
            f'    <span class="ap-accordion__indicator" aria-hidden="true"></span>\n'
            f"  </summary>\n"
            f'  <div class="ap-accordion__body">\n'
        )

    def _render_close(
        self: RendererHTML,
        tokens: Sequence[Token],
        idx: int,
        options: object,
        env: dict,
    ) -> str:
        return "  </div>\n</details>\n"

    md.block.ruler.before(
        "fence",
        "accordion_container",
        _accordion_rule,
        {"alt": ["paragraph", "reference", "blockquote", "list"]},
    )
    md.add_render_rule("accordion_open", _render_open)
    md.add_render_rule("accordion_close", _render_close)
