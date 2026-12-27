"""Site-wide content discovery for blogs, mini-sites, serials, pages, catalog, and media."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import yaml

from ..config.models import (
    BlogCollectionConfig,
    CatalogCollectionConfig,
    MiniSiteCollectionConfig,
    SerialCollectionConfig,
    SiteConfig,
)
from .frontmatter import (
    CatalogItem,
    FrontMatterError,
    MiniSiteMeta,
    PageMeta,
    PostMeta,
    get_zone,
    normalize_datetime,
    parse_frontmatter,
    validate_model,
)
from .serial import SerialWork, load_serial

_POST_FILENAME_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})-(.+)$")


def _is_ignored_name(name: str) -> bool:
    """Return True if a file or directory name is hidden or underscore-prefixed."""
    return name.startswith((".", "_"))


def _has_ignored_part(path: Path, root: Path) -> bool:
    """Return True if any path segment relative to root starts with '.' or '_'."""
    return any(_is_ignored_name(part) for part in path.relative_to(root).parts)


@dataclass(slots=True)
class BlogPost:
    """Single blog entry."""

    slug: str
    title: str
    date: datetime
    type: str
    subtitle: str
    summary: str
    tags: list[str]
    category: str
    image: str
    image_alt: str
    image_caption: str
    author: str
    url: str
    source_path: Path
    body_md: str
    prev_post: BlogPost | None = None
    next_post: BlogPost | None = None


@dataclass(slots=True)
class BlogWork:
    """Resolved chronological blog collection."""

    id: str
    title: str
    description: str
    url: str
    url_prefix: str
    posts_per_page: int
    rss: bool
    posts: list[BlogPost] = field(default_factory=list)
    tags_map: dict[str, list[BlogPost]] = field(default_factory=dict)


@dataclass(slots=True)
class MiniSiteWork:
    """Resolved standalone mini-site work."""

    id: str
    title: str
    subtitle: str
    badge: str
    builder: str
    url: str
    url_prefix: str
    source_dir: Path
    source_file: Path
    body_md: str
    meta: MiniSiteMeta


@dataclass(slots=True)
class StaticPage:
    """Standalone non-collection Markdown page."""

    slug: str
    title: str
    subtitle: str
    description: str
    url: str
    source_path: Path
    body_md: str


@dataclass(slots=True)
class MediaAsset:
    """Static media asset mapped from source path to relative dist path."""

    source_path: Path
    rel_dest: str


@dataclass(slots=True)
class SiteContent:
    """Complete discovered content graph for an AuthorPress build."""

    blogs: dict[str, BlogWork] = field(default_factory=dict)
    minisites: dict[str, MiniSiteWork] = field(default_factory=dict)
    serials: dict[str, SerialWork] = field(default_factory=dict)
    catalogs: dict[str, list[CatalogItem]] = field(default_factory=dict)
    pages: list[StaticPage] = field(default_factory=list)
    media: list[MediaAsset] = field(default_factory=list)
    source_url_map: dict[Path, str] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    skipped_drafts: list[str] = field(default_factory=list)
    skipped_future: list[str] = field(default_factory=list)


def _slugify(value: str) -> str:
    slug = re.sub(r"[^\w\s-]", "", value.lower()).strip()
    slug = re.sub(r"[\s_]+", "-", slug)
    return slug or "item"


def _load_blog(
    cfg: BlogCollectionConfig,
    site_root: Path,
    config: SiteConfig,
    *,
    now: datetime | None = None,
    include_future: bool = False,
    skipped_drafts: list[str] | None = None,
    skipped_future: list[str] | None = None,
) -> BlogWork:
    blog_dir = site_root / cfg.source_dir
    if not blog_dir.exists():
        raise FileNotFoundError(f"Blog source directory not found: {blog_dir}")

    zone = get_zone(config.site.timezone)
    effective_now = now.astimezone(zone) if now else datetime.now(zone)

    base = config.site.base_url.rstrip("/")
    prefix = f"{base}{cfg.url_prefix}"
    posts: list[BlogPost] = []

    for md_path in sorted(blog_dir.glob("*.md")):
        if _is_ignored_name(md_path.name):
            continue
        fm_dict, body = parse_frontmatter(md_path.read_text(encoding="utf-8"), md_path)
        meta = validate_model(PostMeta, fm_dict, md_path)
        if meta.publish_status == "draft":
            if skipped_drafts is not None:
                skipped_drafts.append(md_path.relative_to(site_root).as_posix())
            continue

        dt = normalize_datetime(meta.date, config.site.timezone)
        if not include_future and dt > effective_now:
            if skipped_future is not None:
                skipped_future.append(md_path.relative_to(site_root).as_posix())
            continue
        if meta.slug:
            post_slug = meta.slug
        else:
            m = _POST_FILENAME_RE.match(md_path.stem)
            post_slug = m.group(2) if m else _slugify(md_path.stem)

        date_seg = dt.strftime("%Y%m%d")
        post_url = f"{prefix}{date_seg}/{post_slug}/"
        posts.append(
            BlogPost(
                slug=post_slug,
                title=meta.title,
                date=dt,
                type=meta.type,
                subtitle=meta.subtitle,
                summary=meta.summary,
                tags=meta.tags,
                category=meta.category,
                image=meta.image,
                image_alt=meta.image_alt,
                image_caption=meta.image_caption,
                author=meta.author or config.author.name,
                url=post_url,
                source_path=md_path,
                body_md=body,
            )
        )

    # Newest first for archive; link prev (older) / next (newer)
    posts.sort(key=lambda p: (p.date, p.slug), reverse=True)
    for idx, post in enumerate(posts):
        if idx > 0:
            post.next_post = posts[idx - 1]
        if idx + 1 < len(posts):
            post.prev_post = posts[idx + 1]

    tags_map: dict[str, list[BlogPost]] = {}
    for post in posts:
        for tag in post.tags:
            tags_map.setdefault(tag, []).append(post)

    return BlogWork(
        id=cfg.id,
        title=cfg.title,
        description=cfg.description,
        url=prefix,
        url_prefix=cfg.url_prefix,
        posts_per_page=cfg.posts_per_page,
        rss=cfg.rss,
        posts=posts,
        tags_map=tags_map,
    )


def _find_minisite_source(work_dir: Path) -> Path:
    for candidate in ("index.md", "manuscript.md", f"{work_dir.name}.md"):
        p = work_dir / candidate
        if p.exists():
            return p
    raise FileNotFoundError(f"No index.md or manuscript.md found in mini-site dir: {work_dir}")


def _load_minisite(
    work_id: str,
    work_dir: Path,
    url_prefix: str,
    base_url: str,
    title_override: str = "",
    subtitle_override: str = "",
    builder_override: str = "",
    *,
    site_root: Path | None = None,
    skipped_drafts: list[str] | None = None,
) -> MiniSiteWork | None:
    if not work_dir.exists():
        raise FileNotFoundError(f"Mini-site directory not found: {work_dir}")

    src_file = _find_minisite_source(work_dir)
    fm_dict, body = parse_frontmatter(src_file.read_text(encoding="utf-8"), src_file)
    meta = validate_model(MiniSiteMeta, fm_dict, src_file)
    if meta.publish_status == "draft":
        if skipped_drafts is not None and site_root is not None:
            skipped_drafts.append(src_file.relative_to(site_root).as_posix())
        return None

    resolved_id = meta.id or work_id
    title = meta.title or title_override or work_id.replace("-", " ").title()
    subtitle = meta.subtitle or subtitle_override
    builder = builder_override or meta.builder or "standard"
    full_url = base_url.rstrip("/") + url_prefix

    return MiniSiteWork(
        id=resolved_id,
        title=title,
        subtitle=subtitle,
        badge=meta.badge,
        builder=builder,
        url=full_url,
        url_prefix=url_prefix,
        source_dir=work_dir,
        source_file=src_file,
        body_md=body,
        meta=meta,
    )


def _load_catalog(cfg: CatalogCollectionConfig, site_root: Path) -> list[CatalogItem]:
    cat_path = site_root / cfg.source_file
    if not cat_path.exists():
        raise FileNotFoundError(f"Catalog file not found: {cat_path}")
    parsed = yaml.safe_load(cat_path.read_text(encoding="utf-8"))
    if parsed is None:
        return []
    if not isinstance(parsed, list):
        raise FrontMatterError(f"Expected list in catalog {cat_path}, got {type(parsed).__name__}.")
    return [validate_model(CatalogItem, item, cat_path) for item in parsed]


def discover_site_content(
    config: SiteConfig,
    site_root: Path,
    *,
    now: datetime | None = None,
    include_future: bool = False,
) -> SiteContent:
    """Discover and validate all configured collections, pages, and media assets."""
    content = SiteContent()
    base = config.site.base_url

    explicit_minisite_dirs: set[Path] = set()
    draft_collection_ids: set[str] = set()

    for col in config.collections:
        if isinstance(col, MiniSiteCollectionConfig):
            explicit_minisite_dirs.add((site_root / col.source_dir).resolve())
        if col.publish_status == "draft":
            content.skipped_drafts.append(f"site.yaml:collections[{col.id}]")
            draft_collection_ids.add(col.id)
            continue

        if isinstance(col, BlogCollectionConfig):
            content.blogs[col.id] = _load_blog(
                col,
                site_root,
                config,
                now=now,
                include_future=include_future,
                skipped_drafts=content.skipped_drafts,
                skipped_future=content.skipped_future,
            )
        elif isinstance(col, MiniSiteCollectionConfig):
            ms = _load_minisite(
                col.id,
                site_root / col.source_dir,
                col.url_prefix,
                base,
                title_override=col.title,
                subtitle_override=col.subtitle,
                builder_override=col.builder,
                site_root=site_root,
                skipped_drafts=content.skipped_drafts,
            )
            if ms is not None:
                content.minisites[col.id] = ms
        elif isinstance(col, SerialCollectionConfig):
            serial = load_serial(
                col,
                site_root,
                config.site.timezone,
                now=now,
                include_future=include_future,
                base_url=base,
                skipped_drafts=content.skipped_drafts,
                skipped_future=content.skipped_future,
            )
            if serial is not None:
                content.serials[col.id] = serial
        elif isinstance(col, CatalogCollectionConfig):
            content.catalogs[col.id] = _load_catalog(col, site_root)

    # Auto-discover additional mini-sites if configured
    if config.auto_discover_minisites:
        auto_root = site_root / config.auto_discover_minisites
        if auto_root.exists():
            for child in sorted(auto_root.iterdir()):
                if not child.is_dir() or _is_ignored_name(child.name):
                    continue
                if (
                    child.resolve() in explicit_minisite_dirs
                    or child.name in content.minisites
                    or child.name in draft_collection_ids
                ):
                    continue
                url_prefix = f"{config.minisites_url_prefix}{child.name}/"
                try:
                    ms = _load_minisite(
                        child.name,
                        child,
                        url_prefix,
                        base,
                        site_root=site_root,
                        skipped_drafts=content.skipped_drafts,
                    )
                except FileNotFoundError:
                    rel_child = child.relative_to(site_root).as_posix()
                    content.warnings.append(
                        f"Skipped auto-discovered mini-site '{rel_child}': "
                        f"no index.md, manuscript.md, or {child.name}.md found."
                    )
                    continue
                if ms is not None:
                    content.minisites[ms.id] = ms

    # Standalone pages
    if config.pages_dir:
        pages_path = site_root / config.pages_dir
        if pages_path.exists():
            for md_path in sorted(pages_path.glob("*.md")):
                if _is_ignored_name(md_path.name):
                    continue
                fm_dict, body = parse_frontmatter(md_path.read_text(encoding="utf-8"), md_path)
                p_meta = validate_model(PageMeta, fm_dict, md_path)
                if p_meta.publish_status == "draft":
                    content.skipped_drafts.append(md_path.relative_to(site_root).as_posix())
                    continue
                slug = p_meta.slug or _slugify(md_path.stem)
                page_url = f"{base.rstrip('/')}/{slug}/"
                content.pages.append(
                    StaticPage(
                        slug=slug,
                        title=p_meta.title,
                        subtitle=p_meta.subtitle,
                        description=p_meta.description,
                        url=page_url,
                        source_path=md_path,
                        body_md=body,
                    )
                )

    # Static media assets (e.g., assets/images)
    for media_rel in config.media_dirs:
        media_root = site_root / media_rel
        if not media_root.exists():
            continue
        for file_path in sorted(media_root.rglob("*")):
            if file_path.is_file() and not _has_ignored_part(file_path, media_root):
                rel_dest = file_path.relative_to(site_root).as_posix()
                content.media.append(MediaAsset(source_path=file_path, rel_dest=rel_dest))

    # Work-local non-markdown assets inside mini-sites and serials
    for ms in content.minisites.values():
        for item in sorted(ms.source_dir.rglob("*")):
            if (
                item.is_file()
                and item.suffix.lower() not in {".md", ".yaml", ".yml"}
                and not _has_ignored_part(item, ms.source_dir)
            ):
                rel_sub = item.relative_to(ms.source_dir).as_posix()
                rel_dest = f"{ms.url_prefix.lstrip('/')}{rel_sub}"
                content.media.append(MediaAsset(source_path=item, rel_dest=rel_dest))

    for serial in content.serials.values():
        for item in sorted(serial.source_dir.rglob("*")):
            if (
                item.is_file()
                and item.suffix.lower() not in {".md", ".yaml", ".yml"}
                and not _has_ignored_part(item, serial.source_dir)
            ):
                rel_sub = item.relative_to(serial.source_dir).as_posix()
                rel_dest = f"{serial.url_prefix.lstrip('/')}{rel_sub}"
                content.media.append(MediaAsset(source_path=item, rel_dest=rel_dest))

    # Build source_path -> compiled URL index for inter-document Markdown links
    for blog in content.blogs.values():
        for post in blog.posts:
            content.source_url_map[post.source_path.resolve()] = post.url
    for ms in content.minisites.values():
        content.source_url_map[ms.source_file.resolve()] = ms.url
        content.source_url_map[ms.source_dir.resolve()] = ms.url
    for serial in content.serials.values():
        content.source_url_map[serial.source_dir.resolve()] = serial.url
        serial_yaml = serial.source_dir / "serial.yaml"
        if serial_yaml.exists():
            content.source_url_map[serial_yaml.resolve()] = serial.url
        for ch in serial.timeline:
            content.source_url_map[ch.source_path.resolve()] = ch.url
    for page in content.pages:
        content.source_url_map[page.source_path.resolve()] = page.url

    return content
