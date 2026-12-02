# AuthorPress

A pure-Python 3.13 static publishing engine built for **multiple independent and pseudonymous authors**. Each author maintains a small, private content repository (`site.yaml` + Markdown + media) compiled via GitHub Actions and deployed incrementally to an independent CDN.

---

## Key Capabilities

- **Single Pure-Python 3.13 Runtime**: Powered by `markdown-it-py`, `Pygments`, `Jinja2`, `Pydantic v2`, and `Pillow` — zero Ruby or Node.js dependencies.
- **100% Declarative Configuration (`site.yaml`)**: Author name/pseudonym, domain, navigation layout (`topbar`, `sidebar`, or `hybrid`), theme presets (`slate-amber`, `archival-ink`, `minimal-mono`), integrations (Google Fonts, Mermaid, AdSense), and arbitrary collection topologies (e.g., 2 blogs + 1 serial + 2 mini-sites, or 1 blog + 5 standalone mini-sites).
- **Language-Aware Syntax Highlighting**: Build-time Pygments highlighting across 500+ languages plus a custom `terminal`/`syslog` lexer and progressive client-side Mermaid diagrams.
- **Universal Accordion Construct** (native HTML5 `<details>/<summary>`):
  1. **Normal Markdown Prose**: Nestable `:::accordion[Title]{variant="thought" badge="MEMO" open=false}` ... `:::` supporting full Markdown and code inside.
  2. **Whole Code Block**: ```` ```python {accordion="Show full solver" open=false} ````
  3. **Partial In-Code Folding**: `>>> accordion: Title` ... `<<< accordion` with comment prefixes (`#`, `//`, `--`, `;`, `/* */`, `<!-- -->`) **or bare markers without prefix** in `terminal`/`syslog`/`text` blocks — preserving multi-line syntax state, continuous line numbers, and clean Copy-to-Clipboard payloads.
- **Serialized Stories & Three-Anchor Navigation**: Volume/chapter ordering, `draft` and `publish_date` gating for scheduled releases, cross-volume Prev/Next links, per-serial Atom feeds, and automatic quick links to:
  1. First Chapter of Volume 1
  2. First Chapter of the Current Volume
  3. Latest Published Chapter
- **Delta Builds & Strict No-Overwrite Media Sync**: SHA-256 build manifest (`.authorpress-cache/manifest.json`), dual-guarded non-overwrite image sync with Pillow EXIF/IPTC/XMP stripping, `--emit-changed-urls` for surgical CDN cache purges, and orphan HTML pruning.
- **Strict External CSS Separation**: Zero inline `<style>` tags or `style="..."` attributes; layered CSS (`@layer reset, tokens, base, components, reader, syntax, custom`).
- **OPSEC & Integrity Audit (`authorpress audit`)**: Verifies zero EXIF residue, optional denylist scanning (`--denylist` / `AUTHORPRESS_DENYLIST`), internal link integrity, and CSS separation.

---

## Quickstart

```bash
# 1. Create a Python 3.13 virtual environment and install AuthorPress
python -m venv .venv
.venv/bin/pip install -e ".[dev]"

# 2. Scaffold a new author site
authorpress init my-author-site --preset two-blogs-serial --cdn cloudflare

# 3. Create content
authorpress new post articles "Systems Under Thermal Load" --root my-author-site
authorpress new chapter main-serial "Chapter 2" --volume 1 --root my-author-site

# 4. Build, audit, and preview locally
authorpress build --root my-author-site --emit-changed-urls changed.json
authorpress audit --root my-author-site
authorpress serve --root my-author-site --port 4000
```

---

## Accordion Syntax Reference

### 1. In Normal Markdown
```markdown
:::accordion[Thinking Process: Attrition Model]{variant="thought" badge="TRACE" open=false}
Supporting **full Markdown**, lists, and fenced code inside.
:::
```

### 2. Inside Code Blocks (Comment Prefixes & Bare Markers)
```python {title="solver.py" linenos=true}
def solve(x: float) -> float:
    # >>> accordion: Empirical constants
    ALPHA = 0.0412
    BETA = 1.8830
    # <<< accordion
    return x * ALPHA + BETA
```

```terminal {title="NODE 44-ALPHA"}
COMMAND: @Agent_Alpha Run supply projection.
>>> accordion: Thinking Process: Supply Attrition {badge="AGENT_THOUGHT_TRACE"}
Current Burn Rate: 5,000 tons/day.
<<< accordion
RESULT: CRITICAL SHORTAGE IMMINENT
```

---

## Day 0 Reusable CDN Workflows (`workflow_call`)

`authorpress` provides reusable GitHub Actions workflows under `.github/workflows/`:

| CDN Target | Workflow | Auth Method | Delta & Cache Purge |
| :--- | :--- | :--- | :--- |
| **Cloudflare (Pages / R2)** | `deploy-cloudflare.yml` | Scoped API Token | `wrangler pages deploy` / `rclone --checksum` |
| **AWS (S3 + CloudFront)** | `deploy-aws.yml` | **Secretless OIDC** (`id-token: write`) | `aws s3 sync --size-only` + surgical CloudFront invalidation |
| **GCP (Cloud Storage + Cloud CDN)** | `deploy-gcp.yml` | **Secretless OIDC** (Workload Identity Federation) | `gcloud storage rsync` + surgical Cloud CDN invalidation |
| **Bunny.net (Storage + BunnyCDN)** | `deploy-bunny.yml` | Scoped Storage Password / API Key | `rclone --checksum` + surgical Bunny Edge Purge API |

Example author repositories are included in [`examples/`](examples/):
- `examples/author-a-dual-blog-serial/` (2 blogs, 1 multi-volume serial, 2 mini-sites including `dossier` archetype)
- `examples/author-b-single-blog-five/` (1 blog, 5 auto-discovered mini-sites, topbar nav)
