# AuthorPress — Publishing Engine for Independent & Pseudonymous Authors

**AuthorPress** turns plain-text Markdown manuscripts into fast, distraction-free static websites—supporting **multiple blogs**, **standalone mini-sites**, and **serialized multi-volume fiction**—built automatically in GitHub Actions and deployed to your own CDN (Cloudflare, AWS, GCP, or Bunny.net) with strong pseudonymity protections.

No Ruby, no Node.js, and no web-framework boilerplate required—just Python 3.13, Markdown, and a single `site.yaml` file.

---

## 1. The Agentic-IDE Way of Working (Preferred)

The fastest way to build and maintain your author website is to pair **AuthorPress** with an Agentic IDE (such as **Antigravity**) and the built-in **`authorpress` skill**. Once installed, your AI assistant already knows every `site.yaml` option, accordion directive, serial chapter convention, and CDN workflow.

### Step 1: Clone the Repository & Install the `authorpress` Skill

Clone `authorpress` locally to grab the skill (and inspect the example sites):

```bash
git clone https://github.com/neolaw84/authorpress.git
```

Install the skill so your Agentic IDE discovers it automatically:

- **Option A — Global Install (Recommended for all your author repos)**:
  Copy `authorpress/.agents/skills/authorpress/` into your global Antigravity skills folder:
  - **Windows (PowerShell)**:
    ```powershell
    Copy-Item -Recurse authorpress\.agents\skills\authorpress "$HOME\.gemini\antigravity\skills\authorpress"
    ```
  - **macOS / Linux**:
    ```bash
    mkdir -p ~/.gemini/antigravity/skills
    cp -r authorpress/.agents/skills/authorpress ~/.gemini/antigravity/skills/authorpress
    ```
- **Option B — Per-Site Workspace Install**:
  Copy `.agents/skills/authorpress/` directly into `.agents/skills/authorpress/` inside your private author content repository.

### Step 2: Let Your Agentic IDE Scaffold & Run Your Site

Open your new private author folder in your Agentic IDE and prompt your agent naturally:

> *"Use the `authorpress` skill to create a `.venv`, install `authorpress`, scaffold a site with two blogs (Articles and Short Stories) plus one twice-weekly serialized novel for Cloudflare Pages, and start a local preview."*

> *"Add Chapter 4 to Volume 2 of my serial, schedule it for Friday, and run `authorpress audit` to make sure no EXIF data or real-name strings leaked."*

---

## 2. Traditional Setup & CLI Reference

If you prefer running commands directly in your terminal, `.venv` is gitignored, so start by creating a Python 3.13 virtual environment.

### Installation

```bash
# 1. Create a Python 3.13 virtual environment
python -m venv .venv

# 2a. Install from PyPI (once published)
.venv/Scripts/pip install authorpress          # macOS/Linux: .venv/bin/pip install authorpress

# 2b. Or install directly from GitHub
.venv/Scripts/pip install "git+https://github.com/neolaw84/authorpress.git@main"
```

### Daily Author Workflow

```bash
# 1. Scaffold a new private author repository
#    Presets : two-blogs-serial | single-blog-minisites | minimal
#    CDNs    : cloudflare | aws | gcp | bunny
authorpress init my-author-site --preset two-blogs-serial --cdn cloudflare

# 2. Create a new blog post or the next numbered serial chapter
authorpress new post articles "Systems Under Thermal Load" --root my-author-site
authorpress new chapter main-serial "Thermal Debt" --volume 2 --root my-author-site

# 3. Build incrementally (skips unchanged pages & never overwrites unchanged images)
authorpress build --root my-author-site --emit-changed-urls changed.json

# 4. Run pre-deploy OPSEC & integrity checks
authorpress audit --root my-author-site --denylist "YourRealName,personal@email.com"

# 5. Preview locally with live incremental rebuilds on save
authorpress serve --root my-author-site --port 4000
```

---

## 3. Core Features for Authors

### Parameterizable Site Topology (`site.yaml`)
Every author site is configured declaratively in `site.yaml`—no template editing needed:
- **Arbitrary Collections**: Run 1 blog + 5 standalone mini-sites, 2 separate blogs (e.g., *Articles* and *Short Stories*) + 1 serialized novel + 2 mini-sites, or any custom mix.
- **Flexible Navigation**: Switch between a clean horizontal `topbar`, a `sidebar` column, or a `hybrid` layout with dropdowns and serial quick-links.
- **Themes & External CSS**: Choose from built-in presets (`slate-amber`, `archival-ink`, `minimal-mono`) with Dark, Light, and Sepia reading modes, and optionally override colors/typography in `assets/css/custom.css`.
- **Optional Integrations**: Add Google Fonts, Mermaid diagrams, Google AdSense (`adsense_client_id` + `ads.txt`), or custom `<head>` scripts directly from `site.yaml`.

### Syntax-Highlighted Code & Universal Accordions
Blogs, mini-sites, and serial chapters all share the same Markdown engine:
- **Language-Aware Code Formatting**: Fenced code blocks are syntax-highlighted at build time with Pygments (500+ languages + a custom `terminal`/`syslog` highlighter for logs and AI transcripts) and include a clean **Copy** button.
- **Inter-Document Markdown Links**: Link across blogs, mini-sites, and serial chapters using relative `.md` paths (e.g., `[Related Essay](../articles/2026-10-10-cold-chain-telemetry.md#section)`) or root-relative URLs (`/works/the-iron-archive/`); AuthorPress rewrites `.md` targets to their compiled URLs automatically and validates every link during `authorpress audit`.
- **Interactive Accordions** (compile to native, accessible HTML5 `<details>/<summary>`):

  **1. In Normal Markdown Prose** (nestable with `::::`, supports full Markdown & code inside):
  ```markdown
  :::accordion[Declassified Analyst Note]{variant="thought" badge="MEMO" open=false}
  Full **Markdown**, lists, tables, and code blocks work inside.
  :::
  ```

  **2. Whole Code Block Collapsed**:
  ````markdown
  ```python {title="solver.py" accordion="Expand simulation code" open=false linenos=true}
  ...
  ```
  ````

  **3. Partial Folding Inside Any Code or Terminal Block** (supports comment prefixes `#`, `//`, `--`, `;`, `/* */`, `<!-- -->`, as well as **bare markers** with no prefix in `terminal`/`syslog`/`text` blocks):
  ```python {title="solver.py" linenos=true}
  def solve(x: float) -> float:
      # >>> accordion: Empirical calibration constants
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

### Serialized Stories & Three-Anchor Navigation
Organize ongoing fiction into `vol-01/`, `vol-02/` folders with `ch-001.md`, `ch-002.md`:
- **Three-Anchor Quick Links**: Every serial automatically surfaces links to **(1) Volume 1, Chapter 1**, **(2) Current Volume, Chapter 1**, and **(3) Latest Published Chapter**—plus a local-only *"Resume Reading"* bookmark in the reader's browser.
- **Scheduled Drops**: Chapters with `draft: true` or a future `publish_date` are automatically hidden until their release date arrives (pair with a GitHub Actions `schedule` cron for hands-free weekly or twice-weekly releases).

### Delta Builds & Non-Destructive Media Sync
- Unchanged HTML pages keep their timestamps and are skipped during rebuilds.
- Existing images are **never overwritten** when unchanged, and raster images (`JPG`, `PNG`, `WebP`) automatically have EXIF/IPTC/XMP metadata (camera model, GPS, author tags) stripped on copy.
- `authorpress audit` checks your built `dist/` folder for EXIF leaks, broken internal links, missing image `alt` text, inline CSS violations, and any forbidden denylist terms.

---

## 4. Private Repo + Multi-CDN Deployment (Pseudonymity)

Keep your author content repository **private** on GitHub and deploy only the compiled static `dist/` folder to an independent CDN. Readers see only your custom domain—never your GitHub username or commit history.

`authorpress init --cdn <target>` generates a ready-to-use `.github/workflows/publish.yml` wired to our reusable workflows:

| CDN Target | Workflow | Auth Method | Notes |
| :--- | :--- | :--- | :--- |
| **Cloudflare (Pages / R2)** | `deploy-cloudflare.yml` | Scoped API Token | Content-hash deduplication (`wrangler` / `rclone --checksum`) |
| **AWS (S3 + CloudFront)** | `deploy-aws.yml` | **Secretless OIDC** | Zero static keys; surgical CloudFront invalidation |
| **GCP (Cloud Storage + Cloud CDN)** | `deploy-gcp.yml` | **Secretless OIDC** | Workload Identity Federation + `gcloud storage rsync` |
| **Bunny.net (Storage + BunnyCDN)** | `deploy-bunny.yml` | Scoped Storage Key | Checksum sync + surgical edge purge API |

---

## 5. Examples

Explore complete working configurations in [`examples/`](examples/):
- [`examples/author-a-dual-blog-serial/`](examples/author-a-dual-blog-serial/) — 2 blogs (*Articles* & *Short Stories*), 1 multi-volume serialized story, 2 mini-sites (including the `dossier` archetype), hybrid navigation, and prose/code accordions.
- [`examples/author-b-single-blog-five/`](examples/author-b-single-blog-five/) — 1 blog + 5 auto-discovered standalone mini-sites with a clean topbar layout.
