"""Export Pydantic v2 JSON Schemas, CSS contract, and sandbox fixture for AuthorPress Studio."""

from __future__ import annotations

import base64
import json
import re
from pathlib import Path

from authorpress.config.models import SiteConfig
from authorpress.content.frontmatter import (
    CatalogItem,
    ChapterMeta,
    MiniSiteMeta,
    PageMeta,
    PostMeta,
    SerialMeta,
    VolumeMeta,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "studio" / "src" / "schemas"
CSS_DIR = REPO_ROOT / "src" / "authorpress" / "static" / "css"
SANDBOX_DIR = REPO_ROOT / "examples" / "author-a-dual-blog-serial"

_TEXT_EXTS = {".yaml", ".yml", ".md", ".css", ".txt", ".json"}
_BINARY_MEDIA_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


def _extract_theme_block(css_text: str, selector: str) -> str:
    """Extract a CSS block matching selector from slate-amber.css."""
    pattern = re.compile(
        re.escape(selector) + r"\s*\{[^}]*\}",
        re.MULTILINE | re.DOTALL,
    )
    match = pattern.search(css_text)
    return match.group(0).strip() if match else ""


def build_css_contract() -> dict:
    """Build canonical component selector catalog, token groups, and starter CSS."""
    tokens_css = (CSS_DIR / "tokens.css").read_text(encoding="utf-8")
    slate_amber = (CSS_DIR / "themes" / "slate-amber.css").read_text(encoding="utf-8")
    reset_css = (CSS_DIR / "reset.css").read_text(encoding="utf-8")
    base_css = (CSS_DIR / "base.css").read_text(encoding="utf-8")
    components_css = (CSS_DIR / "components.css").read_text(encoding="utf-8")
    reader_css = (CSS_DIR / "reader.css").read_text(encoding="utf-8")
    syntax_css = (CSS_DIR / "syntax.css").read_text(encoding="utf-8")

    dark_block = _extract_theme_block(slate_amber, ':root,\n[data-theme="dark"]')
    light_block = _extract_theme_block(slate_amber, '[data-theme="light"]')
    sepia_block = _extract_theme_block(slate_amber, '[data-theme="sepia"]')

    combined_base = "\n\n".join(
        [
            "/* AuthorPress Structural Base CSS (Replace Mode Starter) */",
            reset_css.strip(),
            tokens_css.strip(),
            base_css.strip(),
            components_css.strip(),
            reader_css.strip(),
            syntax_css.strip(),
        ]
    )

    return {
        "components": [
            {
                "id": "topbar",
                "name": "Top Navigation Bar",
                "selector": ".ap-header / .ap-nav / .ap-nav-link",
                "description": (
                    "Sticky horizontal navigation header, brand title, links, "
                    "dropdowns, and theme toggle."
                ),
            },
            {
                "id": "sidebar",
                "name": "Sidebar Navigation",
                "selector": ".ap-sidebar / .ap-sidebar-heading / .ap-sidebar-link",
                "description": (
                    "Persistent side column for collections and serial "
                    "quick-anchors in sidebar/hybrid layouts."
                ),
            },
            {
                "id": "hero",
                "name": "Homepage Hero",
                "selector": ".ap-hero / .ap-hero-badge / .ap-hero-title / .ap-hero-lead",
                "description": "Top landing banner on the site homepage.",
            },
            {
                "id": "card",
                "name": "Post & Work Card",
                "selector": ".ap-grid / .ap-card / .ap-card-meta / .ap-tags / .ap-tag",
                "description": (
                    "Cards for blog posts, standalone mini-sites, and external "
                    "book catalog entries."
                ),
            },
            {
                "id": "serial-anchors",
                "name": "Serial 3-Anchor Command Bar",
                "selector": ".ap-serial-anchors / .ap-serial-anchor / .ap-btn",
                "description": (
                    "Quick links to Entry (Vol 1 Ch 1), Current Volume Start, "
                    "and Latest Chapter."
                ),
            },
            {
                "id": "accordion",
                "name": "Prose Accordion",
                "selector": ".ap-accordion / .ap-accordion--thought / .ap-accordion--spoiler",
                "description": (
                    "Native semantic <details>/<summary> container rendered "
                    "from :::accordion blocks."
                ),
            },
            {
                "id": "codeblock",
                "name": "Syntax Code Block & In-Code Folding",
                "selector": ".ap-codeblock / .ap-code-line / .ap-code-fold",
                "description": (
                    "Pygments-highlighted fenced code blocks and collapsible "
                    "code regions."
                ),
            },
            {
                "id": "reader",
                "name": "Distraction-Free Reader & TOC",
                "selector": (
                    ".ap-reader-shell / .ap-reader-toc / .ap-reader-article / "
                    ".ap-chapter-nav"
                ),
                "description": "Reading view used by mini-sites and serialized story chapters.",
            },
            {
                "id": "prose",
                "name": "Editorial Prose & Blockquotes",
                "selector": ".ap-prose / .ap-scene-break",
                "description": (
                    "Body copy typography, headings, tables, blockquotes, and "
                    "scene breaks."
                ),
            },
        ],
        "tokens": {
            "typography_and_layout": [
                {"name": "--ap-font-sans", "label": "UI Sans Font"},
                {"name": "--ap-font-serif", "label": "Reading Serif Font"},
                {"name": "--ap-font-mono", "label": "Code Monospace Font"},
                {"name": "--ap-content-width", "label": "Reader Column Width"},
                {"name": "--ap-container-width", "label": "Site Container Width"},
                {"name": "--ap-reader-font-size", "label": "Reader Font Size"},
            ],
            "surfaces_and_borders": [
                {"name": "--ap-bg", "label": "Page Background", "type": "color"},
                {"name": "--ap-surface", "label": "Card / Header Surface", "type": "color"},
                {"name": "--ap-surface-elevated", "label": "Elevated Surface", "type": "color"},
                {"name": "--ap-code-bg", "label": "Code Block Background", "type": "color"},
                {"name": "--ap-border", "label": "Subtle Border", "type": "color"},
                {"name": "--ap-border-strong", "label": "Strong Border", "type": "color"},
            ],
            "text_and_status": [
                {"name": "--ap-text", "label": "Primary Text", "type": "color"},
                {"name": "--ap-text-muted", "label": "Muted Text", "type": "color"},
                {"name": "--ap-text-faint", "label": "Faint Metadata Text", "type": "color"},
                {"name": "--ap-warn", "label": "Warning Accent", "type": "color"},
                {"name": "--ap-danger", "label": "Danger Accent", "type": "color"},
                {"name": "--ap-ok", "label": "Success Accent", "type": "color"},
            ],
            "brand_and_links": [
                {"name": "--ap-accent", "label": "Primary Accent", "type": "color"},
                {"name": "--ap-accent-hover", "label": "Accent Hover", "type": "color"},
                {"name": "--ap-accent-subtle", "label": "Accent Subtle Tint", "type": "color"},
                {"name": "--ap-accent-contrast", "label": "Text on Accent", "type": "color"},
                {"name": "--ap-link", "label": "Link Color", "type": "color"},
                {"name": "--ap-link-hover", "label": "Link Hover Color", "type": "color"},
            ],
            "syntax": [
                {"name": "--ap-syn-keyword", "label": "Syntax Keyword", "type": "color"},
                {"name": "--ap-syn-string", "label": "Syntax String", "type": "color"},
                {"name": "--ap-syn-comment", "label": "Syntax Comment", "type": "color"},
                {"name": "--ap-syn-number", "label": "Syntax Number", "type": "color"},
                {"name": "--ap-syn-func", "label": "Syntax Function", "type": "color"},
                {"name": "--ap-syn-type", "label": "Syntax Type", "type": "color"},
            ],
        },
        "starters": {
            "darkCss": f"/* AuthorPress Default Dark Theme Tokens */\n{dark_block}\n",
            "lightCss": f"/* AuthorPress Default Light Theme Tokens */\n{light_block}\n",
            "sepiaCss": f"/* AuthorPress Default Sepia Theme Tokens */\n{sepia_block}\n",
            "baseCss": f"{combined_base}\n\n{dark_block}\n\n{light_block}\n",
        },
    }


def build_sandbox_fixture() -> dict[str, str]:
    """Read examples/author-a-dual-blog-serial into a relative-path map for Sandbox Mode."""
    files: dict[str, str] = {}
    for path in sorted(SANDBOX_DIR.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(SANDBOX_DIR).as_posix()
        # Skip build outputs or cache dirs if present locally
        if rel.startswith(("dist/", ".authorpress-cache/", ".venv/")):
            continue
        ext = path.suffix.lower()
        if ext in _TEXT_EXTS:
            files[rel] = path.read_text(encoding="utf-8")
        elif ext in _BINARY_MEDIA_EXTS:
            mime = "image/png" if ext == ".png" else "image/jpeg"
            b64 = base64.b64encode(path.read_bytes()).decode("ascii")
            files[rel] = f"data:{mime};base64,{b64}"
    return files


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    schemas = {
        "site.schema.json": SiteConfig.model_json_schema(),
        "post.schema.json": PostMeta.model_json_schema(),
        "minisite.schema.json": MiniSiteMeta.model_json_schema(),
        "serial.schema.json": SerialMeta.model_json_schema(),
        "volume.schema.json": VolumeMeta.model_json_schema(),
        "chapter.schema.json": ChapterMeta.model_json_schema(),
        "page.schema.json": PageMeta.model_json_schema(),
        "catalog-item.schema.json": CatalogItem.model_json_schema(),
    }

    for filename, schema in schemas.items():
        (OUT_DIR / filename).write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "css-contract.json").write_text(
        json.dumps(build_css_contract(), indent=2) + "\n", encoding="utf-8"
    )
    (OUT_DIR / "sandbox-fixture.json").write_text(
        json.dumps(build_sandbox_fixture(), indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"Exported {len(schemas)} schemas, css-contract.json, and sandbox-fixture.json to {OUT_DIR}"
    )


if __name__ == "__main__":
    main()
