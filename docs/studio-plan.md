# AuthorPress Studio — AWS "Amplify Your Ideas" Implementation Plan

> **Branch**: `features/amplify-hackathon`  
> **Hackathon**: [AWS Amplify Your Ideas](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=about)  
> **Target Category**: **Personal Expression**  
> **Timeline**: 7 Days  
> **Human Action Checklist**: See [studio-human-checklist.md](studio-human-checklist.md)  
> **Security Model**: See [security-model.md](security-model.md)  
> **Architecture**: Next.js (App Router, TypeScript) + **AWS Amplify Gen 3** (`amplify.jsonc`, Better Auth, Serverless Postgres 17) + **Single-Repo GitHub App** + **100% Client-Side Preview & OPSEC Guard**

---

## 1. Product Vision & Hackathon Alignment

### Problem Statement
AuthorPress gives independent and pseudonymous authors a fast, tracker-free, multi-CDN static publishing engine—but today it requires Git CLI, Python, and hand-editing YAML. **AuthorPress Studio** is a lightweight, zero-lock-in browser studio that connects to **one** AuthorPress repository in an author's GitHub account, letting them write, configure `site.yaml` / `serial.yaml` / frontmatter via schema-validated GUIs, customize or replace their site's CSS, verify OPSEC hygiene in the browser, and publish to their own CDN without ever handing over passwords, broad GitHub tokens, or CDN credentials.

### Alignment with Judging Criteria (25% Each)

| Criterion | How AuthorPress Studio Wins |
| :--- | :--- |
| **Technical Innovation & Originality** *(Tie-Breaker)* | **Zero-drift schema-driven forms** auto-generated from AuthorPress's Python Pydantic v2 models (`models.py` → JSON Schema); **BYO-CSS Component Contract & Live Theme Studio** (extend or completely replace default Dark/Light CSS with live WCAG contrast checks); **client-side pre-commit EXIF stripping & OPSEC guard**; **zero-storage Pass-Through Secrets** (`libsodium` client-side encryption directly to GitHub Actions Secrets); **AuthorPress-native preview** (`:::accordion`, in-code folding, Serial 3-Anchor HUD). |
| **Craft & Execution** | Clean, responsive editorial UI with **zero-login Interactive Sandbox Mode** (so judges can test every feature immediately), plus **1-Click "Create AuthorPress Repo"** for GitHub users, robust error handling, and clean public repo + `README.md`. |
| **Usefulness & Impact** | Empowers indie and pseudonymous fiction/essay authors to own their domain, visual identity, content, and CDN without Medium/Substack lock-in or Git CLI friction. |
| **Creativity & Storytelling** | Clear narrative in the 500+ word build article and <3-minute demo video: *"Write pseudonymous serialized fiction from any browser, customize your look, strip EXIF before it leaves your device, and deploy to your own CDN—with zero platform lock-in."* |

---

## 2. System Architecture

### 2.1 Auth & Publishing Flow (Single GitHub App + Zero Credential Storage)

For threat model details, installation ownership verification (`install-callback` → `verify-install`), and token pinning, see [security-model.md](security-model.md).

```mermaid
sequenceDiagram
    actor Author as Author (Browser)
    participant Studio as AuthorPress Studio (Next.js on Amplify Gen 3)
    participant DB as Amplify Gen 3 Postgres (RLS)
    participant GH as GitHub App (Scoped to 1 Repo)
    participant CDN as Author's Independent CDN

    Note over Author,Studio: Step 1: Sign in via Amplify Gen 3 Better Auth (GitHub)
    Author->>Studio: Click "1. Sign In with GitHub"
    Studio->>GH: Redirect via Amplify Auth GitHub provider
    GH-->>Studio: Session established (HttpOnly cookie / token)

    Note over Author,Studio: Step 2: Select 1 Repo + Verify Installation Ownership
    Author->>GH: Install GitHub App on ONE repo ("Only select repositories")
    GH-->>Studio: GET /api/github/install-callback?installation_id=X
    Studio-->>GH: Redirect to OAuth authorize with HMAC state + nonce cookie
    GH-->>Studio: GET /api/github/verify-install?code=...&state=...
    Studio->>GH: Exchange code (in-memory only) & verify GET /user/installations contains X
    Studio->>DB: Upsert (user_id, installation_id, repo_owner, repo_name) [1 user = 1 repo]

    Note over Author,CDN: Day-to-Day Authoring & Publishing (Client-Side Preview & OPSEC)
    Author->>Studio: Edit Markdown / YAML GUI / Theme CSS / Upload Image (EXIF stripped in browser)
    Author->>Studio: Run Pre-Commit OPSEC Guard (denylist, inline CSS, WIP markers)
    Author->>Studio: Click "Commit & Publish"
    Studio->>GH: PUT /contents/{path} + POST /actions/workflows/publish.yml/dispatches
    GH->>CDN: Reusable AuthorPress workflow builds & delta-deploys
    Studio-->>Author: Poll & display live GitHub Actions status + CDN URL
```

### 2.2 Technology Stack

| Layer | Choice | Rationale |
| :--- | :--- | :--- |
| **Hosting & Backend** | **AWS Amplify Gen 3** (`amplify.jsonc`) | Required by hackathon; built-in Serverless Postgres 17, Better Auth, SSR hosting, and free tier. |
| **Web Framework** | **Next.js (App Router + TypeScript + Tailwind CSS)** | First-class Amplify Gen 3 adapter (`@aws-amplifygen3/adapter-nextjs`), thin server route handlers for GitHub token exchange and API proxying. |
| **Authentication** | **Amplify Gen 3 Better Auth + GitHub App OAuth** | Native GitHub sign-in with zero email/password forms and zero Cognito OIDC shim complexity. |
| **Database** | **Amplify Gen 3 Managed Postgres (RLS)** | Stores only minimal repo bindings (`user_id`, `installation_id`, `repo_owner`, `repo_name`, `default_branch`, `cdn_provider`, `updated_at`). Never stores PATs or CDN secrets. |
| **Markdown & Preview** | **Client-side (`markdown-it`, `shiki` or `prismjs`, `mermaid`, `js-yaml`, `ajv`)** | Zero backend compute cost; instant live preview of `:::accordion`, in-code folding, Mermaid, and Serial 3-Anchor resolution. |
| **Client-Side OPSEC & Crypto** | **HTML5 Canvas API (EXIF strip) + `libsodium-wrappers` (Pass-Through Secrets)** | Strips image metadata before upload and encrypts CDN tokens with GitHub's repo public key directly in the browser. |

### 2.3 `studio/` Directory Structure

```text
scripts/
└── export_schemas.py                # Exports Pydantic v2 -> JSON Schemas + CSS component/token contract
AMPLIFY_SKILL.md                     # Hackathon proof log for aws agent-toolkit add-skill
studio/                              # Next.js + Amplify Gen 3 web application
├── amplify.jsonc                    # Generated/managed via AWS Amplify skill
├── migrations/                      # Postgres SQL migrations (repo_bindings table + RLS)
├── package.json
└── src/
    ├── app/
    │   ├── page.tsx                 # Landing + "Try Sandbox Demo" + "Continue with GitHub"
    │   ├── studio/                  # Main workspace (File Tree, Editor, YAML GUI, Theme Studio, Publish)
    │   ├── guides/cdn/              # Static CDN setup guides (Cloudflare, AWS, GCP, Bunny)
    │   └── api/
    │       ├── auth/                # Better Auth + GitHub App callback
    │       └── github/              # Thin proxy: repo files, scaffold, dispatch, secrets pubkey
    ├── schemas/                     # Auto-generated JSON Schemas + CSS component/token contract
    ├── lib/
    │   ├── markdown/                # Client-side AuthorPress Markdown + accordion + code-fold parser
    │   ├── serial-anchors.ts        # Client-side 3-anchor calculator (entry, current_vol, latest)
    │   ├── opsec.ts                 # Browser EXIF stripper + denylist + inline-CSS + WIP scanner
    │   ├── contrast.ts              # WCAG AA contrast ratio checker for Dark/Light CSS tokens
    │   ├── sandbox-fs.ts            # In-memory virtual FS preloaded with author-a-dual-blog-serial
    │   └── crypto.ts                # libsodium sealed-box encryption for GitHub Actions Secrets
    └── components/
        ├── MarkdownEditor.tsx       # Split editor + AuthorPress live preview
        ├── YamlFormBuilder.tsx      # Schema-driven GUI for site.yaml, serial.yaml, volume.yaml
        ├── ThemeStudio.tsx          # Component Gallery (Dark/Light), Token Customizer & BYO-CSS editor
        ├── OpsecAuditPanel.tsx      # Live pre-commit OPSEC badge & issue list
        ├── PublishPanel.tsx         # Trigger deploy, Actions status, Pass-Through Secrets modal
        └── RepoOnboarding.tsx       # Create on GitHub link, bind 1 repo & 1-click scaffolder
```

---

## 3. Core Feature Modules

### Module A: Interactive Sandbox Mode & 1-Click Repo Onboarding
- **Zero-Login Sandbox Mode**: Loads `examples/author-a-dual-blog-serial` into an in-memory virtual filesystem (`sandbox-fs.ts`) persisted in `localStorage`. Judges can edit chapters, test `:::accordion`, tweak `site.yaml` via the GUI, customize/replace CSS, upload an image to see EXIF stripped, and run the OPSEC audit with zero login friction.
- **GitHub Onboarding**: Authenticated users either link an existing single repository, click **"Create a new repo on GitHub ↗"** to create an empty repo with zero broad OAuth scopes, or bind one repo via the GitHub App installation and use the **1-Click AuthorPress Scaffolder** (`two-blogs-serial`, `single-blog-minisites`, or `minimal`) with `.github/workflows/publish.yml` pre-wired.

### Module B: Schema-Driven YAML & Frontmatter GUI
- Run `scripts/export_schemas.py` to export JSON Schemas from `src/authorpress/config/models.py` (`SiteConfig`) and `src/authorpress/content/frontmatter.py` (`PostFrontMatter`, `ChapterFrontMatter`, `SerialConfig`, `VolumeConfig`).
- Render tabbed forms for `site.yaml`, `serial.yaml`, `volume.yaml`, and a **Frontmatter Drawer** inside the Markdown editor (`publish_status` toggle, `date`/`publish_date` picker, tags, summary), plus a two-way synced raw YAML toggle validated live with `ajv`.

### Module C: AuthorPress-Native Markdown Editor & Client-Side Preview
- Split-pane editor with live preview supporting `:::accordion[...]`, whole-block code accordions, in-code `# >>> accordion:` folding, Mermaid diagrams, a **Serial 3-Anchor Live HUD** (`entry_chapter`, `current_volume_start`, `latest_chapter`), and a quick-insert toolbar.

### Module D: Browser-Side Pre-Commit OPSEC Guard
- **Client-Side EXIF Scrubber**: Re-encodes dropped images via an offscreen HTML5 `<canvas>` (stripping EXIF/IPTC/XMP/GPS locally) before committing to `assets/images/`.
- **Live Pre-Commit Audit**: Local-only denylist (saved in `localStorage`, never sent to server), inline CSS check, WIP/stub marker warnings, and frontmatter / legacy `draft:` validation.

### Module E: Theme & BYO-CSS Studio (Engine Upgrade + Visual Studio)
- **Prerequisite `authorpress` Engine Upgrade**: Add `css_mode: Literal["extend", "replace"] = "extend"` to `ThemeConfig` in `src/authorpress/config/models.py`, gate default `<link>` tags in `src/authorpress/templates/partials/head.html`, and export the canonical **Component & Token Contract** + default **Dark** & **Light** starter CSS (see [css-and-theming.md](css-and-theming.md)).
- **Studio UI (`ThemeStudio.tsx`)**:
  - **Live Component Gallery (Dark / Light Toggle)** rendering every AuthorPress component in a scoped preview.
  - **Quick Token Customizer** with live **WCAG AA contrast checker** outputting clean `--ap-*` CSS variables to `assets/css/custom.css`.
  - **Bring Your Own CSS (`Extend` or `Replace`)**: Direct CSS editor + `.css` upload + **"Download Default Dark/Light Starter CSS"** button.

### Module F: Publishing Dashboard, Static CDN Guides & Pass-Through Secrets
- **Publishing Dashboard**: Commit staged edits, trigger `workflow_dispatch` on `.github/workflows/publish.yml`, and poll live GitHub Actions run status + CDN URL.
- **Static CDN Setup Guides (`/guides/cdn`)**: Step-by-step guides for Cloudflare, AWS, GCP, and Bunny.net (matching `.github/workflows/deploy-*.yml`) plus a 1-click **"Write `publish.yml` to my repo"** helper.
- **Pass-Through Secrets**: Fetches the repo's GitHub Actions public key, encrypts each secret **in the browser** with `libsodium` (`crypto_box_seal`), and sends only ciphertext to GitHub—zero plaintext credentials ever touch Studio's server or database.

---

## 4. 7-Day Implementation Roadmap

| Day | Milestone | Deliverables & Verification |
| :--- | :--- | :--- |
| **Day 1** | **Foundation, Engine CSS Upgrade & Auth** | Complete Human Setup (`H1` & `H2`). Implement `ThemeConfig.css_mode` (`extend`/`replace`) + `head.html` gating + unit tests in `authorpress`. Export Pydantic JSON Schemas + CSS component/token contract (`scripts/export_schemas.py`). Initialize `studio/` Next.js app + `amplify.jsonc` + Postgres `repo_bindings` migration. Wire Better Auth + GitHub App single-repo OAuth flow. |
| **Day 2** | **Sandbox & Workspace Shell** | Build responsive Studio layout (file tree, topbar, theme switcher). Implement `sandbox-fs.ts` preloaded with `examples/author-a-dual-blog-serial`. Verify zero-login Sandbox Mode works end-to-end. |
| **Day 3** | **Markdown Editor & Live Preview** | Implement split Markdown editor + client-side `:::accordion`, in-code folding, Mermaid, Frontmatter Drawer, and Serial 3-Anchor Live HUD. |
| **Day 4** | **Schema-Driven YAML GUI, Theme/BYO-CSS Studio & OPSEC Guard** | Build `YamlFormBuilder.tsx`, `ThemeStudio.tsx` (Component Gallery with Dark/Light defaults, WCAG contrast checker, `Extend`/`Replace` BYO-CSS editor), and browser-side EXIF stripping + live OPSEC audit panel. |
| **Day 5** | **GitHub Repo Sync, CDN Guides & Publishing** | Wire real GitHub API read/write/commit, 1-click "Create AuthorPress Repo" scaffolder, Publish Dashboard (`workflow_dispatch` + run status), static CDN guides (`/guides/cdn`), and `libsodium` Pass-Through Secrets. |
| **Day 6** | **Deploy, Harden & Polish** | Deploy to AWS Amplify Gen 3 public URL (`aws amplifygen3 deploy`). End-to-end test both Sandbox Mode and real single-repo GitHub flow. Fix edge cases, mobile responsiveness, and error states. |
| **Day 7** | **Storytelling & Submission** | Finalize `README.md` and `AMPLIFY_SKILL.md`, record <3-minute demo video, write 500+ word build article, and submit on `builder.aws.com`. |

---

## 5. Future Extensions (Post-Hackathon)

- **Amazon Bedrock OPSEC / PII Reviewer**: Opt-in Amplify function scanning draft chapters for accidental self-doxxing clues (locations, personal idioms, identifying details).
- **Server-Side Pixel-Exact Preview**: Python Lambda running `authorpress build --include-future` to an ephemeral S3 preview bucket.
- **Multi-Repo / Multi-Pen-Name Switcher**: Manage multiple isolated pseudonyms from one dashboard while keeping repos and CDNs strictly decoupled.
