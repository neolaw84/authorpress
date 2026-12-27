"""Token-preserving Pygments code highlighting and in-code accordion folding."""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field

from pygments import lex
from pygments.lexer import Lexer
from pygments.lexers import TextLexer, get_lexer_by_name
from pygments.token import STANDARD_TYPES, Token
from pygments.util import ClassNotFound


class AccordionSyntaxError(ValueError):
    """Raised when prose or in-code accordion directives are malformed or unclosed."""

    def __init__(self, message: str, line: int | None = None) -> None:
        self.line = line
        super().__init__(message)


@dataclass(slots=True)
class FenceSpec:
    """Parsed metadata from a Markdown fenced code block info string."""

    lang: str = ""
    title: str = ""
    accordion: str = ""
    open: bool = False
    linenos: bool = False
    hl_lines: set[int] = field(default_factory=set)
    badge: str = ""
    variant: str = "code"


@dataclass(slots=True)
class FoldNode:
    """Tree node representing a contiguous or nested foldable region inside code."""

    title: str
    open: bool = False
    badge: str = ""
    source_line: int = 0
    items: list[int | FoldNode] = field(default_factory=list)


_ATTR_PAIR_RE = re.compile(
    r'([a-zA-Z_][a-zA-Z0-9_\-]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s}]+))'
)

_FOLD_START_RE = re.compile(
    r"^\s*(?:#|//|--|;|/\*|<!--)?\s*>>>\s*accordion:\s*(?P<title>.+?)"
    r"(?:\s*\{(?P<attrs>[^}]*)\})?\s*(?:\*/|-->)?\s*$"
)

_FOLD_END_RE = re.compile(
    r"^\s*(?:#|//|--|;|/\*|<!--)?\s*<<<\s*accordion\s*(?:\*/|-->)?\s*$"
)


def parse_attr_string(raw: str) -> dict[str, str]:
    """Parse key=value attribute pairs inside `{...}`."""
    attrs: dict[str, str] = {}
    for match in _ATTR_PAIR_RE.finditer(raw):
        key = match.group(1).lower()
        val = (
            match.group(2)
            if match.group(2) is not None
            else (match.group(3) if match.group(3) is not None else match.group(4))
        )
        attrs[key] = val
    return attrs


def _parse_bool(val: str | None, default: bool = False) -> bool:
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _parse_hl_lines(raw: str) -> set[int]:
    result: set[int] = set()
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            start_s, end_s = token.split("-", 1)
            if start_s.isdigit() and end_s.isdigit():
                start_i, end_i = int(start_s), int(end_s)
                if start_i <= end_i:
                    result.update(range(start_i, end_i + 1))
        elif token.isdigit():
            result.add(int(token))
    return result


def parse_fence_info(info: str) -> FenceSpec:
    """Parse a Markdown fence info string such as `python {title="a.py" linenos=true}`."""
    stripped = info.strip()
    if not stripped:
        return FenceSpec()

    brace_idx = stripped.find("{")
    if brace_idx == -1:
        lang = stripped.split()[0].lower()
        return FenceSpec(lang=lang)

    lang_part = stripped[:brace_idx].strip()
    lang = lang_part.split()[0].lower() if lang_part else ""
    end_brace = stripped.rfind("}")
    attr_raw = (
        stripped[brace_idx + 1 : end_brace]
        if end_brace > brace_idx
        else stripped[brace_idx + 1 :]
    )
    attrs = parse_attr_string(attr_raw)

    return FenceSpec(
        lang=lang,
        title=attrs.get("title", ""),
        accordion=attrs.get("accordion", ""),
        open=_parse_bool(attrs.get("open"), False),
        linenos=_parse_bool(attrs.get("linenos"), False),
        hl_lines=_parse_hl_lines(attrs.get("hl_lines", "")),
        badge=attrs.get("badge", ""),
        variant=attrs.get("variant", "code") or "code",
    )


def extract_code_folds(raw_code: str) -> tuple[list[str], FoldNode]:
    """
    Extract in-code foldable regions (`>>> accordion:` ... `<<< accordion`),
    supporting both comment-prefixed and bare markers, as well as nested folds.
    """
    raw_lines = raw_code.splitlines()
    clean_lines: list[str] = []
    root = FoldNode(title="__root__")
    stack: list[FoldNode] = [root]

    for idx, line in enumerate(raw_lines, start=1):
        start_m = _FOLD_START_RE.match(line)
        if start_m:
            title = start_m.group("title").strip()
            attrs_raw = start_m.group("attrs") or ""
            attrs = parse_attr_string(attrs_raw) if attrs_raw else {}
            node = FoldNode(
                title=title,
                open=_parse_bool(attrs.get("open"), False),
                badge=attrs.get("badge", ""),
                source_line=idx,
            )
            stack[-1].items.append(node)
            stack.append(node)
            continue

        if _FOLD_END_RE.match(line):
            if len(stack) <= 1:
                raise AccordionSyntaxError(
                    f"Unexpected closing '<<< accordion' without matching marker at line {idx}.",
                    line=idx,
                )
            stack.pop()
            continue

        clean_idx = len(clean_lines)
        clean_lines.append(line)
        stack[-1].items.append(clean_idx)

    if len(stack) > 1:
        unclosed = stack[-1]
        raise AccordionSyntaxError(
            f"Unclosed code accordion '{unclosed.title}' opened at line {unclosed.source_line}.",
            line=unclosed.source_line,
        )

    return clean_lines, root


def _token_css_class(ttype: object) -> str:
    """Resolve a Pygments token type to its short CSS class name (e.g., 'k', 's', 'c1')."""
    current = ttype
    while current is not None:
        cls = STANDARD_TYPES.get(current)
        if cls:
            return cls
        current = getattr(current, "parent", None)
    return ""


def highlight_lines_preserving_state(clean_lines: list[str], lexer: Lexer) -> list[str]:
    """
    Lex all clean_lines together so multi-line strings/comments retain state across folds,
    then split tokens cleanly into per-line HTML fragments with zero cross-line open tags.
    """
    if not clean_lines:
        return []

    code_text = "\n".join(clean_lines)
    line_buffers: list[list[str]] = [[]]

    for ttype, value in lex(code_text, lexer):
        css_cls = _token_css_class(ttype) if ttype is not Token.Text else ""
        parts = value.split("\n")
        for p_idx, seg in enumerate(parts):
            if seg:
                escaped = html.escape(seg, quote=False)
                if css_cls:
                    line_buffers[-1].append(f'<span class="{css_cls}">{escaped}</span>')
                else:
                    line_buffers[-1].append(escaped)
            if p_idx < len(parts) - 1:
                line_buffers.append([])

    # Pygments lex() often emits a trailing newline after the final line.
    if len(line_buffers) > len(clean_lines) and not line_buffers[-1]:
        line_buffers = line_buffers[: len(clean_lines)]
    while len(line_buffers) < len(clean_lines):
        line_buffers.append([])

    return ["".join(buf) for buf in line_buffers]


def resolve_lexer(lang: str) -> Lexer:
    """Resolve a Pygments lexer by language name, falling back gracefully to TextLexer."""
    if not lang:
        return TextLexer(stripnl=False)
    try:
        return get_lexer_by_name(lang, stripnl=False)
    except ClassNotFound:
        return TextLexer(stripnl=False)


def _count_lines_in_fold(node: FoldNode) -> int:
    count = 0
    for item in node.items:
        if isinstance(item, int):
            count += 1
        else:
            count += _count_lines_in_fold(item)
    return count


def _render_fold_items(
    items: list[int | FoldNode],
    highlighted_lines: list[str],
    spec: FenceSpec,
) -> str:
    out: list[str] = []
    for item in items:
        if isinstance(item, int):
            display_num = item + 1
            line_html = highlighted_lines[item] if item < len(highlighted_lines) else ""
            hl_cls = " is-highlighted" if display_num in spec.hl_lines else ""
            lineno_html = (
                f'<span class="ap-code-lineno" aria-hidden="true">{display_num}</span>'
                if spec.linenos
                else ""
            )
            out.append(
                f'<span class="ap-code-line{hl_cls}" data-line="{display_num}">'
                f"{lineno_html}<span class=\"ap-code-text\">{line_html or ' '}</span></span>"
            )
        else:
            line_count = _count_lines_in_fold(item)
            open_attr = " open" if item.open else ""
            badge_html = (
                f'<span class="ap-accordion__badge">{html.escape(item.badge)}</span>'
                if item.badge
                else ""
            )
            inner_html = _render_fold_items(item.items, highlighted_lines, spec)
            out.append(
                f'<details class="ap-code-fold"{open_attr}>'
                f'<summary class="ap-code-fold__summary">'
                f'<span class="ap-code-fold__title">{html.escape(item.title)}</span>'
                f"{badge_html}"
                f'<span class="ap-code-fold__meta">{line_count} '
                f"{'line' if line_count == 1 else 'lines'}</span>"
                f"</summary>"
                f'<div class="ap-code-fold__lines">{inner_html}</div>'
                f"</details>"
            )
    return "\n".join(out)


def wrap_in_accordion(
    inner_html: str,
    title: str,
    *,
    variant: str = "code",
    badge: str = "",
    is_open: bool = False,
    anchor_id: str = "",
) -> str:
    """Wrap any rendered HTML fragment inside a semantic HTML5 <details> accordion."""
    open_attr = " open" if is_open else ""
    id_attr = f' id="{html.escape(anchor_id)}"' if anchor_id else ""
    safe_variant = re.sub(r"[^a-z0-9_-]", "", variant.lower()) or "default"
    badge_html = (
        f'<span class="ap-accordion__badge">{html.escape(badge)}</span>' if badge else ""
    )
    return (
        f'<details class="ap-accordion ap-accordion--{safe_variant}"'
        f'{id_attr}{open_attr} data-variant="{safe_variant}">\n'
        f'  <summary class="ap-accordion__summary">\n'
        f'    <span class="ap-accordion__title">{html.escape(title)}</span>\n'
        f"    {badge_html}\n"
        f'    <span class="ap-accordion__indicator" aria-hidden="true"></span>\n'
        f"  </summary>\n"
        f'  <div class="ap-accordion__body">\n{inner_html}\n  </div>\n'
        f"</details>\n"
    )


def render_code_block(
    raw_code: str,
    spec: FenceSpec,
    lexer: Lexer | None = None,
) -> str:
    """Render a fenced code block with Pygments syntax highlighting and optional code folds."""
    clean_lines, fold_tree = extract_code_folds(raw_code)
    clean_code = "\n".join(clean_lines)
    active_lexer = lexer or resolve_lexer(spec.lang)
    highlighted_lines = highlight_lines_preserving_state(clean_lines, active_lexer)

    lang_label = spec.lang or "text"
    title_html = (
        f'<span class="ap-codeblock__title">{html.escape(spec.title)}</span>'
        if spec.title
        else ""
    )
    lines_html = _render_fold_items(fold_tree.items, highlighted_lines, spec)
    raw_escaped = html.escape(clean_code)
    linenos_cls = " has-linenos" if spec.linenos else ""

    code_html = (
        f'<div class="ap-codeblock{linenos_cls}" data-lang="{html.escape(lang_label)}">\n'
        f'  <div class="ap-codeblock__header">\n'
        f'    <div class="ap-codeblock__meta">\n'
        f'      <span class="ap-codeblock__lang">{html.escape(lang_label)}</span>\n'
        f"      {title_html}\n"
        f"    </div>\n"
        f'    <button type="button" class="ap-codeblock__copy" '
        f'aria-label="Copy code">Copy</button>\n'
        f"  </div>\n"
        f'  <template class="ap-code-raw">{raw_escaped}</template>\n'
        f'  <pre class="ap-codeblock__pre"><code class="highlight">'
        f"{lines_html}</code></pre>\n"
        f"</div>\n"
    )

    if spec.accordion:
        return wrap_in_accordion(
            code_html,
            spec.accordion,
            variant=spec.variant or "code",
            badge=spec.badge or lang_label.upper(),
            is_open=spec.open,
        )
    return code_html
