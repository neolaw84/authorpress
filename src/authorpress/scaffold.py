"""Scaffolding helpers for `authorpress init` and `authorpress new`."""

from __future__ import annotations

import re
from datetime import datetime
from importlib import resources
from pathlib import Path

from .config import load_site_config
from .config.models import BlogCollectionConfig, SerialCollectionConfig
from .content.frontmatter import get_zone

_DRAFT_STATUS_LINE = 'publish_status: "draft" # change to "publish" when ready'


def _slugify(value: str) -> str:
    slug = re.sub(r"[^\w\s-]", "", value.lower()).strip()
    slug = re.sub(r"[\s_]+", "-", slug)
    return slug or "entry"


_PRESETS: dict[str, str] = {
    "two-blogs-serial": """site:
  title: "Author Name — Essays & Serials"
  domain: "https://example.org"
  timezone: "UTC"
  storage_prefix: "ap_"

author:
  name: "Author Pseudonym"
  tagline: "Speculative Fiction & Technical Essays"
  bio: "Independent author publishing directly to readers."
  copyright: "2026 Author Pseudonym"

opsec:
  strip_exif: true
  emit_generator_meta: false

theme:
  preset: "slate-amber"
  default_mode: "dark"
  custom_css:
    - "assets/css/custom.css"

navigation:
  layout: "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Articles"
      collection: "articles"
    - label: "Short Stories"
      collection: "short-stories"
    - label: "Serial"
      collection: "main-serial"
  sidebar:
    show_on: ["home", "blog", "archive"]
    sections:
      - heading: "Blogs"
        items:
          - collection: "articles"
          - collection: "short-stories"
      - heading: "Serials"
        items:
          - collection: "main-serial"
            show_serial_anchors: true

collections:
  - id: "articles"
    type: "blog"
    title: "Articles"
    source_dir: "content/articles"
    url_prefix: "/articles/"
    rss: true
  - id: "short-stories"
    type: "blog"
    title: "Short Stories"
    source_dir: "content/short-stories"
    url_prefix: "/stories/"
    rss: true
  - id: "main-serial"
    type: "serial"
    title: "Chronicles of the Grid"
    source_dir: "content/serials/chronicles"
    url_prefix: "/works/chronicles/"
    schedule: "Tuesdays & Fridays"
    rss: true
  - id: "field-manual"
    type: "minisite"
    title: "Field Manual"
    source_dir: "content/works/field-manual"
    url_prefix: "/works/field-manual/"

homepage:
  sections:
    - type: "hero"
      headline: "Stories and essays built from first principles."
      lead: "Independent publishing."
    - type: "serial_spotlight"
      collection: "main-serial"
    - type: "works_grid"
      title: "Mini-Sites"
      collections: ["field-manual"]
    - type: "recent_posts"
      collection: "articles"
      limit: 4
    - type: "recent_posts"
      collection: "short-stories"
      limit: 4
""",
    "single-blog-minisites": """site:
  title: "Author Name — Novellas & Field Notes"
  domain: "https://example.org"
  timezone: "UTC"
  storage_prefix: "ap_"

author:
  name: "Author Pseudonym"
  tagline: "Novellas & Process Fiction"
  bio: "Independent author."

theme:
  preset: "archival-ink"
  default_mode: "light"
  custom_css:
    - "assets/css/custom.css"

navigation:
  layout: "topbar"
  topbar:
    - label: "Works"
      url: "/#works"
    - label: "Blog"
      collection: "blog"

auto_discover_minisites: "content/works"

collections:
  - id: "blog"
    type: "blog"
    title: "Field Notes"
    source_dir: "content/blog"
    url_prefix: "/blog/"
    rss: true
""",
    "minimal": """site:
  title: "Minimal Author Hub"
  domain: "https://example.org"
author:
  name: "Author Pseudonym"
collections:
  - id: "blog"
    type: "blog"
    title: "Blog"
    source_dir: "content/blog"
    url_prefix: "/blog/"
""",
}


def init_site(
    target_dir: Path,
    *,
    preset: str = "single-blog-minisites",
    cdn: str = "cloudflare",
) -> Path:
    """Scaffold a new author content repository at target_dir."""
    root = target_dir.resolve()
    if (root / "site.yaml").exists():
        raise FileExistsError(f"site.yaml already exists in {root}")

    root.mkdir(parents=True, exist_ok=True)
    (root / "site.yaml").write_text(_PRESETS[preset], encoding="utf-8")
    (root / ".gitignore").write_text("dist/\n.authorpress-cache/\n", encoding="utf-8")
    (root / "assets" / "images").mkdir(parents=True, exist_ok=True)
    (root / "assets" / "css").mkdir(parents=True, exist_ok=True)
    (root / "assets" / "css" / "custom.css").write_text(
        "@layer custom {\n  /* Override --ap-* CSS tokens here */\n}\n", encoding="utf-8"
    )
    drafts_dir = root / "content" / "_drafts"
    drafts_dir.mkdir(parents=True, exist_ok=True)
    (drafts_dir / "README.md").write_text(
        "# Private Drafts Workspace\n\n"
        "Any files or folders placed in `content/_drafts/` (or any file/folder prefixed with `_`)\n"
        "are ignored during `authorpress build` and never published.\n",
        encoding="utf-8",
    )

    today = datetime.now().strftime("%Y-%m-%d")
    if preset == "two-blogs-serial":
        for folder in ("articles", "short-stories"):
            d = root / "content" / folder
            d.mkdir(parents=True, exist_ok=True)
            (d / f"{today}-welcome.md").write_text(
                f'---\ntitle: "Welcome to {folder.title()}"\ndate: {today}\n'
                f"{_DRAFT_STATUS_LINE}\n---\nHello world.\n",
                encoding="utf-8",
            )
        s_dir = root / "content" / "serials" / "chronicles" / "vol-01"
        s_dir.mkdir(parents=True, exist_ok=True)
        (s_dir / "volume.yaml").write_text('number: 1\ntitle: "Volume I"\n', encoding="utf-8")
        (s_dir / "ch-001.md").write_text(
            f'---\nnumber: 1\ntitle: "First Signal"\npublish_date: {today}\n'
            f"{_DRAFT_STATUS_LINE}\n---\nChapter 1.\n",
            encoding="utf-8",
        )
        ms = root / "content" / "works" / "field-manual"
        ms.mkdir(parents=True, exist_ok=True)
        (ms / "index.md").write_text(
            f'---\ntitle: "Field Manual"\n{_DRAFT_STATUS_LINE}\n---\n'
            "# Section 1\n\nStarter mini-site.\n",
            encoding="utf-8",
        )
    else:
        b = root / "content" / "blog"
        b.mkdir(parents=True, exist_ok=True)
        (b / f"{today}-hello-world.md").write_text(
            f'---\ntitle: "Hello World"\ndate: {today}\n'
            f"{_DRAFT_STATUS_LINE}\n---\nFirst entry.\n",
            encoding="utf-8",
        )
        if preset == "single-blog-minisites":
            ms = root / "content" / "works" / "sample-novella"
            ms.mkdir(parents=True, exist_ok=True)
            (ms / "index.md").write_text(
                f'---\ntitle: "Sample Novella"\n{_DRAFT_STATUS_LINE}\n---\n'
                "# Chapter 1\n\nOpening lines.\n",
                encoding="utf-8",
            )

    # Copy Option B reusable caller workflow for chosen CDN
    wf_dir = root / ".github" / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    caller_src = resources.files("authorpress").joinpath("workflows").joinpath(f"{cdn}.yml")
    (wf_dir / "publish.yml").write_text(caller_src.read_text(encoding="utf-8"), encoding="utf-8")
    return root


def create_post(site_root: Path, blog_id: str, title: str, *, publish: bool = False) -> Path:
    """Create a new dated blog post Markdown file inside blog_id's source_dir."""
    cfg = load_site_config(site_root)
    col = cfg.get_collection(blog_id)
    if not isinstance(col, BlogCollectionConfig):
        raise ValueError(f"'{blog_id}' is not a configured blog collection.")

    now = datetime.now(get_zone(cfg.site.timezone))
    date_prefix = now.strftime("%Y-%m-%d")
    slug = _slugify(title)
    target_dir = site_root / col.source_dir
    target_dir.mkdir(parents=True, exist_ok=True)
    out_path = target_dir / f"{date_prefix}-{slug}.md"
    if out_path.exists():
        raise FileExistsError(f"Post already exists: {out_path}")

    status_line = 'publish_status: "publish"' if publish else _DRAFT_STATUS_LINE
    out_path.write_text(
        f'---\ntitle: "{title}"\ndate: {now.strftime("%Y-%m-%d %H:%M")}\n'
        f'{status_line}\ntype: "Post"\ntags: []\nsummary: ""\n---\n\nWrite your post here.\n',
        encoding="utf-8",
    )
    return out_path


def create_chapter(
    site_root: Path, serial_id: str, title: str, *, volume: int = 1, publish: bool = False
) -> Path:
    """Create the next numbered chapter Markdown file inside a serial's volume directory."""
    cfg = load_site_config(site_root)
    col = cfg.get_collection(serial_id)
    if not isinstance(col, SerialCollectionConfig):
        raise ValueError(f"'{serial_id}' is not a configured serial collection.")

    vol_dir = site_root / col.source_dir / f"vol-{volume:02d}"
    vol_dir.mkdir(parents=True, exist_ok=True)
    vol_yaml = vol_dir / "volume.yaml"
    if not vol_yaml.exists():
        vol_yaml.write_text(
            f'number: {volume}\ntitle: "Volume {volume}"\nstatus: "ongoing"\n',
            encoding="utf-8",
        )

    existing = sorted(vol_dir.glob("ch-*.md"))
    next_num = len(existing) + 1
    out_path = vol_dir / f"ch-{next_num:03d}.md"
    while out_path.exists():
        next_num += 1
        out_path = vol_dir / f"ch-{next_num:03d}.md"

    now = datetime.now(get_zone(cfg.site.timezone))
    status_line = 'publish_status: "publish"' if publish else _DRAFT_STATUS_LINE
    out_path.write_text(
        f'---\nnumber: {next_num}\ntitle: "{title}"\n'
        f'publish_date: {now.strftime("%Y-%m-%d")}\n{status_line}\n'
        'author_note: ""\n---\n\nChapter prose here.\n',
        encoding="utf-8",
    )
    return out_path
