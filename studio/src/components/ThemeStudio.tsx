"use client";

import { useMemo, useState } from "react";
import yaml from "js-yaml";
import {
  Check,
  Download,
  Eye,
  FileCode2,
  Moon,
  Palette,
  Sliders,
  Sun,
  Upload,
} from "lucide-react";
import cssContract from "@/schemas/css-contract.json";
import {
  buildThemeStylesheet,
  contrastRatio,
  extractCssVars,
  wcagGrade,
} from "@/lib/contrast";

interface ThemeStudioProps {
  files: Record<string, string>;
  isLight: boolean;
  onUpdateFile: (path: string, content: string) => void;
  onOpenFile: (path: string) => void;
}

const DEFAULT_DARK_TOKENS: Record<string, string> = {
  "--ap-bg": "#0e131b",
  "--ap-surface": "#151c27",
  "--ap-surface-elevated": "#1d2635",
  "--ap-code-bg": "#111722",
  "--ap-text": "#e2e8f0",
  "--ap-text-muted": "#94a3b8",
  "--ap-accent": "#f5a65b",
  "--ap-link": "#7dd3fc",
};

const DEFAULT_LIGHT_TOKENS: Record<string, string> = {
  "--ap-bg": "#f8fafc",
  "--ap-surface": "#ffffff",
  "--ap-surface-elevated": "#f1f5f9",
  "--ap-code-bg": "#f1f5f9",
  "--ap-text": "#1e293b",
  "--ap-text-muted": "#475569",
  "--ap-accent": "#b86824",
  "--ap-link": "#0369a1",
};

const TOKEN_FIELDS: Array<{ key: string; label: string }> = [
  { key: "--ap-bg", label: "Page Background" },
  { key: "--ap-surface", label: "Card / Header Surface" },
  { key: "--ap-surface-elevated", label: "Elevated Surface" },
  { key: "--ap-code-bg", label: "Code Background" },
  { key: "--ap-text", label: "Primary Text" },
  { key: "--ap-text-muted", label: "Muted Text" },
  { key: "--ap-accent", label: "Primary Accent" },
  { key: "--ap-link", label: "Link Color" },
];

const GALLERY_HTML = `
  <header class="ap-header">
    <div class="ap-container ap-nav">
      <a class="ap-nav-brand" href="#top">
        <span class="ap-nav-logo">K. V. Meridian</span>
        <span class="ap-nav-tagline">Systems Essays &amp; Serialized Fiction</span>
      </a>
      <div class="ap-nav-right">
        <ul class="ap-nav-links">
          <li><a class="ap-nav-link" href="#articles">Articles</a></li>
          <li><a class="ap-nav-link" href="#serial">Serial</a></li>
          <li><a class="ap-nav-link" href="#works">Mini-Sites</a></li>
        </ul>
      </div>
    </div>
  </header>

  <main class="ap-container" style="padding-top:1.25rem;padding-bottom:2rem;">
    <section class="ap-serial-anchors" style="margin-bottom:1.25rem;">
      <a class="ap-serial-anchor" href="#entry">
        <span class="ap-serial-anchor__label">Start Here</span>
        <span>Vol. 1, Ch. 1</span>
      </a>
      <a class="ap-serial-anchor" href="#vol">
        <span class="ap-serial-anchor__label">Current Volume</span>
        <span>Vol. 2, Ch. 1</span>
      </a>
      <a class="ap-serial-anchor" href="#latest">
        <span class="ap-serial-anchor__label">Latest Chapter</span>
        <span>Vol. 2, Ch. 2 — Thermal Debt</span>
      </a>
    </section>

    <div class="ap-grid" style="margin-bottom:1.25rem;">
      <article class="ap-card">
        <div class="ap-card-meta"><span>Essay</span><span>&bull;</span><span>2026-10-10</span></div>
        <h3>Cold-Chain Telemetry &amp; Delta Builds</h3>
        <p class="ap-prose" style="font-size:0.92rem;margin:0;">How deterministic SHA-256 hashing prevents overwriting immutable static assets.</p>
        <div class="ap-tags">
          <span class="ap-tag">Systems</span>
          <span class="ap-tag">Python</span>
        </div>
        <div class="ap-card-actions">
          <a class="ap-btn ap-btn-primary ap-btn-sm" href="#read">Read Post</a>
        </div>
      </article>
    </div>

    <details class="ap-accordion ap-accordion--thought" open>
      <summary class="ap-accordion__summary">
        <span class="ap-accordion__title">Prose Accordion: Design Rationale</span>
        <span class="ap-accordion__badge">TRACE</span>
        <span class="ap-accordion__indicator" aria-hidden="true"></span>
      </summary>
      <div class="ap-accordion__body ap-prose">
        <p>Semantic HTML5 <code>&lt;details&gt;</code> requires zero JavaScript and inherits your theme tokens automatically.</p>
        <blockquote>Inline styling is forbidden; all tokens flow through external CSS.</blockquote>
      </div>
    </details>

    <div class="ap-codeblock">
      <div class="ap-codeblock__header">
        <div class="ap-codeblock__meta">
          <span class="ap-codeblock__lang">python</span>
          <span class="ap-codeblock__title">hasher.py</span>
        </div>
      </div>
      <pre class="ap-codeblock__pre"><code><span class="ap-code-line"><span class="ap-code-lineno">1</span><span class="ap-code-text"><span class="k">def</span> digest_bytes(data):</span></span>
<details class="ap-code-fold"><summary class="ap-code-fold__summary"><span>In-code fold: Normalization helper</span><span class="ap-code-fold__meta">1 line</span></summary><div class="ap-code-fold__lines"><span class="ap-code-line"><span class="ap-code-lineno">2</span><span class="ap-code-text">    cleaned = data.strip()</span></span></div></details>
<span class="ap-code-line"><span class="ap-code-lineno">3</span><span class="ap-code-text">    <span class="k">return</span> sha256(cleaned)</span></span></code></pre>
    </div>
  </main>
`;

export function ThemeStudio({
  files,
  isLight,
  onUpdateFile,
  onOpenFile,
}: ThemeStudioProps) {
  const customCssPath = "assets/css/custom.css";
  const currentCustomCss = files[customCssPath] ?? "";

  const parsedSite = useMemo(() => {
    try {
      const doc = yaml.load(files["site.yaml"] ?? "");
      return doc && typeof doc === "object" && !Array.isArray(doc)
        ? (doc as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }, [files]);

  const themeObj = (parsedSite.theme ?? {}) as Record<string, unknown>;
  const cssMode: "extend" | "replace" = themeObj.css_mode === "replace" ? "replace" : "extend";

  const [subTab, setSubTab] = useState<"tokens" | "byo">("tokens");
  const [editMode, setEditMode] = useState<"dark" | "light">("dark");
  const [previewMode, setPreviewMode] = useState<"dark" | "light">("dark");
  const [readingFont, setReadingFont] = useState<"serif" | "sans">("serif");
  const [darkTokens, setDarkTokens] = useState<Record<string, string>>(DEFAULT_DARK_TOKENS);
  const [lightTokens, setLightTokens] = useState<Record<string, string>>(DEFAULT_LIGHT_TOKENS);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showContract, setShowContract] = useState(false);

  const activeTokens = editMode === "dark" ? darkTokens : lightTokens;
  const setActiveTokens = editMode === "dark" ? setDarkTokens : setLightTokens;

  function ensureSiteThemeUpdated(nextMode: "extend" | "replace") {
    const nextDoc = { ...parsedSite };
    const nextTheme = { ...((nextDoc.theme ?? {}) as Record<string, unknown>) };
    nextTheme.css_mode = nextMode;
    const existingList = Array.isArray(nextTheme.custom_css)
      ? nextTheme.custom_css.map(String)
      : [];
    if (!existingList.includes(customCssPath)) {
      existingList.push(customCssPath);
    }
    nextTheme.custom_css = existingList;
    nextDoc.theme = nextTheme;
    onUpdateFile("site.yaml", yaml.dump(nextDoc, { lineWidth: -1, noRefs: true, sortKeys: false }));
  }

  function handleCssModeSwitch(nextMode: "extend" | "replace") {
    ensureSiteThemeUpdated(nextMode);
    if (!files[customCssPath]) {
      const starter = buildThemeStylesheet({
        mode: nextMode,
        darkTokens,
        lightTokens,
        readingFont,
        baseStarterCss: cssContract.starters.baseCss,
      });
      onUpdateFile(customCssPath, starter);
    }
    setSavedNotice(`Switched site.yaml theme.css_mode to "${nextMode}".`);
  }

  function handleWriteTokensToCss() {
    ensureSiteThemeUpdated(cssMode);
    const cssOut = buildThemeStylesheet({
      mode: cssMode,
      darkTokens,
      lightTokens,
      readingFont,
      baseStarterCss: cssContract.starters.baseCss,
    });
    onUpdateFile(customCssPath, cssOut);
    setSavedNotice(`Wrote ${cssMode} stylesheet to ${customCssPath}.`);
  }

  function handleLoadStarter(kind: "extend" | "replace") {
    ensureSiteThemeUpdated(kind);
    const content =
      kind === "extend"
        ? `/* AuthorPress Dark & Light Token Starter (css_mode: extend) */\n@layer custom {\n${cssContract.starters.darkCss}\n${cssContract.starters.lightCss}\n}\n`
        : cssContract.starters.baseCss;
    onUpdateFile(customCssPath, content);
    const extracted = extractCssVars(content);
    if (Object.keys(extracted).length > 0) {
      setSavedNotice(`Loaded ${kind} starter CSS into ${customCssPath}.`);
    }
  }

  function handleUploadCss(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      ensureSiteThemeUpdated(cssMode);
      onUpdateFile(customCssPath, text);
      setSavedNotice(`Imported ${file.name} into ${customCssPath}.`);
    });
  }

  function handleDownloadStarter(kind: "dark" | "light" | "replace") {
    const text =
      kind === "dark"
        ? cssContract.starters.darkCss
        : kind === "light"
          ? cssContract.starters.lightCss
          : cssContract.starters.baseCss;
    const filename =
      kind === "dark"
        ? "authorpress-dark.css"
        : kind === "light"
          ? "authorpress-light.css"
          : "authorpress-replace-starter.css";
    const blob = new Blob([text], { type: "text/css" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const gallerySrcDoc = useMemo(() => {
    const customOrGenerated =
      subTab === "byo" && currentCustomCss.trim().length > 0
        ? currentCustomCss
        : buildThemeStylesheet({
            mode: cssMode,
            darkTokens,
            lightTokens,
            readingFont,
            baseStarterCss: cssContract.starters.baseCss,
          });

    const baseLayer =
      cssMode === "extend"
        ? `${cssContract.starters.baseCss}\n${cssContract.starters.darkCss}\n${cssContract.starters.lightCss}\n`
        : "";

    return `<!doctype html>
<html lang="en" data-theme="${previewMode}">
  <head>
    <meta charset="utf-8" />
    <style>${baseLayer}\n${customOrGenerated}</style>
  </head>
  <body>${GALLERY_HTML}</body>
</html>`;
  }, [subTab, currentCustomCss, cssMode, darkTokens, lightTokens, readingFont, previewMode]);

  const contrastChecks = [
    { label: "Primary Text on BG", fg: activeTokens["--ap-text"], bg: activeTokens["--ap-bg"] },
    { label: "Muted Text on BG", fg: activeTokens["--ap-text-muted"], bg: activeTokens["--ap-bg"] },
    { label: "Accent on BG", fg: activeTokens["--ap-accent"], bg: activeTokens["--ap-bg"] },
    { label: "Link on BG", fg: activeTokens["--ap-link"], bg: activeTokens["--ap-bg"] },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Header Controls */}
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3 text-xs ${
          isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/50"
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-amber-400" />
            <span className="font-semibold">Theme &amp; BYO-CSS Studio</span>
          </div>

          <div
            className={`inline-flex rounded-md border p-0.5 ${
              isLight ? "border-slate-300 bg-white" : "border-slate-700 bg-slate-950"
            }`}
          >
            {(["extend", "replace"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleCssModeSwitch(m)}
                className={`cursor-pointer rounded px-2.5 py-1 text-[11px] font-semibold capitalize ${
                  cssMode === m
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {m} mode
              </button>
            ))}
          </div>

          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setSubTab("tokens")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                subTab === "tokens"
                  ? "bg-slate-800 text-amber-300 ring-1 ring-amber-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Token Customizer
            </button>
            <button
              type="button"
              onClick={() => setSubTab("byo")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                subTab === "byo"
                  ? "bg-slate-800 text-amber-300 ring-1 ring-amber-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Bring Your Own CSS
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowContract((v) => !v)}
          className="cursor-pointer rounded-md border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-500/50"
        >
          {showContract ? "Hide Component Contract" : "View Component Selectors"}
        </button>
      </div>

      {savedNotice && (
        <div className="flex shrink-0 items-center gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-5 py-1.5 text-xs text-emerald-300">
          <Check className="h-3.5 w-3.5" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Main Split: Controls Left, Live Component Gallery Right */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[430px_1fr]">
        <div
          className={`overflow-y-auto border-b p-5 lg:border-r lg:border-b-0 ${
            isLight ? "border-slate-200 bg-white" : "border-slate-800 bg-slate-900/40"
          }`}
        >
          {subTab === "tokens" ? (
            <div className="space-y-5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Editing Palette:</span>
                <div className="inline-flex rounded-md border border-slate-700 p-0.5">
                  {(["dark", "light"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setEditMode(m);
                        setPreviewMode(m);
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 capitalize ${
                        editMode === m
                          ? "bg-amber-500 text-slate-950 font-semibold"
                          : "text-slate-400"
                      }`}
                    >
                      {m === "dark" ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {TOKEN_FIELDS.map(({ key, label }) => (
                  <label key={key} className="block">
                    <span className="text-[11px] text-slate-400">{label}</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        type="color"
                        value={activeTokens[key] ?? "#000000"}
                        onChange={(e) =>
                          setActiveTokens((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={activeTokens[key] ?? ""}
                        onChange={(e) =>
                          setActiveTokens((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className={`w-full rounded border px-2 py-1 font-mono text-[11px] ${
                          isLight
                            ? "border-slate-300 bg-white text-slate-900"
                            : "border-slate-700 bg-slate-950 text-slate-100"
                        }`}
                      />
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <span className="font-semibold">Reading Typography</span>
                <div className="inline-flex rounded-md border border-slate-700 p-0.5">
                  {(["serif", "sans"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setReadingFont(f)}
                      className={`cursor-pointer rounded px-2.5 py-1 capitalize ${
                        readingFont === f
                          ? "bg-amber-500 text-slate-950 font-semibold"
                          : "text-slate-400"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* WCAG AA Contrast Checker */}
              <div
                className={`space-y-2 rounded-lg border p-3 ${
                  isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-950/60"
                }`}
              >
                <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  WCAG 2.1 Contrast Check ({editMode})
                </div>
                {contrastChecks.map((chk) => {
                  const ratio = contrastRatio(chk.fg, chk.bg);
                  const grade = wcagGrade(ratio);
                  return (
                    <div key={chk.label} className="flex items-center justify-between text-[11px]">
                      <span>{chk.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-400">
                          {ratio ? `${ratio.toFixed(2)}:1` : "—"}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            grade.passAA
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-rose-500/20 text-rose-400"
                          }`}
                        >
                          {grade.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleWriteTokensToCss}
                className="w-full cursor-pointer rounded-md bg-amber-500 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Write to assets/css/custom.css ({cssMode} mode)
              </button>
            </div>
          ) : (
            <div className="flex h-full flex-col gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLoadStarter("extend")}
                  className="cursor-pointer rounded border border-slate-700 px-2.5 py-1 text-[11px] hover:border-amber-500"
                >
                  Load Dark+Light Starter
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadStarter("replace")}
                  className="cursor-pointer rounded border border-slate-700 px-2.5 py-1 text-[11px] hover:border-amber-500"
                >
                  Load Full Replace Starter
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] hover:border-amber-500">
                  <Upload className="h-3 w-3" />
                  Upload .css
                  <input
                    type="file"
                    accept=".css,text/css"
                    onChange={handleUploadCss}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleDownloadStarter("dark")}
                  className="inline-flex cursor-pointer items-center gap-1 text-sky-400 hover:underline"
                >
                  <Download className="h-3 w-3" /> Dark CSS
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadStarter("light")}
                  className="inline-flex cursor-pointer items-center gap-1 text-sky-400 hover:underline"
                >
                  <Download className="h-3 w-3" /> Light CSS
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadStarter("replace")}
                  className="inline-flex cursor-pointer items-center gap-1 text-sky-400 hover:underline"
                >
                  <Download className="h-3 w-3" /> Replace Starter
                </button>
              </div>

              <textarea
                value={currentCustomCss}
                onChange={(e) => {
                  ensureSiteThemeUpdated(cssMode);
                  onUpdateFile(customCssPath, e.target.value);
                }}
                placeholder="Write or paste your custom CSS for assets/css/custom.css..."
                spellCheck={false}
                className={`min-h-[300px] flex-1 resize-none rounded-md border p-3 font-mono text-xs leading-relaxed focus:outline-none ${
                  isLight
                    ? "border-slate-300 bg-slate-50 text-slate-900"
                    : "border-slate-700 bg-slate-950 text-slate-100"
                }`}
              />

              <button
                type="button"
                onClick={() => onOpenFile(customCssPath)}
                className="cursor-pointer self-start text-[11px] text-amber-400 hover:underline"
              >
                Open {customCssPath} in Editor &rarr;
              </button>
            </div>
          )}
        </div>

        {/* Right: Isolated Component Gallery Preview */}
        <div className="flex min-h-0 flex-col">
          <div
            className={`flex shrink-0 items-center justify-between border-b px-4 py-2 text-xs ${
              isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
            }`}
          >
            <div className="flex items-center gap-2">
              <Eye className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-medium">
                Live Component Gallery ({cssMode === "replace" ? "Replace Mode — BYO Only" : "Extend Mode"})
              </span>
            </div>
            <div className="inline-flex rounded border border-slate-700 p-0.5 text-[11px]">
              {(["dark", "light"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPreviewMode(m)}
                  className={`cursor-pointer rounded px-2 py-0.5 capitalize ${
                    previewMode === m
                      ? "bg-amber-500 text-slate-950 font-semibold"
                      : "text-slate-400"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {showContract && (
            <div className="max-h-52 shrink-0 overflow-y-auto border-b border-slate-800 bg-slate-950 p-4 text-xs">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-400">
                    <th className="pb-1.5">Component</th>
                    <th className="pb-1.5">Selectors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {cssContract.components.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5 pr-3 font-medium text-slate-200">{c.name}</td>
                      <td className="py-1.5 font-mono text-[11px] text-amber-400">{c.selector}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <iframe
            title="AuthorPress Component Gallery"
            srcDoc={gallerySrcDoc}
            sandbox=""
            className="min-h-[420px] w-full flex-1 border-0 bg-transparent"
          />
        </div>
      </div>
    </div>
  );
}
