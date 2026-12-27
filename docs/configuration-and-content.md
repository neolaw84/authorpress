# Configuration, Content & Markdown Specification

This document specifies the declarative `site.yaml` schema, content collections, unified Markdown & universal accordion syntax, and serialized story anchor resolution.

---

## 1. Declarative `site.yaml` Topology

All author settings are validated by Pydantic v2 (`src/authorpress/config/models.py`):

- **Identity & Site**: `site` (`title`, `domain`, `base_url`, `language`, `timezone`, `storage_prefix`), `author` (`name`, `tagline`, `bio`, `copyright`, `social`).
- **OPSEC**: `opsec` (`strip_exif`, `strict_exif`, `emit_generator_meta`).
- **Integrations**: `integrations` (`google_fonts_url`, `mermaid_mode`: `cdn | bundled | disabled`, `mermaid_bundle_path`, `adsense_client_id`, `head_scripts`, `ads_txt`).
- **Navigation (`navigation.layout`)**:
  - `topbar`: Horizontal sticky top bar (collapses to mobile drawer).
  - `sidebar`: Persistent side column (collapses to mobile drawer).
  - `hybrid`: Top bar for primary destinations + side column for section/collection trees. Sidebar serial items support `show_serial_anchors: true`.
- **Collections (`collections:` discriminated by `type`)**:
  - `blog`: Chronological posts (`YYYY-MM-DD-slug.md`), pagination, tag archives, scoped prev/next links, per-blog Atom feed. Supports `0..N` independent blogs.
  - `minisite`: Standalone distraction-free reader (`index.md` or `manuscript.md`). Supports `auto_discover_minisites: "content/works"` (incomplete folders warn and skip cleanly) or explicit `builder: "standard" | "dossier" | "<custom>"`.
  - `serial`: Multi-volume serialized story (`serial.yaml`, `vol-XX/volume.yaml`, `vol-XX/ch-XXX.md`) with automatic 3-anchor navigation and per-serial Atom feed.
  - `catalog`: External/commercial books YAML list with optional Markdown-authored excerpt modals.

### Drafts, Ignore Rules & Scheduling
- **Ignored Paths**: Any file or folder starting with `_` (e.g., `content/_drafts/`, `_notes.md`, `_wip-work/`) or `.` is completely ignored across discovery and media sync.
- **`publish_status: "draft" | "publish"`**: Supported on Markdown frontmatter, `serial.yaml`, `volume.yaml`, and every first-class collection in `site.yaml`. Defaults to `"publish"` when omitted; `authorpress init` and `authorpress new` scaffold `publish_status: "draft"`. Legacy `draft:` keys raise `FrontMatterError`.
- **Future-Dated Gating**: Blog posts (`date > now`) and serial chapters (`publish_date > now`) are excluded from builds, TOCs, feeds, and anchor calculations unless `--include-future` is passed.

### Example Author Content Repository Layout

```text
my-pseudonym-site/                   # Private GitHub repository
├── site.yaml                        # Author identity, domain, nav, collections, theme
├── content/
│   ├── articles/                    # Blog #1
│   │   └── 2026-11-10-distributed-trust.md
│   ├── short-stories/               # Blog #2
│   │   └── 2026-11-18-the-glass-relay.md
│   ├── works/
│   │   ├── the-iron-archive/        # Standalone Mini-Site #1
│   │   │   └── index.md
│   │   └── incident-dossier/        # Standalone Mini-Site #2 (builder: dossier)
│   │       └── index.md
│   └── serials/
│       └── ashes-of-meridian/       # Serialized Story #1
│           ├── serial.yaml
│           ├── vol-01/
│           │   ├── volume.yaml
│           │   ├── ch-001.md
│           │   └── ch-002.md
│           └── vol-02/
│               ├── volume.yaml
│               └── ch-001.md
├── assets/
│   ├── images/                      # Never overwritten when unchanged
│   └── css/
│       └── custom.css               # Optional author CSS overrides / replacement
└── .github/workflows/publish.yml    # Calls reusable build + audit + CDN deploy
```

---

## 2. Unified Markdown, Code & Universal Accordions

All blogs, mini-sites, and serial chapters share `MarkdownEngine` (`src/authorpress/markdown/`).

### Inter-Document Links
Authors can link across blogs, mini-sites, and serial chapters using relative `.md` paths (`[See essay](../articles/2026-10-10-cold-chain-telemetry.md#section)`) or site-root-relative URLs (`/works/iron-archive/`). `MarkdownEngine` resolves `.md` targets to compiled URLs (preserving `#fragment` anchors) and prefixes root-relative URLs with `site.base_url`.

### Universal Accordion Syntax (3 Contexts)
All accordions compile to native, accessible HTML5 `<details>/<summary>` elements requiring **zero JavaScript**:

1. **Prose Accordion (Fenced Container)** — nestable with `::::`, supports full Markdown and code inside:
   ```markdown
   :::accordion[Thinking Process: Attrition Model]{variant="thought" badge="TRACE" open=false}
   Modeling replenishment cycle for *Cold-Chain Coolant*...
   :::
   ```
   Optional attributes: `open=true|false` (default `false`), `badge="LABEL"`, `variant="default|thought|spoiler|note|code"`, `id="custom-anchor"`.

2. **Whole Code Block Accordion (Fence Attribute Shorthand)**:
   ````markdown
   ```python {title="solver.py" accordion="Show full solver" open=false linenos=true hl_lines="2"}
   ...
   ```
   ````

3. **In-Code Collapsible Regions (Partial Folding Inside Code)**:
   - Comment-prefixed (`#`, `//`, `--`, `;`, `/* */`, `<!-- -->`) in programming languages:
     ```python
     # >>> accordion: Empirical calibration constants {badge="DATA"}
     ALPHA = 0.0412
     # <<< accordion
     ```
   - **Bare markers** (no comment prefix) in `terminal`, `syslog`, or `text` blocks:
     ```terminal
     >>> accordion: Thinking Process: Attrition Model {badge="AGENT_THOUGHT_TRACE"}
     Current Burn Rate: 5,000 tons/day.
     <<< accordion
     ```

### Token-Preserving Code-Folding Algorithm
Splitting raw code before lexing breaks multi-line syntax state (docstrings, block comments, line numbers). AuthorPress uses a 4-stage pipeline (`src/authorpress/markdown/code_folding.py`):
1. **Parse Fold Tree**: Scan for `>>> accordion:` / `<<< accordion` markers, build a stack-based `FoldRegion` tree, strip only marker lines, and preserve `clean_code` for Copy-to-Clipboard.
2. **Whole-Block Lexing**: Lex `clean_code` as a single unit with Pygments using `LineSplittingHtmlFormatter`, closing and reopening spanning `<span>` tags cleanly at every newline.
3. **Tree Reassembly**: Walk `FoldRegion` over highlighted lines, emitting `<span class="code-line">` and `<details class="ap-code-fold">` regions.
4. **Clean Copy Contract**: Copy-to-Clipboard copies `clean_code` with zero marker lines and zero accordion summary text.

### Pluggable Fence Renderer Registry
- `mermaid` → semantic `.ap-mermaid` container (client-side rendering with theme toggle & lazy rendering inside `<details>`).
- `math` → optional KaTeX block.
- `terminal` / `syslog` → custom `TerminalLogLexer` + code folding.
- `*` → universal Pygments fallback (500+ languages + code folding).

---

## 3. Serialized Stories & Three-Anchor Resolution

Given `now` (build timestamp in `site.timezone`):
1. Sort volumes by `(volume.number, volume.slug)` and chapters by `(chapter.number, chapter.slug)`.
2. **Publish Gate**: Exclude any chapter with `publish_status == "draft"` or `publish_date > now` (unless `--include-future`).
3. Keep `published_volumes` containing at least one published chapter and construct a flat `timeline` with seamless cross-volume `prev`/`next` links (`is_volume_transition` flagged on volume boundaries).
4. Compute the **Three Mandatory Anchors**:
   - **`entry_chapter`**: `published_volumes[0].published_chapters[0]` (*Vol. 1, Ch. 1*).
   - **`current_volume_start`**: First published chapter of `current_volume` (explicit volume slug in `serial.yaml`, or `"auto"` → `published_volumes[-1]`).
   - **`latest_chapter`**: `timeline[-1]` (or by `(publish_date, global_index)` when `latest_strategy: "date"`).

These 3 anchors surface on the Homepage Serial Spotlight, the Serial Landing Page, and the Chapter Reader Header/Drawer (alongside a strictly local `localStorage` *"Continue Reading"* bookmark).
