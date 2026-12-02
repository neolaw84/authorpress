"""Unified Markdown, syntax highlighting, and accordion engine for AuthorPress."""

from .code_folding import AccordionSyntaxError, FenceSpec, parse_fence_info, render_code_block
from .engine import MarkdownEngine, RenderedDocument, TocItem
from .fences import FENCE_RENDERERS, FenceRenderer, register_fence_renderer

__all__ = [
    "AccordionSyntaxError",
    "FENCE_RENDERERS",
    "FenceRenderer",
    "FenceSpec",
    "MarkdownEngine",
    "RenderedDocument",
    "TocItem",
    "parse_fence_info",
    "register_fence_renderer",
    "render_code_block",
]
