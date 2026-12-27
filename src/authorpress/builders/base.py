"""BaseBuilder interface, shared BuildContext, Jinja2 environment, and navigation resolver."""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from jinja2 import ChoiceLoader, Environment, FileSystemLoader, PackageLoader, select_autoescape

from ..config.models import NavItem, SiteConfig
from ..content.discovery import MiniSiteWork, SiteContent
from ..content.serial import SerialWork
from ..delta import ChangedFilesReport, DeltaPlanner, write_if_changed
from ..markdown import MarkdownEngine


def slugify_text(value: str) -> str:
    """Convert any label/tag into a clean URL slug."""
    slug = re.sub(r"[^\w\s-]", "", value.lower()).strip()
    slug = re.sub(r"[\s_]+", "-", slug)
    return slug or "item"


def rel_path_from_url(url_path: str) -> str:
    """Convert a site-relative URL (e.g., '/blog/' or '/works/a/vol-1/ch-1/') to dist rel path."""
    clean = url_path.strip("/")
    if not clean:
        return "index.html"
    if clean.endswith((".xml", ".txt", ".html", ".json")):
        return clean
    return f"{clean}/index.html"


def strip_base_prefix(url_path: str, base_url: str) -> str:
    """Strip configured site.base_url prefix so output paths stay relative to dist_dir."""
    base = base_url.strip("/")
    clean = url_path.lstrip("/")
    if base and (clean == base or clean.startswith(base + "/")):
        clean = clean[len(base) :].lstrip("/")
    return clean


@dataclass(slots=True)
class ResolvedNavItem:
    """Navigation link resolved to concrete href and optional serial anchors."""

    label: str
    href: str
    external: bool = False
    children: list[ResolvedNavItem] = field(default_factory=list)
    serial_anchors: SerialWork | None = None


@dataclass(slots=True)
class ResolvedSidebarSection:
    """Sidebar section with resolved links."""

    heading: str
    items: list[ResolvedNavItem] = field(default_factory=list)


@dataclass(slots=True)
class CardItem:
    """Unified showcase card model for mini-sites, serials, and commercial catalog items."""

    id: str
    title: str
    subtitle: str
    badge: str
    url: str
    cover_type: str = "dossier"
    cover_image: str = ""
    stamp: str = ""
    dossier_ref: str = ""
    tags: list[str] = field(default_factory=list)
    synopsis: str = ""
    primary_action_label: str = "Read Online"
    is_external: bool = False
    excerpt_title: str = ""
    excerpt_buy_url: str = ""
    excerpt_buy_label: str = "Continue Reading"
    excerpt_html: str = ""


def _resolve_collection_url(
    collection_id: str, config: SiteConfig, content: SiteContent
) -> tuple[str, str]:
    if collection_id in content.blogs:
        b = content.blogs[collection_id]
        return b.title, b.url
    if collection_id in content.minisites:
        ms = content.minisites[collection_id]
        return ms.title, ms.url
    if collection_id in content.serials:
        s = content.serials[collection_id]
        return s.title, s.url
    col_cfg = config.get_collection(collection_id)
    if col_cfg is not None:
        title = getattr(col_cfg, "title", "") or col_cfg.id
        prefix = getattr(col_cfg, "url_prefix", "/")
        return title, config.site.base_url.rstrip("/") + prefix
    return collection_id, config.site.base_url


def _is_collection_active(
    collection_id: str, config: SiteConfig, content: SiteContent
) -> bool:
    """Return False if a configured collection or its content was gated out as draft."""
    col_cfg = config.get_collection(collection_id)
    if col_cfg is None:
        return True
    if col_cfg.publish_status == "draft":
        return False
    if col_cfg.type == "minisite":
        return collection_id in content.minisites
    if col_cfg.type == "serial":
        return collection_id in content.serials
    return True


def _resolve_nav_item(
    item: NavItem, config: SiteConfig, content: SiteContent
) -> ResolvedNavItem | None:
    base = config.site.base_url.rstrip("/")
    if item.collection:
        if not _is_collection_active(item.collection, config, content):
            return None
        col_title, col_href = _resolve_collection_url(item.collection, config, content)
        label = item.label or col_title
        serial_obj = (
            content.serials.get(item.collection) if item.show_serial_anchors else None
        )
        return ResolvedNavItem(
            label=label,
            href=col_href,
            external=item.external,
            serial_anchors=serial_obj,
        )

    children = [
        resolved
        for c in item.children
        if (resolved := _resolve_nav_item(c, config, content)) is not None
    ]
    if item.children and not children and not item.url:
        return None
    href = item.url or "#"
    if href.startswith("/") and base:
        href = base + href
    return ResolvedNavItem(
        label=item.label,
        href=href,
        external=item.external,
        children=children,
    )


def build_navigation(
    config: SiteConfig, content: SiteContent
) -> tuple[list[ResolvedNavItem], list[ResolvedSidebarSection]]:
    """Resolve topbar and sidebar navigation trees for template rendering."""
    topbar = [
        resolved
        for i in config.navigation.topbar
        if (resolved := _resolve_nav_item(i, config, content)) is not None
    ]
    sidebar: list[ResolvedSidebarSection] = []
    for sec in config.navigation.sidebar.sections:
        items = [
            resolved
            for i in sec.items
            if (resolved := _resolve_nav_item(i, config, content)) is not None
        ]
        if items:
            sidebar.append(ResolvedSidebarSection(heading=sec.heading, items=items))
    return topbar, sidebar


def create_jinja_env(config: SiteConfig, site_root: Path) -> Environment:
    """Create Jinja2 Environment with optional author template overrides + built-in fallback."""
    loaders: list[Any] = []
    override_dir = site_root / "templates"
    if override_dir.exists() and override_dir.is_dir():
        loaders.append(FileSystemLoader(str(override_dir)))
    loaders.append(PackageLoader("authorpress", "templates"))

    env = Environment(
        loader=ChoiceLoader(loaders),
        autoescape=select_autoescape(["html", "xml"]),
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.filters["slugify"] = slugify_text

    base = config.site.base_url.rstrip("/")

    def rel_url(path: str) -> str:
        if path.startswith(("http://", "https://", "//", "mailto:")):
            return path
        clean = "/" + path.lstrip("/")
        return (base + clean) if base else clean

    def asset_url(rel_asset: str) -> str:
        clean = rel_asset.lstrip("/")
        return f"{base}/_ap/{clean}" if base else f"/_ap/{clean}"

    env.globals["rel_url"] = rel_url
    env.globals["asset_url"] = asset_url
    return env


@dataclass
class BuildContext:
    """Shared context passed to all collection and archetype builders."""

    config: SiteConfig
    site_root: Path
    dist_dir: Path
    content: SiteContent
    markdown: MarkdownEngine
    jinja: Environment
    planner: DeltaPlanner
    report: ChangedFilesReport
    global_hash: str
    nav_topbar: list[ResolvedNavItem]
    nav_sidebar: list[ResolvedSidebarSection]
    mermaid_script_src: str = ""
    collected_urls: list[str] = field(default_factory=list)

    def url_to_rel_output(self, url_path: str) -> str:
        """Map a rendered URL path to a path relative to dist_dir."""
        stripped = strip_base_prefix(url_path, self.config.site.base_url)
        return rel_path_from_url(stripped)

    def absolute_url(self, url_path: str) -> str:
        """Combine config.site.domain with a site URL path."""
        clean = "/" + url_path.lstrip("/")
        return f"{self.config.site.domain}{clean}"

    def render_and_write(
        self,
        url_path: str,
        template_name: str,
        template_ctx: dict[str, Any],
        input_parts: dict[str, Any],
        *,
        deps: list[str] | None = None,
        record_in_sitemap: bool = True,
    ) -> str:
        """Check DeltaPlanner, render Jinja2 template only when dirty, and write if changed."""
        rel_out = self.url_to_rel_output(url_path)
        if record_in_sitemap and rel_out.endswith(".html"):
            self.collected_urls.append(self.absolute_url(url_path))

        full_inputs = {"global_hash": self.global_hash, **input_parts}
        needs_build, comp_hash = self.planner.needs_rebuild(rel_out, full_inputs)
        if not needs_build:
            self.report.skipped.append(rel_out)
            return "skipped"

        tmpl = self.jinja.get_template(template_name)
        ctx = {
            "config": self.config,
            "nav_topbar": self.nav_topbar,
            "nav_sidebar": self.nav_sidebar,
            "canonical_url": self.absolute_url(url_path),
            "has_mermaid": False,
            "mermaid_script_src": self.mermaid_script_src,
            **template_ctx,
        }
        html_bytes = tmpl.render(**ctx).encode("utf-8")
        status = write_if_changed(
            self.dist_dir / rel_out, html_bytes, dist_dir=self.dist_dir, report=self.report
        )
        self.planner.record_built(rel_out, comp_hash, html_bytes, deps=deps)
        return status


class BaseBuilder(ABC):
    """Abstract base class for standard and custom mini-site archetype builders."""

    @abstractmethod
    def build(self, work: MiniSiteWork, ctx: BuildContext) -> None:
        """Compile a MiniSiteWork into dist_dir using ctx."""
