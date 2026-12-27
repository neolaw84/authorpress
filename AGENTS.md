# AGENTS.md — AuthorPress Repository Guide

This file is loaded automatically by AI coding agents working in `authorpress`. Keep it concise and operational; detailed design specs live under [`docs/`](docs/).

---

## 1. Repository Map

- `src/authorpress/` — Pure-Python 3.13 static publishing engine (`markdown-it-py`, `Pygments`, `Jinja2`, `Pydantic v2`, `Pillow`).
- `studio/` — AuthorPress Studio web app (Next.js + TypeScript + AWS Amplify Gen 3; see [`docs/studio-plan.md`](docs/studio-plan.md)).
- `.github/workflows/` — Engine CI (`ci.yml`) and reusable `workflow_call` CDN deploy workflows (`deploy-cloudflare.yml`, `deploy-aws.yml`, `deploy-gcp.yml`, `deploy-bunny.yml`).
- `examples/` — End-to-end fixture author sites (`author-a-dual-blog-serial`, `author-b-single-blog-five`).
- `tests/` — Pytest suite (unit, AST, delta-build, HTML-contract, OPSEC audit).
- `.agents/skills/authorpress/SKILL.md` — Authoring & CLI skill for working with AuthorPress sites.
- `docs/` — Architecture, configuration, CSS/theming, delta/deployment, and Studio planning docs.

---

## 2. Non-Negotiable Engineering Invariants

1. **Pure-Python 3.13 Engine**: Keep `src/authorpress/` free of Ruby or Node.js dependencies (Node.js lives strictly inside `studio/`).
2. **100% Declarative Configuration**: Never hardcode author names, domains, or collection paths in engine code or Jinja2 templates. All schemas live in `src/authorpress/config/models.py` and `src/authorpress/content/frontmatter.py`.
3. **Strict CSS Separation**: **Never** emit inline `<style>` tags or `style="..."` attributes in templates, builders, or Markdown renderers (`authorpress audit` fails on inline CSS). Put all styling in external CSS under `src/authorpress/static/css/` using `@layer`.
4. **Draft & Ignore Contract**:
   - Use `publish_status: "draft" | "publish"` (legacy `draft:` raises `FrontMatterError`).
   - Ignore any file or directory starting with `_` or `.` across discovery and media sync.
5. **Non-Destructive Delta Builds**: Never overwrite unchanged destination media in `dist/` (preserve `mtime`/inode via SHA-256 checks in `src/authorpress/delta/media.py`), and always strip EXIF/IPTC/XMP on raster images when `opsec.strip_exif` is enabled.
6. **Zero Credential Storage in Studio**: AuthorPress Studio must never persist user passwords, broad GitHub PATs, or plaintext CDN credentials. Use a single-repo GitHub App and client-side `libsodium` Pass-Through Secrets.
7. **Public Repo Hygiene**: Keep all documentation, examples, and tests free of real personal identities or private pen-name references.

---

## 3. Development & Validation Commands

### Python Engine (`src/authorpress/`)
`.venv/` is gitignored; use the local Python 3.13 virtual environment:

```powershell
# Install editable + dev dependencies
.venv/Scripts/pip install -e ".[dev]"

# Mandatory lint + test + >=80% coverage gate after engine or template edits
.venv/Scripts/ruff check src tests
.venv/Scripts/pytest tests --cov=authorpress --cov-report=term-missing --cov-fail-under=80

# Verify built fixtures pass OPSEC, EXIF, link & CSS separation audits
.venv/Scripts/authorpress build --root examples/author-a-dual-blog-serial
.venv/Scripts/authorpress audit --root examples/author-a-dual-blog-serial
```

### AuthorPress Studio (`studio/`)
When working on the web app, use the `aws-amplify` skill (installed via `aws agent-toolkit add-skill --skill-name aws-amplify`) for Amplify Gen 3 configuration (`amplify.jsonc`) and deployment (`aws amplifygen3 deploy`).

---

## 4. Deep-Dive Documentation

- Engine architecture, pipeline & risks → [`docs/architecture.md`](docs/architecture.md)
- `site.yaml`, Markdown, accordions & serial 3-anchor spec → [`docs/configuration-and-content.md`](docs/configuration-and-content.md)
- Layered CSS, `--ap-*` tokens & BYO-CSS `extend`/`replace` → [`docs/css-and-theming.md`](docs/css-and-theming.md)
- Delta builds, media sync, OPSEC audit & multi-CDN CI/CD → [`docs/delta-and-deployment.md`](docs/delta-and-deployment.md)
- AuthorPress Studio plan & human checklist → [`docs/studio-plan.md`](docs/studio-plan.md), [`docs/studio-human-checklist.md`](docs/studio-human-checklist.md)
