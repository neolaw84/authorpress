"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronsUpDown,
  Code2,
  Columns2,
  Eye,
  GitGraph,
  Minus,
  PenLine,
  RotateCcw,
} from "lucide-react";
import {
  detectDocumentKind,
  parseFrontmatter,
  serializeFrontmatter,
} from "@/lib/frontmatter";
import { renderAuthorPressMarkdown } from "@/lib/markdown/authorpress-md";
import { extractSerialRoot } from "@/lib/serial-anchors";
import { FrontmatterDrawer } from "@/components/FrontmatterDrawer";
import { SerialAnchorHud } from "@/components/SerialAnchorHud";

type ViewMode = "split" | "write" | "preview";
type PreviewTheme = "dark" | "light" | "sepia";

interface MarkdownEditorProps {
  path: string;
  content: string;
  files: Record<string, string>;
  isDirty: boolean;
  isLight: boolean;
  onChange: (nextContent: string) => void;
  onRevert: () => void;
  onSelectFile: (path: string) => void;
}

const SNIPPETS = {
  accordion:
    '\n:::accordion[Analyst Note]{variant="thought" badge="NOTE" open=false}\nAdd reasoning, spoilers, or supplementary evidence here.\n:::\n',
  codeFold:
    '\n```python {title="example.py" linenos=true}\ndef compute(x: float) -> float:\n    # >>> accordion: Calibration constants\n    ALPHA = 0.0412\n    BETA = 1.8830\n    # <<< accordion\n    return x * ALPHA + BETA\n```\n',
  mermaid:
    "\n```mermaid\ngraph LR\n  Draft --> Audit\n  Audit -->|Clean| Publish\n```\n",
  sceneBreak: "\n***\n",
};

export function MarkdownEditor({
  path,
  content,
  files,
  isDirty,
  isLight,
  onChange,
  onRevert,
  onSelectFile,
}: MarkdownEditorProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>("dark");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  const parsedFm = useMemo(() => parseFrontmatter(content), [content]);
  const docKind = useMemo(() => detectDocumentKind(path), [path]);
  const serialRoot = useMemo(() => extractSerialRoot(path), [path]);
  const rendered = useMemo(() => renderAuthorPressMarkdown(parsedFm.body), [parsedFm.body]);

  // Render Mermaid diagrams progressively on the client
  useEffect(() => {
    if (viewMode === "write") return;
    const container = previewRef.current;
    if (!container) return;

    const nodes = Array.from(container.querySelectorAll<HTMLElement>(".ap-mermaid"));
    if (nodes.length === 0) return;

    let cancelled = false;
    import("mermaid")
      .then(async ({ default: mermaid }) => {
        if (cancelled) return;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: previewTheme === "dark" ? "dark" : "default",
        });

        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          const src = el.getAttribute("data-mermaid-src") ?? el.textContent ?? "";
          if (!src.trim()) continue;
          try {
            const id = `ap-mmd-${Date.now()}-${i}`;
            const { svg } = await mermaid.render(id, src);
            if (!cancelled) {
              el.innerHTML = svg;
            }
          } catch {
            // Keep pre fallback visible during partial Mermaid typing
          }
        }
      })
      .catch(() => {
        // Fallback pre stays visible if mermaid chunk fails to load
      });

    return () => {
      cancelled = true;
    };
  }, [rendered.html, previewTheme, viewMode]);

  function handlePreviewClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    const copyBtn = target?.closest<HTMLButtonElement>(".ap-copy-btn");
    if (!copyBtn) return;

    const rawCode = copyBtn.getAttribute("data-copy-code") ?? "";
    navigator.clipboard?.writeText(rawCode).then(() => {
      const prev = copyBtn.textContent;
      copyBtn.textContent = "Copied!";
      window.setTimeout(() => {
        copyBtn.textContent = prev || "Copy";
      }, 1400);
    });
  }

  function handleFrontmatterUpdate(nextFm: Record<string, unknown>) {
    onChange(serializeFrontmatter(nextFm, parsedFm.body));
  }

  function handleBodyChange(nextBody: string) {
    if (parsedFm.hasFrontmatter && Object.keys(parsedFm.frontmatter).length > 0) {
      onChange(serializeFrontmatter(parsedFm.frontmatter, nextBody));
    } else if (parsedFm.hasFrontmatter) {
      onChange(`---\n${parsedFm.rawYaml}\n---\n\n${nextBody}`);
    } else {
      onChange(nextBody);
    }
  }

  function insertSnippet(snippet: string) {
    const el = textareaRef.current;
    if (!el) {
      handleBodyChange(`${parsedFm.body}${snippet}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const updated = parsedFm.body.slice(0, start) + snippet + parsedFm.body.slice(end);
    handleBodyChange(updated);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.selectionStart = pos;
      el.selectionEnd = pos;
    });
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const updated = parsedFm.body.slice(0, start) + "  " + parsedFm.body.slice(end);
    handleBodyChange(updated);
    window.requestAnimationFrame(() => {
      el.selectionStart = start + 2;
      el.selectionEnd = start + 2;
    });
  }

  const docTitle = String(parsedFm.frontmatter.title || path.split("/").pop() || "Untitled");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Editor Toolbar */}
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
          isLight ? "border-slate-200 bg-slate-50/80" : "border-slate-800 bg-slate-900/50"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex rounded-md border p-0.5 ${
              isLight ? "border-slate-300 bg-white" : "border-slate-700 bg-slate-950/60"
            }`}
          >
            {(
              [
                ["split", "Split", Columns2],
                ["write", "Write", PenLine],
                ["preview", "Preview", Eye],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                  viewMode === mode
                    ? "bg-amber-500 text-slate-950"
                    : isLight
                      ? "text-slate-600 hover:bg-slate-100"
                      : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>

          {viewMode !== "preview" && (
            <div className="hidden flex-wrap items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={() => insertSnippet(SNIPPETS.accordion)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-700 hover:border-amber-500"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/60"
                }`}
              >
                <ChevronsUpDown className="h-3 w-3 text-amber-400" />
                Accordion
              </button>
              <button
                type="button"
                onClick={() => insertSnippet(SNIPPETS.codeFold)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-700 hover:border-amber-500"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/60"
                }`}
              >
                <Code2 className="h-3 w-3 text-amber-400" />
                Code Fold
              </button>
              <button
                type="button"
                onClick={() => insertSnippet(SNIPPETS.mermaid)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-700 hover:border-amber-500"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/60"
                }`}
              >
                <GitGraph className="h-3 w-3 text-amber-400" />
                Mermaid
              </button>
              <button
                type="button"
                onClick={() => insertSnippet(SNIPPETS.sceneBreak)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-700 hover:border-amber-500"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/60"
                }`}
              >
                <Minus className="h-3 w-3 text-amber-400" />
                Scene Break
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
          {viewMode !== "write" && (
            <div
              className={`inline-flex rounded-md border p-0.5 ${
                isLight ? "border-slate-300 bg-white" : "border-slate-700 bg-slate-950/60"
              }`}
            >
              {(["dark", "light", "sepia"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPreviewTheme(t)}
                  className={`cursor-pointer rounded px-2 py-0.5 text-[11px] capitalize ${
                    previewTheme === t
                      ? "bg-amber-500/20 font-semibold text-amber-400"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          <span className="text-slate-400">
            {rendered.wordCount} words &bull; {rendered.readingMinutes} min
          </span>

          {isDirty && (
            <button
              type="button"
              onClick={onRevert}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-slate-300 hover:border-amber-500/50 hover:text-amber-300"
            >
              <RotateCcw className="h-3 w-3" />
              Revert
            </button>
          )}
        </div>
      </div>

      {serialRoot && (
        <SerialAnchorHud
          files={files}
          serialRoot={serialRoot}
          activePath={path}
          isLight={isLight}
          onSelectFile={onSelectFile}
        />
      )}

      <FrontmatterDrawer
        docKind={docKind}
        frontmatter={parsedFm.frontmatter}
        error={parsedFm.error}
        isLight={isLight}
        onUpdate={handleFrontmatterUpdate}
      />

      {rendered.warnings.length > 0 && (
        <div className="shrink-0 space-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
          {rendered.warnings.map((w, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Split Write & Live Preview Panes */}
      <div
        className={`grid min-h-0 flex-1 ${
          viewMode === "split" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {viewMode !== "preview" && (
          <textarea
            ref={textareaRef}
            value={parsedFm.body}
            onChange={(e) => handleBodyChange(e.target.value)}
            onKeyDown={handleEditorKeyDown}
            spellCheck={false}
            aria-label={`Markdown body for ${path}`}
            className={`min-h-0 resize-none border-b p-5 font-mono text-sm leading-relaxed focus:outline-none md:border-r md:border-b-0 ${
              isLight
                ? "border-slate-200 bg-white text-slate-900"
                : "border-slate-800 bg-[#0d121c] text-slate-100"
            }`}
          />
        )}

        {viewMode !== "write" && (
          <div
            ref={previewRef}
            onClick={handlePreviewClick}
            data-preview-theme={previewTheme}
            className="ap-preview min-h-0 overflow-y-auto px-6 py-6 sm:px-10"
          >
            <div className="mx-auto max-w-2xl">
              <header className="mb-6 border-b border-[var(--ap-border)] pb-4">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--ap-accent)] uppercase">
                  {docKind} Preview
                </div>
                <h1 className="mt-1 text-2xl font-bold">{docTitle}</h1>
                {typeof parsedFm.frontmatter.subtitle === "string" &&
                  parsedFm.frontmatter.subtitle && (
                    <p className="mt-1 text-sm text-[var(--ap-text-muted)]">
                      {parsedFm.frontmatter.subtitle}
                    </p>
                  )}
              </header>

              <article
                className="ap-prose"
                dangerouslySetInnerHTML={{ __html: rendered.html }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
