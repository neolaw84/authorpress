# AuthorPress — Multi-Author Static Publishing Engine

**Architecture, First-Principles Requirements Specification & Development Plan**

> **Project Directory**: `authorpress`  
> **Runtime**: Pure Python 3.13 (`.venv` provisioned from Conda `py313`) — **zero Ruby or Node.js dependencies**  
> **Target Use Case**: Multi-author static websites (blogs, standalone mini-sites, and serialized fiction) built via GitHub Actions CI/CD and deployed independently to arbitrary CDNs with strong pseudonymity/OPSEC guarantees.

---

## 1. Executive Summary & Lessons from `edward-law`

### 1.1 First-Principles Problem Statement

What *is* an author website, stripped down to first principles?

An author website is a **deterministic compilation pipeline** that transforms **plain-text creative & technical manuscripts** (Markdown + structured metadata + minimal static media) into **fast, durable, accessible, self-contained HTML/CSS reading experiences**, hosted behind a CDN decoupled from the author's personal identity.

When serving **multiple authors** — especially pseudonymous authors who require operational security (OPSEC) against doxxing, social backlash, or political risk — four foundational invariants emerge:

1. **Identity Isolation**: The publishing infrastructure must completely decouple *who writes/builds* (private GitHub repository + CI runner) from *where and how it is served* (independent CDN account/domain), while scrubbing accidental metadata leaks (EXIF, local paths, git emails, generator signatures).
2. **Configuration Over Forking**: Author-specific identity, domains, navigation layout (top bar and/or side column), CSS theming, and content topology (1 blog vs. 2 blogs, 0 serials vs. N serials, N standalone mini-sites) must be **100% declarative (`site.yaml`)**, never hardcoded in templates or Python scripts.
3. **Single Unified Content Pipeline**: Blogs, mini-sites, and serialized chapters share the exact same Markdown, syntax-highlighting, diagram, and interactive accordion semantics. Authors learn *one* syntax once.
4. **Incremental / Delta Determinism**: Adding a twice-weekly serial chapter or a single blog post must only rebuild and re-upload affected HTML/feeds — never overwriting or clobbering existing images/media on disk or on the CDN edge.

### 1.2 Architectural Audit of `edward-law` (What to Keep vs. What to Replace)

Analyzing the existing `edward-law` repository reveals several strong patterns worth preserving, alongside structural limitations that prevent multi-author reuse:

| Area | `edward-law` Current Implementation | Verdict | AuthorPress First-Principles Evolution |
| :--- | :--- | :--- | :--- |
| **Runtime** | Dual runtime: Ruby 3.1 (Jekyll + Kramdown + Rouge) for hub/blog + Python 3.12 (`markdown`, `pyyaml`) for mini-sites | **Replace** | **Single pure-Python 3.13 runtime** (`markdown-it-py`, `Pygments`, `Jinja2`, `Pydantic`). Eliminates Ruby/Nokogiri/Bundler friction, halves CI time, unifies Markdown rendering everywhere. |
| **Author Parameterization** | Hardcoded `"Edward K. Law"`, `"edwardlaw.dev"`, `localStorage` key `edwardlaw_theme`, single `/blog/` nav links in `_includes/header.html`, `_layouts/post.html`, `scripts/templates/reader.html` | **Replace** | **100% declarative `site.yaml`** validated by Pydantic v2. Zero hardcoded author strings anywhere in engine code or templates. |
| **Collections Topology** | Fixed: 1 blog (`_posts/`), flat single-file mini-sites (`works/<slug>/index.md`), `_data/books.yml` | **Evolve** | **Arbitrary typed collections**: `0..N` blogs, `0..N` standalone mini-sites, `0..N` multi-volume serialized stories, `0..N` external/commercial catalog items. |
| **Accordions** | Hardcoded text-matching regex in `anana_builder.py` (`if "ANALYZING GLOBAL STOCKPILES" in block:`) outputting `<details class="thought-accordion">` | **Evolve** | **First-class Markdown Accordion Construct** usable anywhere in **both prose Markdown AND inside syntax-highlighted code blocks**, compiling to semantic HTML5 `<details>/<summary>`. |
| **Code Formatting** | Rouge (only in Jekyll posts) + bespoke regex log highlighter (only in `anana_builder.py`) + unhighlighted `<pre><code>` (in `standard_builder.py`) + client-side Mermaid | **Replace** | **Unified Pygments engine (500+ languages)** + pluggable **Fence Renderer Registry** (`mermaid`, `terminal`/`syslog`, `math`, custom lexers) across blogs, mini-sites, and serials. |
| **CSS Separation** | External CSS for hub/blog, but **~500 lines of inline `<style>`** in `reader.html` and **~1,500 lines of CSS inside Python strings** in `anana_builder.py` | **Replace** | **Strict CSS separation**: Zero inline `<style>` blocks or `style="..."` attributes. Layered external CSS (`@layer`) + CSS Custom Property tokens + author overrides. |
| **Delta Builds** | Full rebuild & `shutil.copy2` unconditional overwrite of assets on every run | **Replace** | **SHA-256 content-addressed build manifest** + dependency graph invalidation + strict **no-overwrite media sync** + CDN delta upload. |
| **Bespoke Artistic Builders** | Open/Closed `BaseBuilder` + `BUILDER_REGISTRY` (`standard`, `anana`) | **Keep & Refine** | Retain Open/Closed plugin architecture (`ArchetypeBuilder`), upgraded to use Jinja2 + external CSS + shared Markdown/Accordion pipeline. |
| **Reader UX** | Floating TOC with scroll-spy, mobile hamburger drawer, Dark/Light/Sepia themes, serif/sans toggle, A-/A+ font size, reading progress bar | **Keep & Refine** | Preserve and extend to serialized stories (adding 3-anchor quick-nav, volume/chapter drawer, client-side reading bookmark). |

---

## 2. Complete Requirements Specification

### 2.1 Functional Requirements (FR)

#### FR-01: Declarative Author & Site Parameterization
- Every author website is driven by a single validated `site.yaml` manifest (optionally split into `config/*.yaml` for large sites).
- Parameterizable fields include:
  - **Identity**: `name` (or pseudonym), `handle`, `tagline`, `bio_short`, `bio_long` (Markdown), `copyright`, `storage_prefix` (for `localStorage` keys), optional `social_links`, optional `contact`.
  - **Domain & URLs**: `domain`, `base_url` (supports root `/` or subpath `/prefix/`), `language` (`en`, `my`, `zh`, etc.), `timezone`.
  - **Theme & Styling**: `theme_preset`, `available_themes` (`dark`, `light`, `sepia`), `default_theme`, `custom_css` list, `syntax_theme`, `fonts` (`system` | `self_hosted` | `external`).
  - **Homepage Composition**: Ordered list of declarative widgets/sections (`hero`, `serial_spotlight`, `collection_grid`, `recent_posts`, `about`, `markdown_block`).

#### FR-02: Parameterizable Navigation (Top Bar & Side Column)
- Navigation layout is configurable per site (and optionally per layout):
  - `mode: topbar` — Horizontal top navigation bar (collapsing into a mobile drawer).
  - `mode: sidebar` — Persistent left/right navigation column (collapsing into a mobile drawer).
  - `mode: hybrid` — Top bar for primary destinations + side column for section/collection trees.
- Navigation entries are fully declarative in `site.yaml`:
  - Direct links to any configured blog, mini-site, serial, custom page, or external URL.
  - Optional nested groups/dropdowns (e.g., "Works" grouping multiple mini-sites and serials).
  - Optional dynamic shortcut bindings for serialized stories (e.g., auto-injecting "Latest Chapter" badge).

#### FR-03: Multi-Collection Architecture (Blogs, Mini-Sites, Serials, External Catalog)
- The engine must support **any arbitrary combination** of collections defined in `site.yaml`:
  - **Scenario A (Verified Target)**: 2 separate blogs (`articles` at `/articles/`, `short-stories` at `/stories/`) + 3 mini-sites (1 serialized story + 2 standalone mini-sites).
  - **Scenario B (Verified Target)**: 1 blog (`blog` at `/blog/`) + 5 standalone mini-sites (0 serialized).
  - **Scenario C (Extensible)**: 0 blogs + 2 serialized stories + external commercial books (Kindle/Print) with excerpt modals.
- **Blog Collection (`type: blog`)**:
  - Chronological posts with date, tags, optional categories, summary, reading time, word count, prev/next navigation scoped *within that specific blog*, tag archive pages, optional pagination, and dedicated per-blog RSS/Atom feed.
- **Standalone Mini-Site Collection (`type: minisite`)**:
  - Single-page or multi-section distraction-free web reading app mounted at `/works/<slug>/` (or any configured `url_prefix`).
  - Supports `builder: standard` (default continuous-scroll reader with TOC, themes, typography controls, progress bar) or custom registered builders (e.g., `dossier`).
- **Serialized Story Collection (`type: serial`)**:
  - Multi-volume, multi-chapter reading experience (detailed in FR-06).
- **Commercial / External Catalog (`type: catalog`)**:
  - External links (Amazon, Gumroad, Kobo, etc.) rendered as unified showcase cards with optional Markdown-authored excerpt modals.

#### FR-04: Unified Markdown & Language-Aware Code Formatting
- Identical Markdown compilation pipeline across **blogs**, **mini-sites**, **serial chapters**, and **custom pages**.
- Standard GFM + Authoring extensions: headings with deterministic anchor IDs, tables, footnotes, definition lists, typographic smart quotes/dashes (configurable), scene breaks (`***` → semantic ornamental divider), attributes (`{.class #id}`), blockquotes/callouts.
- **Code Block Formatting**:
  - Build-time syntax highlighting via **Pygments** based on the declared fence language (`python`, `rust`, `sql`, `bash`, `json`, `yaml`, `diff`, `c`, `html`, `css`, `log`, etc.).
  - Styled exclusively via external CSS token classes (`syntax.css`), automatically adapting to Dark / Light / Sepia themes.
  - Optional fence metadata header: language label, `title="filename.py"`, `linenos=true`, `hl_lines="3,5-7"`, and clean Copy-to-Clipboard button.
  - **Pluggable Fence Renderer Registry** for special languages:
    - `mermaid` → rendered as diagram container (client-side progressive enhancement with local/self-hosted or CDN Mermaid bundle, or optional build-time SVG hook).
    - `terminal` / `syslog` → domain-specific log/CLI syntax lexer (inspired by `anana-incident` timestamps, log levels, subsystems).
    - `math` / `latex` → optional KaTeX rendering block.
    - Unrecognized or bare fences → graceful plaintext `<pre><code>` fallback (never crashes build).

#### FR-05: Universal Accordion Construct (Normal Markdown AND Inside Code Blocks)
- Referenced directly from `anana-incident`'s `<details class="thought-accordion">` pattern (where Dr. Kyi's AI agent reasoning traces expand/collapse inline inside a terminal session).
- Must work cleanly in **three contexts**:
  1. **Normal Markdown Prose (Block Container)**:
     - Fenced container syntax (`:::accordion[Title]{...}` ... `:::`), nestable via fence length (`::::` wrapping `:::`).
     - Body supports **full Markdown**: paragraphs, lists, tables, footnotes, images, nested accordions, and fenced code blocks.
     - Optional attributes: `open=true|false` (default `false`), `badge="LABEL"`, `variant="default|thought|spoiler|note|code"`, `id="custom-anchor"`.
  2. **Whole Code Block Accordion (Fence Attribute Shorthand)**:
     - Collapses an entire syntax-highlighted code block behind an accordion summary bar (e.g., ```` ```python {accordion="Show full solver" open=false} ````).
  3. **In-Code Collapsible Regions (Partial Folding Inside Code)**:
     - Authors can fold *specific sections* inside a fenced code block (e.g., verbose imports, helper boilerplate, or an `[AGENT_THOUGHT_TRACE]` inside a terminal/log block) while keeping surrounding code visible and syntax-highlighted.
     - Supported via language-friendly region markers (`>>> accordion: Title` ... `<<< accordion`, optionally prefixed with `#`, `//`, `--`, `/*`, `<!--`, or bare inside `log`/`terminal`/`text` fences).
     - **Critical correctness requirement**: Multi-line syntax highlighting state (strings, block comments, indentation, line numbers) must remain intact across fold boundaries, and Copy-to-Clipboard must copy clean underlying code without accordion UI text.
- **HTML Output Contract**:
  - Compiles to native semantic HTML5 `<details>` + `<summary>` elements.
  - **Zero JavaScript required** to open/close; fully keyboard accessible (`Enter`/`Space`), screen-reader friendly, and CSS-animatable/stylable via external CSS.

#### FR-06: Serialized Stories & Three-Anchor Navigation
- Supports ongoing stories published on a regular cadence (weekly, twice-weekly, irregular) organized into **Volumes** and **Chapters**.
- **Mandatory Three Quick-Access Entry Points** (automatically computed at build time from published chapters and surfaced prominently on the Homepage Card, Serial Landing Page, and Chapter Reader Header/Drawer):
  1. **First Chapter of Volume 1** (*Start from the Beginning* — `entry_chapter`).
  2. **First Chapter of the Current Volume** (*Start Current Volume* — `current_volume_first_chapter`).
  3. **Latest Published Chapter** (*Read Latest* — `latest_chapter`).
- **Smart Edge-Case Handling**:
  - If the serial currently has only 1 volume, the UI gracefully avoids visual clutter (e.g., collapsing or labeling "Start Reading" and "Latest Chapter" cleanly, or keeping all 3 with clear labels when configured).
  - If a chapter has `draft: true` or `publish_date` in the future (relative to build timestamp in site timezone), it is **excluded** from build output, TOC, feeds, and anchor calculations — enabling authors to pre-write and schedule twice-weekly releases via GitHub Actions cron!
  - `current_volume` can be explicitly pinned in `serial.yaml` OR automatically inferred as the highest-numbered volume containing at least one published chapter.
- **Reader Ergonomics for Serials**:
  - Prev / Next chapter links that seamlessly bridge volume boundaries (e.g., Vol. 1 Final Chapter → Vol. 2 Chapter 1, with a volume transition callout).
  - Volume-grouped collapsible Table of Contents (auto-expanding the reader's current volume).
  - Client-side `localStorage` reading bookmark (*"Continue Reading: Vol. 2, Ch. 14"* — strictly local, zero tracking).
  - Dedicated per-serial RSS/Atom feed so subscribers get notified on every chapter release.
  - Optional per-chapter **Author's Note** (top/bottom) rendered using the Accordion construct or clean callout styling.

#### FR-07: Delta Build & Strict No-Overwrite Asset Pipeline
- **Incremental Build Engine**:
  - Tracks SHA-256 hashes of all inputs (config, templates, CSS, Markdown sources, media assets) and build outputs in `.authorpress-cache/manifest.json`.
  - Computes a **Build Dependency Graph**:
    - Editing a single chapter only recompiles that chapter, its immediate Prev/Next neighbor chapters (if title/link changed), the serial's TOC/landing/RSS, and the hub homepage (only if serial card summary/latest chapter changed).
    - Editing a blog post only recompiles that post, its Prev/Next neighbors, that blog's archive/tag pages/RSS, and homepage recent-posts (if affected).
    - Editing a template or `site.yaml` selectively invalidates only dependent pages.
- **Non-Destructive Media / Image Handling (Strict No-Overwrite Rule)**:
  - Before writing any image or binary media asset to `dist/`, check if the target file already exists and matches the source SHA-256 hash (recorded in manifest or verified on disk).
  - If unchanged: **SKIP write completely** — do not overwrite, do not truncate, do not modify `mtime`.
  - Provide `--preserve-existing-media` mode (enabled by default) and `--full-rebuild` escape hatch for clean builds.
  - HTML/CSS/JS outputs also use `write_if_changed()` (compare byte digest before writing) so unchanged HTML files keep their original `mtime` and avoid unnecessary CDN invalidations.
- **Orphan Pruning**:
  - Track every output path owned by the engine in `manifest.json`; delete stale generated HTML pages when a source post/chapter is removed or renamed, while never touching untracked external files or unchanged media.
- **CDN Delta Sync**:
  - CI/CD workflows restore cached `dist/` + `.authorpress-cache/` (or diff against remote CDN checksums) and upload **only modified/added files**, ensuring existing images on the CDN are never overwritten.

#### FR-08: Strict Separation of Styling into External CSS
- **Zero inline `<style>` tags** in generated HTML pages (no repeating 500-line styles in every mini-site or chapter!).
- **Zero `style="..."` inline attributes** in templates or builders.
- Modular, layered external CSS (`@layer reset, tokens, base, components, reader, syntax, custom`).
- Author customization via:
  - Choosing a built-in theme preset (`slate-amber`, `archival-ink`, `editorial-clean`).
  - Overriding CSS Custom Properties in an author-local `assets/css/theme-overrides.css`.
  - Adding archetype-specific stylesheets (e.g., `assets/css/dossier.css`) linked only on pages using that archetype.

---

### 2.2 Non-Functional Requirements (NFR) — Pseudonymity, Integrations & Operations

#### NFR-01: Reader-Facing Pseudonymity (Identity Separation)
- **Threat Model**: Website readers should not be able to easily guess or trace the real identity of a pseudonymous writer (or link separate pen names back to the same GitHub account).
- **Repository ↔ Hosting Decoupling**: Author content lives in a **private GitHub repository**; GitHub Actions builds static `dist/` and deploys to an **independent CDN** (AWS S3+CloudFront, GCP Storage+CDN, Azure, Cloudflare Pages/R2, BunnyCDN, Netlify). Readers only see the author's CDN domain — no public `<username>.github.io` CNAME, no public commit history, and no cross-author repo linkage.
- **Metadata Hygiene**:
  - Strip EXIF/IPTC/XMP metadata (camera/OS/GPS/author tags) from images during the build pipeline so personal details aren't accidentally published.
  - Never emit local filesystem paths, OS usernames, or git commit emails into HTML, RSS, or sitemaps.
  - Built-in `authorpress audit` command verifies zero EXIF residue, zero forbidden strings (e.g., optional denylist of real name/handle), and zero broken internal links before deployment.

#### NFR-02: Third-Party Scripts, Fonts & Monetization (Author-Configurable)
- **Client-Side JS & Third-Party Libraries**: Visitors' browsers can freely run JavaScript.
  - **Google Fonts** supported out of the box via theme presets or `site.yaml` configuration (no mandatory self-hosting).
  - **Mermaid** renders client-side via CDN ESM import (or an optional bundled minimized JS asset).
  - **Ads & Analytics Slots**: Parameterizable `integrations` section in `site.yaml` (e.g., Google AdSense, analytics snippets, custom `<head>` / post-body / sidebar ad slots, and `ads.txt` passthrough) so authors who choose to monetize or measure traffic can enable them declaratively without editing templates.

#### NFR-03: Performance, Portability & Accessibility
- **Pure Static Output**: Zero server-side runtime, zero database; hostable on any CDN or static object store.
- **Native Semantic Core + Progressive JS**: Accordions compile to native HTML5 `<details>/<summary>` (instant, accessible, zero-JS fallback), while client-side JS provides theme switching, font/size toggles, reading progress bar, copy-code button, Mermaid diagrams, excerpt modals, and `localStorage` serial reading bookmarks.
- **Accessibility**: Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<article>`, `<aside>`, `<footer>`), skip-to-content link, WCAG 2.1 AA contrast ratios across themes, full keyboard operability.
- **Build Speed**: < 2 seconds cold build for a typical 100-page author site; < 300 ms incremental delta build when adding a new chapter.

#### NFR-04: Developer & Author Experience
- **Single Runtime**: Python 3.13 only. No Ruby, no Node.js, no Webpack/Vite.
- **How Authors Use AuthorPress (Engine Package + Thin Content Repo)**:
  - `authorpress` is maintained in **one shared engine repo** as an installable Python package (version-pinned via git tag or wheel).
  - Each author gets a tiny, private **content repo** scaffolded via `authorpress init` (or a starter template) containing only `site.yaml`, their Markdown content, images, an optional `assets/css/custom.css` override, and a ~20-line GitHub Actions workflow.
  - Authors never need to fork or merge engine code — choosing a theme preset in `site.yaml` (and optionally tweaking CSS variables in `custom.css`) is all that's required, and engine upgrades are a 1-line version bump.
- **Strict Validation**: Pydantic v2 validates `site.yaml` and every Markdown front-matter block, failing fast with exact file path and actionable fix suggestions.
- **Author CLI Ergonomics**:
  - `authorpress init <dir>` — scaffold a new author site from a preset (`two-blogs-serial`, `single-blog-minisites`, `minimal`).
  - `authorpress new post <blog-id> "Title"` / `authorpress new chapter <serial-id> --volume 2` — scaffolds properly formatted Markdown with front-matter.
  - `authorpress build` — incremental delta build (with `--full` and `--dry-run`).
  - `authorpress serve` — local preview server with file watcher & incremental rebuild.
  - `authorpress audit` — EXIF, denylist, link integrity, and front-matter check (runs on every PR).

---

## 3. System Architecture & Technology Decisions

### 3.1 Technology Stack & First-Principles Justification

| Component | Chosen Technology | Alternatives Considered | First-Principles Rationale |
| :--- | :--- | :--- | :--- |
| **Core Language** | **Python 3.13** | Ruby (Jekyll), Go (Hugo), JS/TS (Astro/Eleventy) | User already has `py313`; eliminates Ruby & Node completely; rich ecosystem for Markdown AST, Pygments, Jinja2, Pillow EXIF stripping, and custom literary builders. |
| **Markdown Parser** | **`markdown-it-py`** + `mdit-py-plugins` | `python-markdown`, `mistune` | CommonMark-compliant token stream/AST architecture (far cleaner than regex hacks in `python-markdown`); native support for fenced containers (`:::`), attributes, footnotes, and custom fence hooks needed for prose + code accordions. |
| **Syntax Highlighting** | **Pygments** | Prism.js, highlight.js, Shiki | Build-time HTML generation (zero client-side JS, works in RSS/NoScript), 500+ languages, customizable lexers (can write a clean `SyslogTerminalLexer` for Anana-style logs!), clean external CSS token classes. |
| **Templating** | **Jinja2** | Hand-rolled regex (`standard_builder.py`), Liquid, Mako | Industry-standard Python templating with template inheritance, macros, autoescaping, and clean separation from Python logic. |
| **Config & Schema** | **PyYAML + Pydantic v2** | Raw dicts, TOML only | YAML is familiar from `edward-law` and Markdown front-matter; Pydantic v2 provides strict type validation, defaults, and crisp error diagnostics for authors. |
| **Image OPSEC & Hashing** | **`hashlib` (stdlib) + Pillow** | ImageMagick, ExifTool (external binaries) | Pure pip-installable wheels (no external OS binary required on Windows or Ubuntu CI runners); strips EXIF/IPTC/XMP deterministically. |
| **CLI & Dev Server** | **Click (or Typer) + stdlib `http.server` + `watchfiles`** | Flask/FastAPI, Node browsersync | Lightweight, fast, cross-platform Windows + Linux support with zero Node tooling. |
| **Testing** | **pytest + BeautifulSoup4** | unittest | Fast unit, AST, delta-build, HTML-contract, and OPSEC regression tests. |

> **Note on Ruby / Node.js**: Neither Ruby nor Node.js is required for any part of AuthorPress. Everything runs cleanly inside Python 3.13.

### 3.2 Multi-Author Deployment Topology (Privacy-Decoupled)

```mermaid
flowchart LR
    subgraph Engine["Shared Engine Repo (authorpress)"]
        E1["Core SSG Package<br/>(Python 3.13 Wheel / Git Tag)"]
        E2["Reusable GitHub Actions<br/>Workflows (Build + Audit + Deploy)"]
    end

    subgraph Authors["Isolated Private Author Content Repos (GitHub)"]
        A1["Author A (Pseudonym)<br/>site.yaml + 2 Blogs + 1 Serial + 2 Mini-Sites"]
        A2["Author B (Pseudonym)<br/>site.yaml + 1 Blog + 5 Mini-Sites"]
        A3["Author C (Real Name)<br/>site.yaml + 1 Blog + 3 Mini-Sites + Kindle"]
    end

    subgraph CDNs["Independent Author-Owned CDNs"]
        C1["Cloudflare Pages / R2<br/>(author-a.org)"]
        C2["BunnyCDN / S3+CloudFront<br/>(author-b.net)"]
        C3["GitHub Pages / Netlify<br/>(edwardlaw.dev)"]
    end

    E1 -.->|"pinned version"| A1
    E1 -.->|"pinned version"| A2
    E1 -.->|"pinned version"| A3
    E2 -.->|"workflow_call"| A1
    E2 -.->|"workflow_call"| A2
    E2 -.->|"workflow_call"| A3

    A1 -->|"Delta Upload<br/>(Private CI Secret)"| C1
    A2 -->|"Delta Upload<br/>(Private CI Secret)"| C2
    A3 -->|"Delta Upload<br/>(Private CI Secret)"| C3
```

**Why this separation matters**:
- Updating the engine (e.g., adding a new accordion style or fixing a serial TOC bug) benefits all authors simply by bumping `authorpress==0.2.0` in their workflow — without copying engine code into every author's repo.
- Each author's private repo stays tiny, clean, and 100% focused on writing (`site.yaml` + Markdown + optional CSS overrides).
- Each author can use completely separate CDN accounts, registrars, and domains — zero cross-author infrastructure correlation.

### 3.3 Internal Compilation & Delta Pipeline

```mermaid
flowchart TD
    S1["1. Load & Validate site.yaml<br/>(Pydantic Schema)"] --> S2["2. Content Discovery & Indexing<br/>(Blogs, Mini-Sites, Serials, Catalog, Pages, Media)"]
    S2 --> S3["3. Resolve Serial Anchors & Dates<br/>(Entry / Current Vol Start / Latest + Draft/Schedule Filter)"]
    S3 --> S4["4. Delta Planner<br/>(Compare SHA-256 against .authorpress-cache/manifest.json)"]
    S4 --> S5{"Unchanged Node?"}
    S5 -->|"Yes (Cache Hit)"| S6["Skip Rebuild & Preserve Output File + mtime"]
    S5 -->|"No (Dirty Node)"| S7["5. Unified Markdown Engine<br/>(markdown-it-py + Accordions + Pygments Code Folding + Fence Registry)"]
    S7 --> S8["6. Collection & Archetype Builders<br/>(Blog / StandardReader / SerialReader / Custom Plugin)"]
    S8 --> S9["7. Jinja2 Render + write_if_changed()"]
    S4 --> S10["8. Non-Destructive Media Pipeline<br/>(SHA-256 Check -> Skip Existing | Strip EXIF -> Copy New/Changed)"]
    S9 --> S11["9. Feed/Sitemap Generator & Orphan Pruning"]
    S10 --> S11
    S11 --> S12["10. Save Updated manifest.json + Optional OPSEC Audit"]
```

### 3.4 Repository Layouts

#### A. Engine Repository (`authorpress/`)
```text
authorpress/
├── PLAN.md                          # This architecture & development plan
├── pyproject.toml                   # Package metadata, dependencies, CLI entry point
├── .gitignore                       # Excludes .venv/, dist/, .authorpress-cache/, __pycache__/
├── .venv/                           # Local Python 3.13 venv (from conda py313)
├── src/
│   └── authorpress/
│       ├── __init__.py
│       ├── cli.py                   # CLI: init, build, serve, audit, new
│       ├── config/
│       │   ├── models.py            # Pydantic v2 schemas (SiteConfig, NavConfig, CollectionConfig...)
│       │   └── loader.py            # YAML loader + defaults + validation diagnostics
│       ├── content/
│       │   ├── frontmatter.py       # YAML front-matter parser & schema validator
│       │   ├── discovery.py         # Scans blogs, mini-sites, serials, catalog, pages
│       │   └── serial.py            # Volume/chapter ordering, publish-date gating, 3-anchor resolver
│       ├── markdown/
│       │   ├── engine.py            # Unified markdown-it-py pipeline
│       │   ├── accordion.py         # Prose :::accordion container plugin
│       │   ├── code_folding.py      # Token-preserving Pygments highlighter + in-code accordions
│       │   ├── fences.py            # Pluggable Fence Renderer Registry (mermaid, syslog, math...)
│       │   └── lexers/
│       │       └── terminal_log.py  # Custom Pygments lexer for military/system logs
│       ├── builders/
│       │   ├── registry.py          # Open/Closed BUILDER_REGISTRY + plugin discovery
│       │   ├── base.py              # Abstract BaseBuilder interface
│       │   ├── hub_builder.py       # Homepage, static pages, nav context, sitemap
│       │   ├── blog_builder.py      # Multi-blog archives, posts, tags, RSS/Atom
│       │   ├── minisite_builder.py  # Standard distraction-free reader mini-site
│       │   ├── serial_builder.py    # Serial landing page, volume/chapter reader, 3-anchor HUD, RSS
│       │   └── dossier_builder.py   # Reference custom archetype builder (Anana-style, external CSS)
│       ├── delta/
│       │   ├── manifest.py          # .authorpress-cache/manifest.json SHA-256 state manager
│       │   ├── graph.py             # Dependency graph & selective dirty-node propagation
│       │   ├── writer.py            # write_if_changed() + atomic writes + orphan pruning
│       │   └── media.py             # Non-overwrite asset sync + Pillow EXIF/IPTC/XMP scrubber
│       ├── audit/
│       │   └── opsec.py             # Pre-deploy checks: EXIF leak, denylist, broken links, external trackers
│       ├── server/
│       │   └── dev_server.py        # Local HTTP server + watchfiles incremental rebuild
│       ├── templates/               # Built-in Jinja2 templates (overridable per author)
│       │   ├── base.html
│       │   ├── partials/            # head, nav_topbar, nav_sidebar, footer, cards, serial_anchors, modal
│       │   ├── hub/                 # index.html, page.html
│       │   ├── blog/                # archive.html, post.html, tag.html
│       │   ├── reader/              # minisite.html, serial_index.html, serial_chapter.html
│       │   └── feeds/               # atom.xml, sitemap.xml, robots.txt
│       └── static/                  # Built-in layered external CSS & minimal vanilla JS
│           ├── css/
│           │   ├── reset.css
│           │   ├── tokens.css       # Semantic CSS custom property contracts
│           │   ├── themes/          # slate-amber.css, archival-ink.css, minimal-mono.css
│           │   ├── base.css
│           │   ├── components.css   # Nav (topbar/sidebar), cards, accordions, code blocks, serial banners
│           │   ├── reader.css       # Distraction-free reader, TOC sidebar, mobile drawer, progress bar
│           │   ├── syntax.css       # Pygments token classes mapped to CSS custom properties
│           │   └── archetypes/      # dossier.css (external stylesheet for custom builders)
│           └── js/
│               └── authorpress.js   # Tiny vanilla JS: theme/font toggles, drawer, copy-code, reading bookmark
├── workflows/                       # Reusable GitHub Actions templates for author repos
│   ├── deploy-cloudflare-pages.yml
│   ├── deploy-r2-s3-delta.yml
│   ├── deploy-bunnycdn-delta.yml
│   ├── deploy-netlify.yml
│   └── deploy-github-pages.yml
├── examples/                        # Full end-to-end fixture author sites for testing & scaffolding
│   ├── author-a-dual-blog-serial/   # 2 blogs + 1 serialized story + 2 mini-sites
│   └── author-b-single-blog-five/   # 1 blog + 5 standalone mini-sites
└── tests/
    ├── test_config.py
    ├── test_accordion_prose.py
    ├── test_accordion_code.py
    ├── test_code_highlighting.py
    ├── test_serial_anchors.py
    ├── test_delta_build.py
    ├── test_media_no_overwrite.py
    ├── test_opsec_audit.py
    └── test_e2e_authors.py
```

#### B. Example Author Content Repository (What an Author Maintains)
```text
my-pseudonym-site/                   # Private GitHub repository
├── site.yaml                        # Author identity, domain, nav, collections, theme
├── content/
│   ├── articles/                    # Blog #1 (Author A)
│   │   └── 2026-11-10-distributed-trust.md
│   ├── short-stories/               # Blog #2 (Author A)
│   │   └── 2026-11-18-the-glass-relay.md
│   ├── works/
│   │   ├── the-iron-archive/        # Standalone Mini-Site #1
│   │   │   └── index.md
│   │   └── incident-dossier/        # Standalone Mini-Site #2 (builder: dossier)
│   │       └── index.md
│   └── serials/
│       └── ashes-of-meridian/       # Serialized Story #1
│           ├── serial.yaml          # Serial metadata, schedule, optional current_volume
│           ├── vol-01/
│           │   ├── volume.yaml      # Volume 1 title, synopsis, order: 1
│           │   ├── ch-001.md
│           │   └── ch-002.md
│           └── vol-02/
│               ├── volume.yaml      # Volume 2 title, synopsis, order: 2
│               ├── ch-001.md
│               └── ch-002.md
├── assets/
│   ├── images/                      # Low-volume images (never overwritten when unchanged)
│   └── css/
│       └── custom.css               # Optional author CSS token overrides
└── .github/
    └── workflows/
        └── publish.yml              # Calls build + audit + CDN delta deploy
```

---

## 4. Detailed Component Design

### 4.1 Parameterizable `site.yaml` Configuration Schema

Below are concrete examples proving how both user scenarios are expressed declaratively with zero code modifications:

#### Example 1: Author A (Pseudonym, 2 Blogs + 3 Mini-Sites [1 Serialized], Hybrid Topbar + Sidebar Nav)
```yaml
site:
  title: "K. V. Meridian — Essays & Speculative Fiction"
  domain: "https://kvmeridian.org"
  base_url: "/"
  language: "en"
  timezone: "UTC"
  storage_prefix: "kvm_"

author:
  name: "K. V. Meridian"
  tagline: "Systems Essays & Serialized Fiction"
  bio: "Writing under a pen name about resilient infrastructure and speculative worlds."
  copyright: "© 2026 K. V. Meridian"
  social: []  # Intentionally empty for pseudonymity

opsec:
  strip_exif: true
  strict_exif: false          # If true, fails build if source image contains EXIF
  emit_generator_meta: false

integrations:
  google_fonts_url: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=JetBrains+Mono&family=Lora:ital,wght@0,400;0,600;1,400&display=swap"
  mermaid_mode: "cdn"         # "cdn" | "bundled" | "disabled"
  adsense_client_id: ""       # Optional: e.g. "ca-pub-xxxxxxxxxxxxxxxx"
  head_scripts: []            # Optional: analytics or custom scripts

theme:
  preset: "slate-amber"
  default_mode: "dark"
  allow_mode_toggle: true
  available_modes: ["dark", "light", "sepia"]
  custom_css:
    - "assets/css/custom.css"

navigation:
  layout: "hybrid"            # "topbar" | "sidebar" | "hybrid"
  topbar:
    - label: "Home"
      url: "/"
    - label: "Articles"
      collection: "articles"
    - label: "Short Stories"
      collection: "short-stories"
    - label: "Serialized Fiction"
      collection: "ashes-of-meridian"
    - label: "Mini-Sites"
      children:
        - label: "The Iron Archive"
          collection: "the-iron-archive"
        - label: "Incident Dossier"
          collection: "incident-dossier"
  sidebar:
    show_on: ["home", "blog", "archive"]
    sections:
      - heading: "Writing"
        items:
          - collection: "articles"
          - collection: "short-stories"
      - heading: "Long-Form & Serials"
        items:
          - collection: "ashes-of-meridian"
            show_serial_anchors: true   # Displays Start / Current Vol / Latest shortcuts!
          - collection: "the-iron-archive"
          - collection: "incident-dossier"

collections:
  - id: "articles"
    type: "blog"
    title: "Technical Articles"
    description: "Long-form engineering essays and system dissections."
    source_dir: "content/articles"
    url_prefix: "/articles/"
    posts_per_page: 12
    rss: true

  - id: "short-stories"
    type: "blog"
    title: "Short Stories"
    description: "Standalone fiction dispatches."
    source_dir: "content/short-stories"
    url_prefix: "/stories/"
    posts_per_page: 12
    rss: true

  - id: "ashes-of-meridian"
    type: "serial"
    title: "Ashes of Meridian"
    subtitle: "A twice-weekly serialized hard sci-fi chronicle"
    source_dir: "content/serials/ashes-of-meridian"
    url_prefix: "/works/ashes-of-meridian/"
    status: "ongoing"
    schedule: "Tuesdays & Fridays"
    current_volume: "auto"    # Or explicit volume id e.g. "vol-02"
    rss: true

  - id: "the-iron-archive"
    type: "minisite"
    title: "The Iron Archive"
    source_dir: "content/works/the-iron-archive"
    url_prefix: "/works/the-iron-archive/"
    builder: "standard"

  - id: "incident-dossier"
    type: "minisite"
    title: "Incident Dossier"
    source_dir: "content/works/incident-dossier"
    url_prefix: "/works/incident-dossier/"
    builder: "dossier"

homepage:
  sections:
    - type: "hero"
      headline: "Stories and essays from the edge of the grid."
      lead: "Published independently. Read without trackers."
    - type: "serial_spotlight"
      collection: "ashes-of-meridian"
    - type: "works_grid"
      title: "Standalone Mini-Sites"
      collections: ["the-iron-archive", "incident-dossier"]
    - type: "recent_posts"
      collection: "articles"
      limit: 4
    - type: "recent_posts"
      collection: "short-stories"
      limit: 4
```

#### Example 2: Author B (1 Blog + 5 Non-Serialized Mini-Sites, Clean Topbar Nav)
```yaml
site:
  title: "Elena Vance — Novellas & Field Notes"
  domain: "https://elenavance.ink"
  storage_prefix: "ev_"

author:
  name: "Elena Vance"
  tagline: "Novellas & Process Fiction"

theme:
  preset: "archival-ink"
  default_mode: "light"

navigation:
  layout: "topbar"
  topbar:
    - label: "Works"
      url: "/#works"
    - label: "Blog"
      collection: "blog"
    - label: "About"
      url: "/#about"

collections:
  - id: "blog"
    type: "blog"
    title: "Field Notes"
    source_dir: "content/blog"
    url_prefix: "/blog/"
    rss: true
  - id: "work-1"
    type: "minisite"
    source_dir: "content/works/work-1"
    url_prefix: "/works/work-1/"
  # ... work-2 through work-5 (or auto-discover via glob: content/works/*)
```

> **Ergonomic Shortcut**: We will also support `auto_discover_minisites: "content/works"` so an author with 5+ standalone mini-sites doesn't even have to list each one manually in `site.yaml` unless they want custom ordering or mount paths!

---

### 4.2 Unified Markdown, Syntax Highlighting & Universal Accordion Design

#### A. Accordion Syntax Specification (3 Contexts)

1. **In Normal Markdown Prose (Fenced Container)**:
   ```markdown
   :::accordion[Thinking Process: Logistical Attrition & Depletion Model]{badge="AGENT_THOUGHT_TRACE" variant="thought"}
   Modeling growth cycle for *Ananas comosus*...

   - Critical Variable: Maturation time is **18 months**.
   - Burn Rate: `5,000 tons/day`

   ```python
   days_remaining = stockpile_tons / 5000
   ```
   :::
   ```
   - Supports nesting via increased colons (`::::accordion[Outer] ... :::accordion[Inner] ... ::: ... ::::`).
   - Rendered semantic HTML5 (zero inline styles, zero required JS):
     ```html
     <details class="ap-accordion ap-accordion--thought" data-variant="thought">
       <summary class="ap-accordion__summary">
         <span class="ap-accordion__title">Thinking Process: Logistical Attrition &amp; Depletion Model</span>
         <span class="ap-accordion__badge">AGENT_THOUGHT_TRACE</span>
         <span class="ap-accordion__indicator" aria-hidden="true"></span>
       </summary>
       <div class="ap-accordion__body">
         <!-- Full rendered HTML from inner Markdown AST -->
       </div>
     </details>
     ```

2. **Whole Code Block Wrapped in an Accordion (Fence Attribute Shorthand)**:
   ````markdown
   ```python {title="thermal_model.py" accordion="Expand full thermodynamic simulation (48 lines)" open=false linenos=true}
   import math
   ...
   ```
   ````
   - Compiles to a `<details class="ap-accordion ap-accordion--code">` wrapping the highlighted `<div class="ap-codeblock">` with language badge, title, and copy button.

3. **In-Code Collapsible Regions (Partial Folding *Inside* a Code Block)**:
   Allows folding specific lines inside any programming language OR terminal/log block:
   ````markdown
   ```python {title="solver.py" linenos=true}
   def calculate_quench(temp_c: float, humidity: float) -> float:
       # >>> accordion: Empirical calibration table (click to inspect)
       COEFF_A = 0.0412
       COEFF_B = 1.8830
       BASELINE = 273.15
       # <<< accordion
       return (temp_c + BASELINE) * COEFF_A * humidity + COEFF_B
   ```
   ````
   And for non-`#` languages or terminal/log blocks (directly modeling `anana-incident`'s Document 7!):
   ````markdown
   ```terminal {title="NODE 44-ALPHA // @Agent_Alpha"}
   COMMAND: @Agent_Alpha Run supply projection. Commodity: "Pineapple"
   RESPONSE (@Agent_Alpha): RUNNING SUPPLY PROJECTION ...
   // >>> accordion: Thinking Process: Logistical Attrition Model {badge="AGENT_THOUGHT_TRACE"}
   Modeling growth cycle for Ananas comosus...
   Critical Variable: Maturation time is 18 months.
   Current Burn Rate: 5,000 tons/day.
   // <<< accordion
   RESULT: CRITICAL SHORTAGE IMMINENT
   ESTIMATED DEPLETION: 13 DAYS, 4 HOURS
   ```
   ````

#### B. Token-Preserving Code-Folding Algorithm (Why Naive Regex Fails)

If you split a code block into separate chunks and feed each chunk independently to Pygments, **multi-line syntax state breaks** (e.g., a Python triple-quoted docstring, a C `/* ... */` block comment, or a YAML nested block spanning across or adjacent to a fold loses lexer context, and line numbers reset to 1!).

**AuthorPress solves this with a 4-stage Token-Preserving Pipeline**:
1. **Parse Fold Tree**: Scan raw lines for recognized start/end markers:
   - Pattern: `^\s*(?:#|//|--|;|/\*|<!--)?\s*>>>\s*accordion:\s*(?P<title>.+?)(?:\s*\{(?P<attrs>[^}]+)\})?\s*(?:\*/|-->)?\s*$`
   - Close pattern: `^\s*(?:#|//|--|;|/\*|<!--)?\s*<<<\s*accordion\s*(?:\*/|-->)?\s*$`
   - Build a validated stack-based tree of `FoldRegion(start_idx, end_idx, title, attrs, children)` (supporting nested folds; raising a clear build error or warning on unclosed regions).
   - Strip only the marker lines from `clean_lines`, recording the exact mapping `clean_line_index -> original_display_line_number` and preserving `clean_code = "\n".join(clean_lines)` for clean Copy-to-Clipboard!
2. **Whole-Block Lexing**: Pass the complete `clean_code` as a **single unit** to Pygments (`get_lexer_by_name(lang)` or custom `TerminalLogLexer`) using a custom `LineSplittingHtmlFormatter` that converts the token stream into a list of exact per-line HTML strings (`highlighted_lines: list[str]`), properly closing and reopening any spanning `<span class="...">` tags across newline boundaries.
3. **Tree Reassembly**: Walk the `FoldRegion` tree over `highlighted_lines`, emitting:
   - Normal lines as `<span class="code-line" data-line="N">...</span>`
   - Folded regions as `<details class="ap-code-fold" ...><summary class="ap-code-fold__summary"><span class="ap-code-fold__title">...</span><span class="ap-code-fold__meta">N lines</span></summary><div class="ap-code-fold__lines">...</div></details>`
4. **Clean Copy Contract**: Attach a copy trigger that copies `clean_code` (every real code line, folded or unfolded, with zero marker lines and zero accordion summary text).

#### C. Fence Renderer Registry (Open/Closed)
```python
FENCE_RENDERERS: dict[str, FenceRenderer] = {
    "mermaid": MermaidFenceRenderer(),      # Outputs semantic .ap-mermaid container
    "math": MathFenceRenderer(),            # Optional KaTeX block
    "terminal": TerminalLogFenceRenderer(), # Uses custom Pygments TerminalLogLexer + code folding
    "syslog": TerminalLogFenceRenderer(),
    "*": PygmentsFenceRenderer(),           # Universal fallback for 500+ languages + code folding
}
```

---

### 4.3 Serialized Story Data Model & Three-Anchor Resolution

#### Directory & Front-Matter Convention
```text
content/serials/ashes-of-meridian/
├── serial.yaml
├── vol-01/
│   ├── volume.yaml          # number: 1, title: "Book I: Cold Start", status: "completed"
│   ├── ch-001.md            # number: 1, title: "The First Signal", publish_date: 2026-09-01
│   └── ch-002.md            # number: 2, title: "Static Horizon", publish_date: 2026-09-04
└── vol-02/
    ├── volume.yaml          # number: 2, title: "Book II: The Long Burn", status: "ongoing"
    ├── ch-001.md            # number: 1, title: "Aftershock", publish_date: 2026-10-15
    ├── ch-002.md            # number: 2, title: "Thermal Debt", publish_date: 2026-10-18
    └── ch-003.md            # number: 3, title: "Next Tuesday", publish_date: 2026-12-08 (future -> gated!)
```

#### Deterministic Three-Anchor Resolution Algorithm
Given `now` (build timestamp in `site.timezone`):
1. Load all volumes sorted by `(volume.number, volume.slug)`.
2. Within each volume, load chapters sorted by `(chapter.number, chapter.slug)`.
3. **Publish Gate**: Filter out any chapter where `draft == True` OR (`publish_date is not None` and `publish_date > now` unless `--include-future` is passed for local preview).
4. Filter to `published_volumes = [v for v in volumes if len(v.published_chapters) > 0]`.
5. Compute global flat reading sequence `timeline = [ch for v in published_volumes for ch in v.published_chapters]`, linking `ch.prev` and `ch.next` seamlessly across volume boundaries (flagging `ch.is_volume_transition` when crossing volumes).
6. Compute the **Three Mandatory Anchors**:
   - **`entry_chapter`** (*Vol. 1, First Chapter*): `published_volumes[0].published_chapters[0]`
   - **`current_volume`**:
     - If `serial.yaml` sets `current_volume: "<vol-id>"` and that volume has published chapters → use it.
     - Else (`"auto"`) → `published_volumes[-1]` (the latest active volume with published content).
   - **`current_volume_start`** (*Current Volume, First Chapter*): `current_volume.published_chapters[0]`
   - **`latest_chapter`** (*Most Recent Chapter*): `timeline[-1]` (or by `(publish_date, global_index)` if non-sequential bonus chapters exist; configurable via `latest_strategy: "sequence" | "date"`).

#### Serial Navigation UI Surface (Everywhere a Reader Lands)
1. **Homepage Serial Spotlight / Card**: Three clear CTA buttons/links:
   - `Start Reading (Vol. 1, Ch. 1)`
   - `Current Volume (Vol. 2, Ch. 1)`
   - `Latest: Vol. 2, Ch. 14 — "Thermal Debt"` (with relative/formatted date)
   - *(Plus progressive-enhancement 4th pill if `localStorage` has a saved chapter: `Resume: Vol. 1, Ch. 9`)*
2. **Serial Landing Page (`/works/<slug>/`)**: Prominent 3-anchor command bar at top + synopsis + release schedule badge + expandable Volume → Chapter index + RSS subscribe link.
3. **Chapter Reader Page (`/works/<slug>/vol-02/ch-014/`)**: Sticky minimal reader header with quick jump to `Start`, `Vol. Start`, `Latest`, full Volume/Chapter drawer, top/bottom Prev ↔ Next chapter links, and reader typography/theme controls.

---

### 4.4 Delta Build Engine & Non-Overwrite Media Protocol

#### Manifest Format (`.authorpress-cache/manifest.json`)
```json
{
  "schema_version": 1,
  "engine_version": "0.1.0",
  "global_hashes": {
    "site_config": "sha256:...",
    "templates_tree": "sha256:...",
    "css_tree": "sha256:..."
  },
  "pages": {
    "works/ashes-of-meridian/vol-02/ch-002/index.html": {
      "input_hash": "sha256:...",
      "output_hash": "sha256:...",
      "deps": [
        "content/serials/ashes-of-meridian/vol-02/ch-002.md",
        "serial:ashes-of-meridian:nav-meta",
        "template:reader/serial_chapter.html"
      ]
    }
  },
  "media": {
    "assets/images/cover.jpg": {
      "source_path": "assets/images/cover.jpg",
      "source_hash": "sha256:...",
      "output_hash": "sha256:...",
      "exif_stripped": true
    }
  }
}
```

#### Dependency Graph Invalidation Matrix
| Changed Input | Pages Invalidated & Rebuilt | Untouched (Skipped) |
| :--- | :--- | :--- |
| Single blog post body edited | Only that post HTML (+ RSS if excerpt/full-content included) | All other posts, other blogs, mini-sites, serials, **all images** |
| New blog post added | New post + previous latest post (Next link) + blog archive + affected tag pages + blog RSS + homepage + sitemap | Other blogs, mini-sites, serials, **all images** |
| New serial chapter added | New chapter + previous latest chapter (Next link) + serial landing + serial RSS + homepage + sitemap | All earlier chapters (Ch 1..N-2), all blogs, other mini-sites, **all images** |
| Single standalone mini-site edited | Only that mini-site HTML + homepage (only if card front-matter changed) | All other mini-sites, blogs, serials, **all images** |
| Existing image unchanged | **Nothing** | Destination image is **never overwritten or re-touched** |
| New image added | Only the new image (EXIF-stripped and written once) | All existing images & HTML |
| CSS file edited | Only that CSS file written via `write_if_changed()` | All HTML pages & **all images** |
| Template or `site.yaml` nav edited | Dependent HTML pages via `write_if_changed()` | **All existing images** |

#### Strict Non-Overwrite Media Algorithm (`sync_media_delta`)
```python
def sync_media_file(src: Path, dst: Path, manifest: Manifest, strip_exif: bool) -> Literal["skipped", "written"]:
    src_hash = sha256_file(src)
    rel_key = dst.relative_to(dist_dir).as_posix()
    record = manifest.media.get(rel_key)

    # Strict No-Overwrite Check:
    # 1. If manifest matches source hash AND destination exists on disk -> SKIP (do not touch file!)
    if record and record.source_hash == src_hash and dst.exists():
        return "skipped"

    # 2. Prepare bytes in memory (stripping EXIF/IPTC/XMP if image & enabled)
    processed_bytes = strip_image_metadata(src) if (strip_exif and is_image(src)) else src.read_bytes()
    out_hash = sha256_bytes(processed_bytes)

    # 3. Even if manifest was cold/missing, check existing destination file on disk before overwriting!
    if dst.exists() and sha256_file(dst) == out_hash:
        manifest.record_media(rel_key, src, src_hash, out_hash, strip_exif)
        return "skipped"

    # 4. Only write when genuinely new or content genuinely changed (atomic temp-file replace)
    atomic_write_bytes(dst, processed_bytes)
    manifest.record_media(rel_key, src, src_hash, out_hash, strip_exif)
    return "written"
```

---

### 4.5 Layered External CSS Architecture

All styling lives in clean, standalone `.css` files — **zero inline `<style>` tags** anywhere in templates or builders.

```css
/* Entry stylesheet: authorpress.css */
@layer reset, tokens, base, components, reader, syntax, custom;

@import url("./reset.css") layer(reset);
@import url("./tokens.css") layer(tokens);
@import url("./themes/slate-amber.css") layer(tokens);
@import url("./base.css") layer(base);
@import url("./components.css") layer(components);
@import url("./reader.css") layer(reader);
@import url("./syntax.css") layer(syntax);
/* Author's site.yaml custom_css loads in layer(custom), guaranteeing clean overrides without !important */
```

- **Theme Token Contract** (`[data-theme="dark" | "light" | "sepia"]`):
  - Canvas/Surface tokens: `--ap-bg`, `--ap-surface`, `--ap-surface-elevated`, `--ap-code-bg`.
  - Text tokens: `--ap-text`, `--ap-text-muted`, `--ap-text-faint`.
  - Brand accents: `--ap-accent`, `--ap-accent-hover`, `--ap-accent-subtle`, `--ap-link`.
  - Syntax tokens: `--ap-syn-keyword`, `--ap-syn-string`, `--ap-syn-comment`, `--ap-syn-number`, `--ap-syn-func`, `--ap-syn-type`, `--ap-syn-op`, `--ap-syn-log-warn`, `--ap-syn-log-crit`.
  - Because `syntax.css` maps Pygments classes (`.k`, `.s`, `.c1`, `.nf`, etc.) to `--ap-syn-*` variables, **syntax highlighting automatically switches cleanly between Dark, Light, and Sepia themes** with zero extra CSS or JS!
- **Navigation Modes**:
  - `body[data-nav-layout="topbar"]` — Single-column centered container with sticky top bar.
  - `body[data-nav-layout="sidebar"]` / `body[data-nav-layout="hybrid"]` — CSS Grid 2-column desktop shell (`var(--ap-sidebar-width) 1fr`) collapsing cleanly to an off-canvas mobile drawer at `< 960px`.
- **Accordion Styling**:
  - Dedicated visual variants (`ap-accordion--default`, `ap-accordion--thought`, `ap-accordion--spoiler`, `ap-accordion--code`, `ap-code-fold`) with crisp focus rings, smooth chevron rotation (`details[open] .ap-accordion__indicator`), and print stylesheet support (`@media print` option to expand accordions).

---

### 4.6 Multi-CDN GitHub Actions CI/CD Strategy (Reusable `workflow_call` + Secretless OIDC)

`authorpress` uses a **two-tier CI/CD model**:
- **Engine CI/CD** (`.github/workflows/release.yml` in `authorpress`): Runs `pytest` + `ruff` on PRs and publishes tagged releases to PyPI/GitHub Releases.
- **Author Reusable Workflows** (`.github/workflows/deploy-*.yml` in `authorpress`): Exposed via `on: workflow_call` (Option B), so each author's private repo only needs a ~12-line `.github/workflows/publish.yml` calling `@v0.1.0` (while `authorpress init` can also scaffold a standalone workflow if needed).

1. **Triggers (in Author Repo)**:
   - `pull_request` → Run `authorpress build` + `authorpress audit` (validates YAML schemas, Markdown/accordions, broken links, EXIF hygiene, optional denylist). Never deploys.
   - `push` to `main` → Run delta build + audit + deploy to author's chosen CDN.
   - `schedule` (optional cron, e.g., `0 12 * * 2,5` for Tue/Fri serial drops) → Automatically publishes scheduled chapters whose `publish_date <= now`.
   - `workflow_dispatch` → Manual trigger (with optional `full_rebuild` boolean input).
2. **Build Delta Cache**:
   - Uses `actions/cache@v4` to persist `.authorpress-cache/` and `dist/` across runs so unchanged HTML and images are skipped locally before upload.
3. **CDN Targets, Censorship/AUP Profile & Auth**:
   - **Bunny.net (Bunny Storage + BunnyCDN)** *(Least Censorship)*: Explicitly welcomes legal adult/NSFW & mature gore (zero-tolerance only for CSAM/NCII/piracy). Uses `rclone sync --checksum` + surgical Bunny Edge Purge API via `--emit-changed-urls` (scoped API key).
   - **Cloudflare (Pages / R2)**: Permits legal consensual adult fiction/images & mature gore (zero-tolerance for CSAM/NCII). Built-in content-hash deduplication in `wrangler pages deploy` or `rclone --checksum` to R2 (scoped API token).
   - **AWS (S3 + CloudFront)**: Permits legal adult content & mature gore on core infrastructure (zero-tolerance for CSAM/NCII). Uses **secretless OIDC** (`permissions: id-token: write` + `aws-actions/configure-aws-credentials@v4`) + `aws s3 sync` + surgical CloudFront invalidation.
   - **GCP (Cloud Storage + Cloud CDN)**: Uses **secretless OIDC** (Workload Identity Federation + `google-github-actions/auth@v2`) + `gcloud storage rsync`. Best suited for general/R-rated fiction (Google Trust & Safety has broader discretion on explicit pornography complaints than BunnyCDN or Cloudflare R2).
   - *(Avoid **Vercel** and **Netlify** for explicit NSFW fiction due to discretionary "obscene/objectionable" clauses in their AUPs.)*

> **Smart Delta Output (`--emit-changed-urls`)**: `authorpress build` can write a `changed-files.json` listing only added/modified/deleted output paths. Reusable workflows use this list for **surgical edge cache invalidation** (purging only updated chapters/feeds while keeping 100% of existing images cached worldwide).

---

## 5. Phased Development Plan

### Phase 0: Project Scaffolding & Core Contracts (Foundation)
- **Deliverables**:
  - `pyproject.toml` (Python `>=3.13`, pinned core deps: `markdown-it-py`, `mdit-py-plugins`, `Pygments`, `Jinja2`, `PyYAML`, `pydantic>=2.0`, `Pillow`, `click`, `watchfiles`; dev deps: `pytest`, `beautifulsoup4`, `ruff`).
  - Package skeleton under `src/authorpress/`.
  - Pydantic v2 configuration models (`SiteConfig`, `AuthorConfig`, `OpsecConfig`, `ThemeConfig`, `NavConfig`, `BlogCollectionConfig`, `MiniSiteCollectionConfig`, `SerialCollectionConfig`, `CatalogCollectionConfig`, `HomepageConfig`).
  - CLI skeleton (`authorpress --help`, `init`, `build`, `serve`, `audit`, `new`).
- **Verification Gate**: `pytest tests/test_config.py` validates both Author A and Author B `site.yaml` specs and catches invalid schemas with clear errors.

### Phase 1: Unified Markdown, Pygments Code Highlighting & Universal Accordion Engine
- **Deliverables**:
  - `markdown/engine.py`: `markdown-it-py` configured with GFM tables, footnotes, deflists, heading slugs, attrs, scene breaks.
  - `markdown/accordion.py`: Nestable `:::accordion[Title]{...}` fenced container plugin compiling to semantic `<details class="ap-accordion">`.
  - `markdown/code_folding.py`:
    - Whole-block code fence attribute `{accordion="..."}`.
    - In-code foldable region parser (`>>> accordion:` / `<<< accordion` across `#`, `//`, `--`, `/*`, `<!--`, and bare markers).
    - Token-preserving `LineSplittingHtmlFormatter` for Pygments (preserving multi-line strings/comments and exact line numbering across fold boundaries).
  - `markdown/fences.py` + `markdown/lexers/terminal_log.py`: Pluggable Fence Renderer Registry (`mermaid`, `terminal`/`syslog`, `math`, Pygments default).
- **Verification Gate**: Unit test suite covering nested prose accordions, code inside prose accordions, whole-code accordions, in-code folds inside Python/JS/SQL/Terminal blocks, multi-line comment/string syntax preservation across folds, and clean copy-text extraction.

### Phase 2: Content Discovery, Serialized Stories & Delta Build Engine
- **Deliverables**:
  - `content/discovery.py` & `content/frontmatter.py`: Discovers and validates blogs, mini-sites, serials, catalog entries, static pages, and media.
  - `content/serial.py`: Volume/chapter sorting, `draft` and `publish_date` gating, cross-volume Prev/Next linking, and deterministic 3-anchor computation (`entry_chapter`, `current_volume_start`, `latest_chapter`).
  - `delta/manifest.py`, `delta/graph.py`, `delta/writer.py`, `delta/media.py`:
    - SHA-256 build manifest + dependency graph selective invalidation.
    - `write_if_changed()` atomic writer + build-owned orphan pruner.
    - Strict non-overwrite media sync + Pillow EXIF/IPTC/XMP scrubber.
    - `--emit-changed-urls` manifest export for surgical CDN cache purges.
- **Verification Gate**:
  - `test_serial_anchors.py`: Tests 1-volume, multi-volume, explicit vs. auto `current_volume`, future `publish_date` gating, draft exclusion, and cross-volume Prev/Next links.
  - `test_delta_build.py` & `test_media_no_overwrite.py`: Asserts that rebuilding after adding 1 serial chapter leaves existing images' `mtime` and inode untouched, rebuilds only affected pages, and removes deleted pages cleanly.

### Phase 3: External CSS Architecture, Jinja2 Templates & Minimal Progressive JS
- **Deliverables**:
  - Layered external CSS suite (`reset.css`, `tokens.css`, 3 built-in theme presets, `base.css`, `components.css`, `reader.css`, `syntax.css`). Zero inline `<style>` or `style=""`.
  - Jinja2 templates for:
    - Base layout supporting `topbar`, `sidebar`, and `hybrid` navigation modes.
    - Composable Homepage (`hero`, `serial_spotlight` with 3 anchors, `works_grid`, `recent_posts` per blog, `about`).
    - Multi-blog archive, post view, tag archive, pagination, per-blog Atom/RSS feed.
    - Standard Mini-Site reader (desktop floating TOC with scroll-spy, mobile drawer, reading progress, font/theme toggles).
    - Serial Landing Page + Chapter Reader (3-anchor command bar, Volume/Chapter collapsible TOC, Prev/Next volume-transition bar, Author's Note accordion).
    - `sitemap.xml` and `robots.txt`.
  - Minimal `authorpress.js` (< 6 KB, progressive enhancement only: theme/font persistence under `site.storage_prefix`, mobile drawer toggle, clean Copy-to-Clipboard, reading progress bar, local `Continue Reading` serial bookmark).
- **Verification Gate**: HTML contract tests verify zero `<style>` tags, zero inline `style=` attributes, valid semantic `<details>` accordions, and working navigation across both Author A and Author B layouts.

### Phase 4: Open/Closed Custom Builder Registry & Reference Archetype
- **Deliverables**:
  - `builders/registry.py` & `builders/base.py`: Supports built-in builders (`standard`, `dossier`) plus author-repo local plugins (e.g., `plugins/my_builder.py` declared in `site.yaml`).
  - `builders/dossier_builder.py` + `static/css/archetypes/dossier.css`: Clean, external-CSS reimagining of the `anana-incident` epistolary dossier aesthetic — now powered natively by AuthorPress's `:::accordion` and `terminal` code folding instead of brittle text-matching regex!
- **Verification Gate**: Compile a dossier work with custom builder and verify zero inline CSS and full theme compatibility.

### Phase 5: OPSEC Audit Suite, Dev Server & Multi-CDN CI/CD Templates
- **Deliverables**:
  - `audit/opsec.py` (`authorpress audit`): Checks every file in `dist/` for EXIF/IPTC/XMP residue, forbidden author denylist terms (configurable via env var `AUTHORPRESS_DENYLIST` from CI secrets), broken internal links, missing alt text, and unexpected third-party script/font origins.
  - `server/dev_server.py` (`authorpress serve`): Local preview server using `watchfiles` to trigger sub-second delta rebuilds on save.
  - `workflows/`: Ready-to-use GitHub Actions templates for Cloudflare Pages, Cloudflare R2 / AWS S3, BunnyCDN, Netlify, and GitHub Pages (including scheduled cron support for twice-weekly serial drops).
  - `authorpress init` & `authorpress new` scaffolding commands.
- **Verification Gate**: `test_opsec_audit.py` catches injected EXIF GPS data, leaked denylist strings, and broken links with non-zero exit code.

### Phase 6: End-to-End Fixtures, Viewport Verification & Documentation
- **Deliverables**:
  - Complete fixture sites under `examples/`:
    - `examples/author-a-dual-blog-serial/` (2 blogs + 1 multi-volume serial + 2 mini-sites, hybrid nav).
    - `examples/author-b-single-blog-five/` (1 blog + 5 standalone mini-sites, topbar nav).
  - End-to-end build, delta-rebuild, and audit verification across both fixtures.
  - Responsive visual verification on desktop (`1440px`), tablet (`768px`), and mobile (`375px`).
  - Author Quickstart Guide (`README.md`) and Migration Guide for bringing `edward-law` onto AuthorPress.

---

## 6. Key Engineering Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Multi-line syntax state broken across in-code accordions** | Corrupted syntax colors or broken HTML tags inside folded code | Lex the *entire* clean code block once with Pygments, split tokens cleanly at line boundaries (closing/reopening spanning `<span>` tags per line), then wrap line ranges in `<details>` |
| **Accidental media overwrite / CDN cache busting** | Violates delta-build requirement; wastes bandwidth & breaks edge caching | Dual-layer guard: check SHA-256 in manifest AND verify on-disk target hash before writing; CI uses checksum-based sync (`rclone --checksum` / `wrangler` / `netlify`) |
| **Pseudonym leak via EXIF, git email, or third-party fonts** | Severe safety/privacy breach for pseudonymous authors | Automatic Pillow EXIF/IPTC/XMP strip, default `system` fonts, zero generator meta, and mandatory `authorpress audit` step in PR/deploy CI with secret denylist scanning |
| **Future serial chapters leaking in public repos** | Spoils upcoming twice-weekly drops | Authors keep content repos **private** (already required for pseudonymity) and rely on CI `publish_date` gating + scheduled GitHub Actions cron |
| **Windows / OneDrive file-locking during atomic writes** | Flaky local builds on Windows | Use safe temp-file write + retry-on-`PermissionError` replace helper in `delta/writer.py`, and keep `.authorpress-cache/` gitignored |
| **Unclosed or malformed accordion syntax in Markdown** | Broken DOM tree swallowing rest of chapter | Strict parser validation with clear file + line-number warning/error during `authorpress build` / PR CI |

---

## 7. Implementation Readiness & Confirmed Defaults

- **CI/CD Delivery**: Reusable GitHub Actions workflows (`workflow_call` in `authorpress`) as primary, with `authorpress init` scaffolding the caller workflow.
- **Day 0 CDN Targets**: **Cloudflare (Pages / R2)**, **AWS (S3 + CloudFront OIDC)**, **GCP (Cloud Storage + Cloud CDN OIDC)**, and **Bunny.net (BunnyCDN + Bunny Storage)** — with GCP/AWS using secretless OIDC and Bunny/Cloudflare R2 prioritized for explicit NSFW works.
- **Accordion Syntax**:
  - Prose: `:::accordion[Title]{variant="thought" open=false}` ... `:::`
  - Whole code block: ```` ```python {accordion="Title"} ````
  - Inside code blocks: `>>> accordion: Title` ... `<<< accordion` (with optional `#`, `//`, `--`, `/*`, `<!--` comment prefixes, or bare without prefix in `terminal`/`log`/`text` blocks).
- **Deferred Until Core Engine Matures**: Default font-privacy preset tuning and `edward-law` migration.
