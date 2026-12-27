# AuthorPress Engine Architecture

AuthorPress is a pure-Python 3.13 static publishing engine (`markdown-it-py`, `Pygments`, `Jinja2`, `Pydantic v2`, `Pillow`) for multi-author websites—blogs, standalone mini-sites, catalogs, and serialized fiction—built via GitHub Actions CI/CD and deployed independently to arbitrary CDNs with strong pseudonymity and OPSEC guarantees.

---

## 1. First-Principles Invariants

An author website is a **deterministic compilation pipeline** that transforms plain-text manuscripts (Markdown + structured YAML metadata + minimal static media) into fast, durable, accessible, self-contained HTML/CSS reading experiences.

Four foundational invariants guide the engine:

1. **Identity Isolation**: Decouple *who writes/builds* (private GitHub repository + CI runner) from *where and how it is served* (independent CDN account/domain), while scrubbing accidental metadata leaks (EXIF/IPTC/XMP, local paths, git emails, generator signatures).
2. **Configuration Over Forking**: Author identity, domains, navigation layout (top bar and/or side column), CSS theming, and content topology (`0..N` blogs, serials, mini-sites, catalogs) are **100% declarative in `site.yaml`**, never hardcoded in engine code or templates.
3. **Single Unified Content Pipeline**: Blogs, mini-sites, and serialized chapters share one Markdown, syntax-highlighting, diagram, and interactive accordion engine.
4. **Incremental / Delta Determinism**: Adding a serial chapter or blog post rebuilds and uploads only affected HTML/feeds—never overwriting or clobbering existing images/media on disk or on the CDN edge.

---

## 2. Technology Stack

| Component | Chosen Technology | Rationale |
| :--- | :--- | :--- |
| **Core Language** | **Python 3.13** | Single runtime (zero Ruby or Node.js dependencies for the SSG engine); rich AST, templating, and imaging ecosystem. |
| **Markdown Parser** | **`markdown-it-py`** + `mdit-py-plugins` | CommonMark-compliant token stream/AST with native support for fenced containers (`:::`), attributes, footnotes, and custom fence hooks. |
| **Syntax Highlighting** | **Pygments** | Build-time HTML generation (zero client-side JS, works in RSS/NoScript), 500+ languages, custom lexers (`TerminalLogLexer`), clean external CSS token classes. |
| **Templating** | **Jinja2** | Template inheritance, macros, autoescaping, and clean separation from Python logic. |
| **Config & Schema** | **PyYAML + Pydantic v2** | Strict type validation, defaults, JSON Schema export (shared with AuthorPress Studio), and actionable error diagnostics. |
| **Image OPSEC & Hashing** | **`hashlib` + Pillow** | Pure pip-installable wheels; deterministic EXIF/IPTC/XMP stripping without external OS binaries. |
| **CLI & Dev Server** | **Click + `http.server` + `watchfiles`** | Lightweight, cross-platform Windows + Linux support with incremental rebuild on save. |
| **Testing** | **pytest + BeautifulSoup4 + ruff** | Fast unit, AST, delta-build, HTML-contract, and OPSEC regression tests with an `>= 80%` coverage gate. |

---

## 3. Multi-Author Deployment Topology

```mermaid
flowchart LR
    subgraph Engine["Shared Engine Repo (authorpress)"]
        E1["Core SSG Package<br/>(Python 3.13 Wheel / Git Tag)"]
        E2["Reusable GitHub Actions<br/>Workflows (Build + Audit + Deploy)"]
    end

    subgraph Authors["Isolated Private Author Content Repos (GitHub)"]
        A1["Author A (Pseudonym)<br/>site.yaml + 2 Blogs + 1 Serial + 2 Mini-Sites"]
        A2["Author B (Pseudonym)<br/>site.yaml + 1 Blog + 5 Mini-Sites"]
        A3["Author C (Real Name)<br/>site.yaml + 1 Blog + 3 Mini-Sites + Catalog"]
    end

    subgraph CDNs["Independent Author-Owned CDNs"]
        C1["Cloudflare Pages / R2<br/>(author-a.org)"]
        C2["BunnyCDN / S3+CloudFront<br/>(author-b.net)"]
        C3["GitHub Pages / Netlify<br/>(author-c.example)"]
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

---

## 4. Compilation & Delta Pipeline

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

---

## 5. Repository Layout

```text
authorpress/
├── README.md                        # Project overview & author quickstart
├── AGENTS.md                        # AI coding agent instructions
├── pyproject.toml                   # Package metadata, dependencies, CLI entry point
├── docs/                            # Architecture, config, CSS, deployment & Studio plans
├── .github/workflows/               # Engine CI + reusable deploy-*.yml author workflows
├── src/authorpress/
│   ├── cli.py                       # CLI: init, build, serve, audit, new
│   ├── config/                      # Pydantic v2 models & YAML loader
│   ├── content/                     # Discovery, frontmatter, serial 3-anchor resolver
│   ├── markdown/                    # markdown-it-py engine, accordions, code folding, lexers
│   ├── builders/                    # Open/Closed registry, hub, blog, minisite, serial, dossier
│   ├── delta/                       # Manifest, dependency graph, atomic writer, media sync
│   ├── audit/                       # Pre-deploy OPSEC, EXIF, link & CSS audit
│   ├── server/                      # Local dev server with watchfiles incremental rebuild
│   ├── templates/                   # Built-in Jinja2 templates (overridable per author)
│   └── static/                      # Layered external CSS & minimal vanilla JS
├── studio/                          # AuthorPress Studio web app (Next.js + Amplify Gen 3)
├── examples/                        # End-to-end fixture author sites
└── tests/                           # Unit, AST, delta-build, HTML-contract & OPSEC tests
```

---

## 6. Open/Closed Extensibility

- **Custom Mini-Site Builders**: Subclass `BaseBuilder` (`src/authorpress/builders/base.py`), register via `register_builder("my-type", MyBuilder)`, and list the module under `plugins: ["plugins/my_builder.py"]` in `site.yaml`. Keep archetype styling in external CSS linked via `extra_stylesheets`. Reference implementation: `src/authorpress/builders/dossier_builder.py`.
- **Custom Fence Renderers**: Register a `FenceRenderer` via `register_fence_renderer("lang", renderer)` in `src/authorpress/markdown/fences.py`.

---

## 7. Key Engineering Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Multi-line syntax state broken across in-code accordions** | Corrupted syntax colors or broken HTML tags inside folded code | Lex the *entire* clean code block once with Pygments, split tokens cleanly at line boundaries (closing/reopening spanning `<span>` tags per line), then wrap line ranges in `<details>`. |
| **Accidental media overwrite / CDN cache busting** | Violates delta-build invariant; wastes bandwidth & breaks edge caching | Dual-layer guard: check SHA-256 in manifest AND verify on-disk target hash before writing; CI uses checksum-based sync. |
| **Pseudonym leak via EXIF, git email, or third-party assets** | Severe privacy breach for pseudonymous authors | Automatic Pillow EXIF/IPTC/XMP strip, zero generator meta by default, and mandatory `authorpress audit` step in PR/deploy CI with secret denylist scanning. |
| **Future serial chapters leaking in public repos** | Spoils scheduled drops | Authors keep content repos **private** and rely on CI `publish_date` gating + scheduled GitHub Actions cron. |
| **Windows / OneDrive file-locking during atomic writes** | Flaky local builds on Windows | Safe temp-file write + retry-on-`PermissionError` replace helper in `delta/writer.py`; `.authorpress-cache/` gitignored. |
| **Unclosed or malformed accordion syntax in Markdown** | Broken DOM tree swallowing rest of chapter | Strict parser validation with clear file + line-number diagnostics during `authorpress build` / PR CI. |
