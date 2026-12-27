---
name: authorpress
description: >-
  Use this skill when working with the AuthorPress static publishing engine:
  scaffolding or configuring multi-author sites (`site.yaml`), authoring blogs,
  standalone mini-sites, or serialized fiction, writing prose or in-code
  accordions, building custom archetype plugins, running delta builds and OPSEC
  audits, or wiring reusable multi-CDN GitHub Actions workflows.
---

# Working with AuthorPress

AuthorPress is a pure-Python 3.13 static publishing engine (`markdown-it-py`, `Pygments`, `Jinja2`, `Pydantic v2`, `Pillow`) for multi-author websites (blogs, mini-sites, serialized stories) deployed independently to CDNs.

## 1. Installation & Environment Setup

AuthorPress requires **Python 3.13+** (zero Ruby or Node.js dependencies). Because `.venv/` is gitignored, create a virtual environment first before installing.

### A. Author Content Repo (No Local Clone of `authorpress`)

```bash
# 1. Create and use a Python 3.13 virtual environment
python -m venv .venv

# 2a. Install from PyPI (once published)
.venv/Scripts/pip install authorpress          # Linux/macOS: .venv/bin/pip install authorpress

# 2b. In the meantime, install directly from GitHub (pin a tag/branch for stability)
.venv/Scripts/pip install "git+https://github.com/neolaw84/authorpress.git@main"
```

### B. Developing Inside the `authorpress` Engine Repo

```bash
# 1. Create .venv (gitignored, so not present after cloning)
python -m venv .venv

# 2. Install editable package + dev tools
.venv/Scripts/pip install -e ".[dev]"          # Linux/macOS: .venv/bin/pip install -e ".[dev]"

# 3. Lint & test with mandatory >= 80% coverage gate
.venv/Scripts/ruff check src tests
.venv/Scripts/pytest tests --cov=authorpress --cov-report=term-missing --cov-fail-under=80
```

## 2. Author Site CLI Workflow

```bash
# Scaffold a new author content repo (presets: two-blogs-serial | single-blog-minisites | minimal)
# Day 0 CDNs: cloudflare | aws | gcp | bunny
authorpress init my-author-site --preset two-blogs-serial --cdn cloudflare

# Create dated blog post or next numbered serial chapter (defaults to publish_status: "draft"; pass --publish for "publish")
authorpress new post <blog-id> "Post Title" --root my-author-site
authorpress new chapter <serial-id> "Chapter Title" --volume 1 --root my-author-site

# Incremental delta build (skips unchanged pages & never overwrites unchanged media)
authorpress build --root my-author-site --emit-changed-urls changed.json
authorpress build --root my-author-site --full            # Force full rebuild
authorpress build --root my-author-site --include-future  # Preview future-dated posts/chapters

# Pre-deploy OPSEC, EXIF, denylist, link integrity, and CSS separation audit
authorpress audit --root my-author-site --denylist "realname,personal@email"

# Local preview server with watchfiles incremental rebuild
authorpress serve --root my-author-site --port 4000
```

## 3. Declarative `site.yaml` Topology

Author identity, domain, navigation, theme, integrations, and collections are 100% parameterizable in `site.yaml` (validated by `src/authorpress/config/models.py`):

- **Navigation layouts**: `topbar`, `sidebar`, or `hybrid` (`navigation.layout`). Sidebar serial items support `show_serial_anchors: true`.
- **Drafts & Ignore Rules**:
  - Any file or folder starting with `_` (e.g., `content/_drafts/`, `_notes.md`, `_wip-work/`) or `.` is completely ignored across discovery and media sync.
  - Markdown frontmatter, `serial.yaml`, `volume.yaml`, and every first-class collection in `site.yaml` (`blog`, `minisite`, `serial`, `catalog`) use `publish_status: "draft" | "publish"` (defaults to `"publish"` when omitted; `init` and `new` scaffold `publish_status: "draft" # change to "publish" when ready`). Legacy `draft:` keys raise `FrontMatterError`.
  - Future-dated blog posts (`date > now`) and serial chapters (`publish_date > now`) are gated out unless `--include-future` is passed.
- **Collections** (`collections:` discriminated by `type`):
  - `blog`: Chronological posts (`YYYY-MM-DD-slug.md`), pagination, tag archives, per-blog Atom feed (`/feed.xml`). Supports 0..N independent blogs per site.
  - `minisite`: Standalone distraction-free reader (`index.md` or `manuscript.md`). Use `auto_discover_minisites: "content/works"` to auto-register folders (incomplete folders emit a build warning and skip cleanly), or declare explicitly with `builder: "standard" | "dossier" | "<custom>"`.
  - `serial`: Multi-volume serialized story (`serial.yaml`, `vol-XX/volume.yaml`, `vol-XX/ch-XXX.md`). Automatically computes and surfaces 3 mandatory anchors:
    1. `entry_chapter` (Vol. 1, Ch. 1)
    2. `current_volume_start` (Current Volume, Ch. 1 — `"auto"` or explicit volume slug)
    3. `latest_chapter` (`latest_strategy: "sequence" | "date"`)
  - `catalog`: External/commercial books YAML list with optional excerpt modal HTML.
- **Themes & CSS**: Presets `slate-amber`, `archival-ink`, `minimal-mono` (`default_mode: dark | light | sepia`). Author overrides go in `theme.custom_css` inside `@layer custom { ... }`. **Never add inline `<style>` tags or `style="..."` attributes** to templates or builders (`authorpress audit` fails on inline CSS, and warns on WIP/stub markers in prose).
- **Integrations**: Optional `integrations.google_fonts_url`, `mermaid_mode` (`cdn | bundled | disabled`, with `bundled` loading local `assets/js/mermaid.min.js` or `integrations.mermaid_bundle_path` with zero CDN fallback; re-renders on theme toggle and lazily renders inside `<details>` accordions), `adsense_client_id`, `head_scripts`, and `ads_txt`.

## 4. Markdown, Code & Universal Accordion Syntax

All blogs, mini-sites, and serial chapters share one unified `MarkdownEngine` (`src/authorpress/markdown/`):

1. **Prose Accordion** (nestable with `::::`, full Markdown + code inside):
   ```markdown
   :::accordion[Thinking Process: Attrition Model]{variant="thought" badge="TRACE" open=false}
   Inner **Markdown**, lists, or fenced code blocks.
   :::
   ```
2. **Whole Code Block Accordion**:
   ````markdown
   ```python {title="solver.py" accordion="Show full solver" open=false linenos=true hl_lines="2"}
   ...
   ```
   ````
3. **Partial In-Code Folding** (preserves multi-line Pygments state, line numbers, and clean Copy-to-Clipboard):
   - Comment-prefixed (`#`, `//`, `--`, `;`, `/* */`, `<!-- -->`) in programming languages:
     ```python
     # >>> accordion: Constants {badge="DATA"}
     ALPHA = 0.0412
     # <<< accordion
     ```
   - **Bare markers** (no comment prefix) in `terminal`, `syslog`, or `text` blocks:
     ```terminal
     >>> accordion: Agent Thought Trace {badge="AGENT_THOUGHT_TRACE"}
     Current Burn Rate: 5,000 tons/day.
     <<< accordion
     ```
4. **Inter-Document Links**: Authors can link between blogs, mini-sites, and serial chapters using either relative source paths (`[See essay](../articles/2026-10-10-cold-chain-telemetry.md#section)`) or site-root-relative URLs (`/works/iron-archive/`). `MarkdownEngine` automatically resolves `.md` targets to compiled URLs (preserving `#fragment` anchors) and prefixes root-relative links/images with `site.base_url`.

## 5. Extending AuthorPress (Open/Closed Plugins)

- **Custom Mini-Site Builders**: Subclass `BaseBuilder` (`src/authorpress/builders/base.py`), call `register_builder("my-type", MyBuilder)`, and list the file under `plugins: ["plugins/my_builder.py"]` in `site.yaml`. Keep archetype styling in external CSS linked via `extra_stylesheets`. Reference implementation: `src/authorpress/builders/dossier_builder.py`.
- **Custom Fence Renderers**: Register a `FenceRenderer` via `register_fence_renderer("lang", renderer)` in `src/authorpress/markdown/fences.py`.

## 6. Delta Builds, Media Hygiene & Multi-CDN CI/CD

- **Delta Build Invariants**: `.authorpress-cache/manifest.json` tracks SHA-256 hashes of inputs and outputs. `sync_media_file()` (`src/authorpress/delta/media.py`) strips EXIF/IPTC/XMP via Pillow and **never overwrites** existing destination media when hashes match.
- **Reusable Author Workflows** (`.github/workflows/deploy-*.yml`, `on: workflow_call`):
  - `deploy-cloudflare.yml` (Pages / R2)
  - `deploy-aws.yml` (S3 + CloudFront, secretless OIDC `id-token: write`)
  - `deploy-gcp.yml` (Cloud Storage + Cloud CDN, secretless OIDC)
  - `deploy-bunny.yml` (Bunny Storage + BunnyCDN checksum sync + edge purge)
- **Validation**: After editing engine code or templates, always run `ruff check src tests`, `pytest --cov=authorpress --cov-fail-under=80`, and `authorpress audit` on built fixtures (`examples/author-a-dual-blog-serial` and `examples/author-b-single-blog-five`).
