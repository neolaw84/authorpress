# External CSS Architecture & BYO-CSS Theming

AuthorPress enforces **strict CSS separation**: zero inline `<style>` tags and zero `style="..."` attributes in any template or builder (`authorpress audit` fails on inline CSS).

---

## 1. Layered Stylesheet Architecture

Built-in stylesheets live in `src/authorpress/static/css/` and use CSS Cascade Layers (`authorpress.css`):

```css
@layer reset, tokens, base, components, reader, syntax, custom;

@import url("./reset.css") layer(reset);
@import url("./tokens.css") layer(tokens);
@import url("./base.css") layer(base);
@import url("./components.css") layer(components);
@import url("./reader.css") layer(reader);
@import url("./syntax.css") layer(syntax);
```

- **Built-in Theme Presets**: `slate-amber`, `archival-ink`, `minimal-mono`, each supporting `dark`, `light`, and `sepia` modes via `[data-theme="dark" | "light" | "sepia"]`.
- **Automatic Theme-Aware Syntax Highlighting**: `syntax.css` maps Pygments classes (`.k`, `.s`, `.c1`, `.nf`, etc.) to `--ap-syn-*` variables, so code blocks switch cleanly across Dark, Light, and Sepia modes with zero extra CSS or JS.
- **Navigation Modes**: `body[data-nav-layout="topbar" | "sidebar" | "hybrid"]` switches between centered single-column and 2-column desktop grid shells, collapsing cleanly to an off-canvas mobile drawer below `960px`.
- **Archetype Stylesheets**: Custom builders (e.g., `dossier`) attach external CSS via `extra_stylesheets` (`static/css/archetypes/dossier.css`) only on pages using that archetype.

---

## 2. Theme Token Contract (`--ap-*`)

Authors customizing or replacing theme CSS target these semantic CSS custom properties under `[data-theme="dark"]` and `[data-theme="light"]` (plus optional `[data-theme="sepia"]`):

| Group | Tokens |
| :--- | :--- |
| **Typography & Layout** | `--ap-font-sans`, `--ap-font-serif`, `--ap-font-mono`, `--ap-font-reading`, `--ap-content-width`, `--ap-container-width`, `--ap-sidebar-width`, `--ap-header-height`, `--ap-reader-font-size`, `--ap-radius-sm/md/lg` |
| **Surfaces & Borders** | `--ap-bg`, `--ap-surface`, `--ap-surface-elevated`, `--ap-code-bg`, `--ap-border`, `--ap-border-strong` |
| **Text & Status** | `--ap-text`, `--ap-text-muted`, `--ap-text-faint`, `--ap-warn`, `--ap-danger`, `--ap-ok` |
| **Brand & Links** | `--ap-accent`, `--ap-accent-hover`, `--ap-accent-subtle`, `--ap-accent-contrast`, `--ap-link`, `--ap-link-hover` |
| **Syntax Highlighting** | `--ap-syn-keyword`, `--ap-syn-string`, `--ap-syn-comment`, `--ap-syn-number`, `--ap-syn-func`, `--ap-syn-type`, `--ap-syn-op`, `--ap-syn-log-warn`, `--ap-syn-log-crit` |

---

## 3. Bring-Your-Own-CSS (`css_mode`: `extend` vs. `replace`)

> **Planned Engine Upgrade** (tracked for AuthorPress Studio — see [studio-plan.md](studio-plan.md)):

Currently, `theme.custom_css` layers author overrides on top of `authorpress.css` and `themes/<preset>.css`. To allow authors to completely replace the default CSS with their own stylesheets:

1. **Schema (`src/authorpress/config/models.py`)**: Add `css_mode: Literal["extend", "replace"] = "extend"` to `ThemeConfig`.
2. **Template Gating (`src/authorpress/templates/partials/head.html`)**:
   - `css_mode: "extend"` *(default)*: Loads `authorpress.css` + `themes/<preset>.css` + `theme.custom_css`.
   - `css_mode: "replace"`: Omits `authorpress.css` and `themes/<preset>.css`, loading **only** `theme.custom_css` (and any builder `extra_stylesheets`).
3. **Component & Token Contract + Default Dark/Light Starters**:
   - Export a canonical component list (topbar, sidebar, post card, book card, serial 3-anchor bar, prose accordion, folded code block, reader body/TOC) alongside standalone default **Dark** and **Light** starter CSS files so authors can download, modify, or replace them cleanly in AuthorPress Studio.
