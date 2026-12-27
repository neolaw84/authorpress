"""SiteBuilder orchestrator tying config, content discovery, delta builds, and media sync."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from importlib import resources
from pathlib import Path

from ..config import SiteConfig, load_site_config
from ..content import discover_site_content
from ..delta import (
    BuildManifest,
    ChangedFilesReport,
    DeltaPlanner,
    prune_orphans,
    sync_media_file,
    write_if_changed,
)
from ..delta.graph import compute_composite_hash
from ..delta.manifest import sha256_bytes
from ..markdown import MarkdownEngine
from .base import BuildContext, build_navigation, create_jinja_env
from .blog_builder import build_blog
from .hub_builder import build_hub, build_sitemap_and_robots
from .registry import get_builder, load_plugins
from .serial_builder import build_serial

_MERMAID_CDN_URL = "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs"


@dataclass(slots=True)
class BuildResult:
    """Summary returned after compiling a site."""

    config: SiteConfig
    dist_dir: Path
    report: ChangedFilesReport
    pages_total: int
    warnings: list[str] = field(default_factory=list)
    skipped_drafts: list[str] = field(default_factory=list)
    skipped_future: list[str] = field(default_factory=list)
    published_summary: dict[str, int] = field(default_factory=dict)


def _copy_package_static(
    dist_dir: Path, report: ChangedFilesReport, active_outputs: set[str]
) -> str:
    """Copy built-in CSS/JS assets to dist/_ap/ via write_if_changed and return combined hash."""
    static_root = resources.files("authorpress").joinpath("static")
    hashes: dict[str, str] = {}

    def _walk(node: object, rel_parts: list[str]) -> None:
        for child in node.iterdir():  # type: ignore[attr-defined]
            if child.name.startswith("."):
                continue
            parts = [*rel_parts, child.name]
            if child.is_dir():
                _walk(child, parts)
            else:
                rel_out = "_ap/" + "/".join(parts)
                data = child.read_bytes()
                hashes[rel_out] = sha256_bytes(data)
                active_outputs.add(rel_out)
                write_if_changed(dist_dir / rel_out, data, dist_dir=dist_dir, report=report)

    _walk(static_root, [])
    return compute_composite_hash(hashes)


def _copy_custom_css(
    config: SiteConfig,
    site_root: Path,
    dist_dir: Path,
    report: ChangedFilesReport,
    active_outputs: set[str],
) -> None:
    """Copy author custom CSS files referenced in config.theme.custom_css."""
    for rel_css in config.theme.custom_css:
        clean_rel = rel_css.lstrip("/")
        src = site_root / clean_rel
        if not src.exists():
            raise FileNotFoundError(f"Configured custom_css file not found: {src}")
        data = src.read_bytes()
        active_outputs.add(clean_rel)
        write_if_changed(dist_dir / clean_rel, data, dist_dir=dist_dir, report=report)


def _resolve_mermaid_script(
    config: SiteConfig,
    site_root: Path,
    dist_dir: Path,
    report: ChangedFilesReport,
    active_outputs: set[str],
) -> tuple[str, str]:
    """Resolve the Mermaid script URL and optional bundle hash without silent CDN fallback."""
    mode = config.integrations.mermaid_mode
    if mode == "disabled":
        return "", ""
    if mode == "cdn":
        return _MERMAID_CDN_URL, ""

    base = config.site.base_url.rstrip("/")

    def _emit_bundle(rel_dest: str, data: bytes) -> tuple[str, str]:
        active_outputs.add(rel_dest)
        write_if_changed(dist_dir / rel_dest, data, dist_dir=dist_dir, report=report)
        url = f"{base}/{rel_dest}" if base else f"/{rel_dest}"
        return url, sha256_bytes(data)

    custom_path = config.integrations.mermaid_bundle_path.strip()
    if custom_path:
        clean_rel = custom_path.lstrip("/")
        src = site_root / clean_rel
        if not src.is_file():
            raise FileNotFoundError(f"Configured mermaid_bundle_path not found: {src}")
        return _emit_bundle(clean_rel, src.read_bytes())

    for default_rel in ("assets/js/mermaid.min.js", "assets/js/mermaid.esm.min.mjs"):
        src = site_root / default_rel
        if src.is_file():
            return _emit_bundle(default_rel, src.read_bytes())

    vendor_bundle = resources.files("authorpress").joinpath(
        "static", "vendor", "mermaid.min.js"
    )
    if vendor_bundle.is_file():
        return _emit_bundle("_ap/vendor/mermaid.min.js", vendor_bundle.read_bytes())

    raise FileNotFoundError(
        "mermaid_mode is 'bundled' but no local Mermaid bundle was found. "
        "Place mermaid.min.js (or mermaid.esm.min.mjs) at assets/js/mermaid.min.js, "
        "or set integrations.mermaid_bundle_path in site.yaml."
    )


class SiteBuilder:
    """Top-level build orchestrator for an AuthorPress site."""

    def build(
        self,
        site_root: Path,
        *,
        out_dir: Path | None = None,
        full_rebuild: bool = False,
        include_future: bool = False,
        now: datetime | None = None,
        emit_changed_urls: Path | None = None,
    ) -> BuildResult:
        """Compile an entire author site incrementally into dist/."""
        root = site_root.resolve()
        dist = (out_dir or (root / "dist")).resolve()
        cache_dir = root / ".authorpress-cache"
        dist.mkdir(parents=True, exist_ok=True)

        config = load_site_config(root)
        load_plugins(config.plugins, root)

        manifest = BuildManifest.load(cache_dir)
        previous_pages = set(manifest.pages.keys())
        planner = DeltaPlanner(manifest, dist, full_rebuild=full_rebuild)
        report = ChangedFilesReport()
        active_static_outputs: set[str] = set()

        # 1. Static CSS/JS, author custom CSS, and Mermaid bundle resolution
        static_hash = _copy_package_static(dist, report, active_static_outputs)
        _copy_custom_css(config, root, dist, report, active_static_outputs)
        mermaid_script_src, mermaid_bundle_hash = _resolve_mermaid_script(
            config, root, dist, report, active_static_outputs
        )

        # 2. Content discovery & media sync (non-overwrite!)
        content = discover_site_content(config, root, now=now, include_future=include_future)
        for asset in content.media:
            dst = dist / asset.rel_dest
            sync_media_file(
                asset.source_path,
                dst,
                dist,
                manifest,
                strip_exif=config.opsec.strip_exif,
                strict_exif=config.opsec.strict_exif,
                report=report,
            )

        # 3. ads.txt passthrough if configured
        if config.integrations.ads_txt.strip():
            ads_rel = "ads.txt"
            active_static_outputs.add(ads_rel)
            write_if_changed(
                dist / ads_rel,
                config.integrations.ads_txt.strip() + "\n",
                dist_dir=dist,
                report=report,
            )

        # 4. Compute global hash (config + nav + static assets + custom templates)
        nav_topbar, nav_sidebar = build_navigation(config, content)
        override_tpl_hashes: dict[str, str] = {}
        override_dir = root / "templates"
        if override_dir.exists():
            for p in sorted(override_dir.rglob("*")):
                if p.is_file():
                    override_tpl_hashes[p.relative_to(root).as_posix()] = sha256_bytes(
                        p.read_bytes()
                    )

        global_hash = compute_composite_hash(
            {
                "config": config.model_dump(mode="json"),
                "static": static_hash,
                "mermaid_bundle": mermaid_bundle_hash,
                "override_templates": override_tpl_hashes,
                "nav_topbar_len": len(nav_topbar),
                "nav_sidebar_len": len(nav_sidebar),
            }
        )

        ctx = BuildContext(
            config=config,
            site_root=root,
            dist_dir=dist,
            content=content,
            markdown=MarkdownEngine(
                link_map=content.source_url_map,
                site_root=root,
                base_url=config.site.base_url,
            ),
            jinja=create_jinja_env(config, root),
            planner=planner,
            report=report,
            global_hash=global_hash,
            nav_topbar=nav_topbar,
            nav_sidebar=nav_sidebar,
            mermaid_script_src=mermaid_script_src,
        )

        # 5. Compile all collections + hub + sitemap/robots
        for blog in content.blogs.values():
            build_blog(blog, ctx)

        for serial in content.serials.values():
            build_serial(serial, ctx)

        for ms in content.minisites.values():
            builder = get_builder(ms.builder)
            builder.build(ms, ctx)

        build_hub(ctx)
        build_sitemap_and_robots(ctx)

        # 6. Prune stale generated pages and persist updated manifest
        prune_orphans(dist, previous_pages, planner.active_outputs, report=report)
        manifest.pages = {
            k: v for k, v in manifest.pages.items() if k in planner.active_outputs
        }
        manifest.global_hashes["site"] = global_hash
        manifest.save(cache_dir)

        if emit_changed_urls is not None:
            report.write_json(emit_changed_urls)

        published_summary = {
            "posts": sum(len(b.posts) for b in content.blogs.values()),
            "chapters": sum(len(s.timeline) for s in content.serials.values()),
            "minisites": len(content.minisites),
            "pages": len(content.pages),
        }

        return BuildResult(
            config=config,
            dist_dir=dist,
            report=report,
            pages_total=len(planner.active_outputs),
            warnings=list(content.warnings),
            skipped_drafts=list(content.skipped_drafts),
            skipped_future=list(content.skipped_future),
            published_summary=published_summary,
        )
