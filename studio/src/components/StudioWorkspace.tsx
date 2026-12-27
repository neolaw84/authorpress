"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import yaml from "js-yaml";
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FolderTree,
  GitBranch,
  Menu,
  Moon,
  Palette,
  PenLine,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import cssContract from "@/schemas/css-contract.json";
import { FileTree } from "@/components/FileTree";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import {
  computeFileChanges,
  getBaselineFiles,
  isImageDataUri,
  loadSandboxFiles,
  resetSandboxFiles,
  saveSandboxFiles,
} from "@/lib/sandbox-fs";

type WorkspaceTab = "editor" | "yaml" | "theme" | "opsec" | "publish";

interface StudioWorkspaceProps {
  initialMode: "sandbox" | "github";
  connected?: boolean;
  errorMessage?: string;
}

interface ParsedSiteSummary {
  valid: boolean;
  error?: string;
  title?: string;
  domain?: string;
  authorName?: string;
  preset?: string;
  cssMode?: string;
  navLayout?: string;
  collections?: Array<{ id?: string; type?: string; title?: string; url_prefix?: string }>;
}

interface OpsecFinding {
  path: string;
  rule: string;
  detail: string;
}

const DEFAULT_PATH = "content/articles/2026-10-10-cold-chain-telemetry.md";

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function StudioWorkspace({
  initialMode,
  connected = false,
  errorMessage,
}: StudioWorkspaceProps) {
  const isSandbox = initialMode === "sandbox";
  const baseline = useMemo(() => getBaselineFiles(), []);

  const [files, setFiles] = useState<Record<string, string>>(() => getBaselineFiles());
  const [hydrated, setHydrated] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>(DEFAULT_PATH);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("editor");
  const [uiTheme, setUiTheme] = useState<"dark" | "light">("dark");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState("Update site content via AuthorPress Studio");
  const [publishLog, setPublishLog] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(
    connected ? "GitHub App installation connected." : null,
  );

  useEffect(() => {
    if (isSandbox) {
      const loaded = loadSandboxFiles();
      setFiles(loaded);
      if (!loaded[DEFAULT_PATH]) {
        setSelectedPath(Object.keys(loaded)[0] ?? "site.yaml");
      }
    }
    setHydrated(true);
  }, [isSandbox]);

  useEffect(() => {
    if (isSandbox && hydrated) {
      saveSandboxFiles(files);
    }
  }, [files, hydrated, isSandbox]);

  const changes = useMemo(() => computeFileChanges(files, baseline), [files, baseline]);
  const changeSet = useMemo(() => new Set(changes.map((c) => c.path)), [changes]);
  const activeContent = files[selectedPath] ?? "";
  const isLight = uiTheme === "light";

  function showToast(msg: string) {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }

  function handleSelectFile(path: string) {
    setSelectedPath(path);
    setMobileSidebarOpen(false);
  }

  function handleEditContent(nextContent: string) {
    setFiles((prev) => ({ ...prev, [selectedPath]: nextContent }));
  }

  function handleCreateFile(path: string, content: string) {
    setFiles((prev) => ({ ...prev, [path]: content }));
    setSelectedPath(path);
    setActiveTab("editor");
    setMobileSidebarOpen(false);
    showToast(`Created ${path}`);
  }

  function handleDeleteFile(path: string) {
    if (path === "site.yaml") return;
    setFiles((prev) => {
      const next = { ...prev };
      delete next[path];
      if (selectedPath === path) {
        setSelectedPath(next["site.yaml"] !== undefined ? "site.yaml" : Object.keys(next)[0] ?? "");
      }
      return next;
    });
    showToast(`Deleted ${path}`);
  }

  function handleRevertFile(path: string) {
    if (Object.prototype.hasOwnProperty.call(baseline, path)) {
      setFiles((prev) => ({ ...prev, [path]: baseline[path] }));
      showToast(`Reverted ${path}`);
    } else {
      handleDeleteFile(path);
    }
  }

  function handleResetSandbox() {
    const fresh = resetSandboxFiles();
    setFiles(fresh);
    setSelectedPath(fresh[DEFAULT_PATH] ? DEFAULT_PATH : "site.yaml");
    setPublishLog(null);
    showToast("Sandbox reset to baseline example.");
  }

  function handleOpenCustomCss() {
    const target = "assets/css/custom.css";
    if (!Object.prototype.hasOwnProperty.call(files, target)) {
      setFiles((prev) => ({
        ...prev,
        [target]:
          "@layer custom {\n  :root,\n  [data-theme=\"dark\"] {\n    --ap-accent: #f5a65b;\n  }\n}\n",
      }));
    }
    setSelectedPath(target);
    setActiveTab("editor");
    showToast("Opened assets/css/custom.css");
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const updated = activeContent.slice(0, start) + "  " + activeContent.slice(end);
    handleEditContent(updated);
    window.requestAnimationFrame(() => {
      el.selectionStart = start + 2;
      el.selectionEnd = start + 2;
    });
  }

  const yamlTargetPath =
    selectedPath.endsWith(".yaml") || selectedPath.endsWith(".yml") ? selectedPath : "site.yaml";

  const parsedSite = useMemo<ParsedSiteSummary>(() => {
    const raw = files["site.yaml"] ?? "";
    try {
      const doc = yaml.load(raw) as Record<string, unknown> | null;
      if (!doc || typeof doc !== "object") {
        return { valid: false, error: "site.yaml must be a YAML mapping." };
      }
      const site = (doc.site ?? {}) as Record<string, unknown>;
      const author = (doc.author ?? {}) as Record<string, unknown>;
      const theme = (doc.theme ?? {}) as Record<string, unknown>;
      const nav = (doc.navigation ?? {}) as Record<string, unknown>;
      const collections = Array.isArray(doc.collections)
        ? (doc.collections as ParsedSiteSummary["collections"])
        : [];
      return {
        valid: true,
        title: String(site.title ?? "(untitled)"),
        domain: String(site.domain ?? ""),
        authorName: String(author.name ?? ""),
        preset: String(theme.preset ?? "slate-amber"),
        cssMode: String(theme.css_mode ?? "extend"),
        navLayout: String(nav.layout ?? "topbar"),
        collections,
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Invalid YAML syntax.",
      };
    }
  }, [files]);

  const opsecFindings = useMemo<OpsecFinding[]>(() => {
    const findings: OpsecFinding[] = [];
    for (const [path, content] of Object.entries(files)) {
      if (isImageDataUri(content)) continue;
      if (path.endsWith(".md")) {
        const fmMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
        if (fmMatch && /^\s*draft\s*:/m.test(fmMatch[1])) {
          findings.push({
            path,
            rule: "legacy-draft-key",
            detail: 'Legacy "draft:" key detected; use publish_status: "draft" | "publish".',
          });
        }
        if (/<style[\s>]/i.test(content) || /\sstyle\s*=\s*["']/i.test(content)) {
          findings.push({
            path,
            rule: "inline-css",
            detail: "Inline <style> tag or style=\"...\" attribute violates strict CSS separation.",
          });
        }
      }
    }
    return findings;
  }, [files]);

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof PenLine;
    badge?: number | string;
  }> = [
    { id: "editor", label: "Editor", icon: PenLine },
    { id: "yaml", label: "YAML GUI", icon: FileCode2 },
    { id: "theme", label: "Theme & CSS", icon: Palette },
    {
      id: "opsec",
      label: "OPSEC Guard",
      icon: ShieldCheck,
      badge: opsecFindings.length > 0 ? opsecFindings.length : undefined,
    },
    {
      id: "publish",
      label: "Publish",
      icon: Rocket,
      badge: changes.length > 0 ? changes.length : undefined,
    },
  ];

  const totalTokens = useMemo(() => {
    return Object.values(cssContract.tokens).reduce((acc, arr) => acc + arr.length, 0);
  }, []);

  return (
    <div
      className={`flex h-screen flex-col overflow-hidden ${
        isLight ? "bg-white text-slate-900" : "bg-[#0b0f17] text-slate-100"
      }`}
    >
      {/* Workspace Topbar */}
      <header
        className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 ${
          isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/90"
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen((v) => !v)}
            aria-label="Toggle file tree"
            className={`inline-flex cursor-pointer rounded-md border p-1.5 lg:hidden ${
              isLight ? "border-slate-300 bg-white" : "border-slate-700 bg-slate-800"
            }`}
          >
            {mobileSidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight hover:opacity-85"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
              <Sparkles className="h-4 w-4" />
            </span>
            <span>AuthorPress Studio</span>
          </Link>

          <span
            className={`hidden items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex ${
              isSandbox
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                : "border border-sky-500/30 bg-sky-500/10 text-sky-400"
            }`}
          >
            <GitBranch className="h-3 w-3" />
            {isSandbox ? "Sandbox Demo" : "GitHub Repo"}
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-amber-500 text-slate-950 shadow-sm"
                    : isLight
                      ? "text-slate-600 hover:bg-slate-200/70"
                      : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active
                        ? "bg-slate-950/20 text-slate-950"
                        : "bg-amber-500/20 text-amber-400"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUiTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle Studio UI Theme"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
              isLight
                ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isLight ? "Dark" : "Light"}</span>
          </button>
        </div>
      </header>

      {(errorMessage || statusToast) && (
        <div className="shrink-0 space-y-1 px-4 pt-2">
          {errorMessage && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              GitHub connection notice: {errorMessage}
            </div>
          )}
          {statusToast && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
              {statusToast}
            </div>
          )}
        </div>
      )}

      {/* Main Split Shell */}
      <div className="relative flex min-h-0 flex-1">
        {/* Desktop Sidebar */}
        <div className="hidden w-72 shrink-0 lg:block">
          <FileTree
            files={files}
            baseline={baseline}
            selectedPath={selectedPath}
            onSelect={handleSelectFile}
            onCreateFile={handleCreateFile}
            onDeleteFile={handleDeleteFile}
            onResetSandbox={handleResetSandbox}
            isSandbox={isSandbox}
            isLight={isLight}
          />
        </div>

        {/* Mobile Drawer Sidebar */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-72 max-w-[85vw] shadow-2xl">
              <FileTree
                files={files}
                baseline={baseline}
                selectedPath={selectedPath}
                onSelect={handleSelectFile}
                onCreateFile={handleCreateFile}
                onDeleteFile={handleDeleteFile}
                onResetSandbox={handleResetSandbox}
                isSandbox={isSandbox}
                isLight={isLight}
              />
            </div>
            <button
              type="button"
              aria-label="Close file tree"
              onClick={() => setMobileSidebarOpen(false)}
              className="flex-1 bg-black/50"
            />
          </div>
        )}

        {/* Active Tab Stage */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {activeTab === "editor" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div
                className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
                  isLight ? "border-slate-200 bg-slate-50/70" : "border-slate-800 bg-slate-900/40"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FolderTree className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate font-mono font-medium">{selectedPath}</span>
                  {changeSet.has(selectedPath) && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                      Edited
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  {!isImageDataUri(activeContent) && (
                    <>
                      <span>{countWords(activeContent)} words</span>
                      <span>{activeContent.split("\n").length} lines</span>
                    </>
                  )}
                  {changeSet.has(selectedPath) && (
                    <button
                      type="button"
                      onClick={() => handleRevertFile(selectedPath)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-slate-300 hover:border-amber-500/50 hover:text-amber-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Revert
                    </button>
                  )}
                </div>
              </div>

              {isImageDataUri(activeContent) ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-auto p-8">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeContent}
                    alt={selectedPath}
                    className="max-h-72 rounded-lg border border-slate-700 bg-slate-900 p-2 shadow-lg"
                  />
                  <p className="text-xs text-slate-400">
                    Binary media preview (<code className="text-amber-300">{selectedPath}</code>).
                    Client-side EXIF stripping arrives on Day 4.
                  </p>
                </div>
              ) : selectedPath.toLowerCase().endsWith(".md") ? (
                <MarkdownEditor
                  path={selectedPath}
                  content={activeContent}
                  files={files}
                  isDirty={changeSet.has(selectedPath)}
                  isLight={isLight}
                  onChange={handleEditContent}
                  onRevert={() => handleRevertFile(selectedPath)}
                  onSelectFile={handleSelectFile}
                />
              ) : (
                <textarea
                  value={activeContent}
                  onChange={(e) => handleEditContent(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  spellCheck={false}
                  aria-label={`Edit ${selectedPath}`}
                  className={`min-h-0 flex-1 resize-none p-5 font-mono text-sm leading-relaxed focus:outline-none ${
                    isLight ? "bg-white text-slate-900" : "bg-[#0d121c] text-slate-100"
                  }`}
                />
              )}
            </div>
          )}

          {activeTab === "yaml" && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="mx-auto max-w-4xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">YAML Configuration Overview</h2>
                    <p className="text-xs text-slate-400">
                      Live parsed summary of <code className="text-amber-300">site.yaml</code>{" "}
                      (Day 4 expands this into full schema-driven forms).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                        parsedSite.valid
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {parsedSite.valid ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {parsedSite.valid ? "Valid YAML" : "YAML Error"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(yamlTargetPath);
                        setActiveTab("editor");
                      }}
                      className="cursor-pointer rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      Edit Raw YAML ({yamlTargetPath})
                    </button>
                  </div>
                </div>

                {!parsedSite.valid ? (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
                    {parsedSite.error}
                  </div>
                ) : (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {[
                        ["Site Title", parsedSite.title],
                        ["Author", parsedSite.authorName],
                        ["Domain", parsedSite.domain],
                        ["Theme Preset", parsedSite.preset],
                        ["CSS Mode", parsedSite.cssMode],
                        ["Nav Layout", parsedSite.navLayout],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className={`rounded-lg border p-4 ${
                            isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
                          }`}
                        >
                          <div className="text-[11px] font-medium text-slate-400">{label}</div>
                          <div className="mt-1 truncate text-sm font-semibold">{val || "—"}</div>
                        </div>
                      ))}
                    </div>

                    <div
                      className={`rounded-lg border p-4 ${
                        isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
                      }`}
                    >
                      <h3 className="text-sm font-semibold">
                        Declared Collections ({parsedSite.collections?.length ?? 0})
                      </h3>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {parsedSite.collections?.map((col, idx) => (
                          <div
                            key={col.id ?? idx}
                            className={`rounded-md border px-3 py-2 text-xs ${
                              isLight
                                ? "border-slate-200 bg-white"
                                : "border-slate-800 bg-slate-950/60"
                            }`}
                          >
                            <div className="flex items-center justify-between font-medium">
                              <span>{col.title || col.id}</span>
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-400 uppercase">
                                {col.type}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-slate-400">
                              {col.url_prefix}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === "theme" && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="mx-auto max-w-4xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">BYO-CSS Component &amp; Token Contract</h2>
                    <p className="text-xs text-slate-400">
                      {cssContract.components.length} semantic component selectors &amp;{" "}
                      {totalTokens} Dark/Light CSS tokens exported from AuthorPress.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCustomCss}
                    className="cursor-pointer rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Create / Open assets/css/custom.css
                  </button>
                </div>

                <div
                  className={`overflow-hidden rounded-lg border ${
                    isLight ? "border-slate-200" : "border-slate-800"
                  }`}
                >
                  <table className="w-full text-left text-xs">
                    <thead className={isLight ? "bg-slate-100" : "bg-slate-900"}>
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Component</th>
                        <th className="px-4 py-2.5 font-semibold">Selectors</th>
                        <th className="px-4 py-2.5 font-semibold">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? "divide-slate-200" : "divide-slate-800"}`}>
                      {cssContract.components.map((comp) => (
                        <tr key={comp.id}>
                          <td className="px-4 py-2.5 font-medium whitespace-nowrap">{comp.name}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-amber-400">
                            {comp.selector}
                          </td>
                          <td className="px-4 py-2.5 text-slate-400">{comp.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === "opsec" && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="mx-auto max-w-3xl space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Pre-Commit OPSEC Guard</h2>
                  <p className="text-xs text-slate-400">
                    Scans Markdown files in your workspace for legacy{" "}
                    <code className="text-amber-300">draft:</code> keys and forbidden inline CSS
                    (EXIF stripping &amp; custom denylist arrive on Day 4).
                  </p>
                </div>

                {opsecFindings.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <span>
                      All {Object.keys(files).length} workspace files passed inline-CSS and
                      frontmatter schema checks.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {opsecFindings.map((finding, idx) => (
                      <div
                        key={`${finding.path}-${idx}`}
                        className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold text-amber-300">
                            {finding.path}
                          </div>
                          <p className="mt-1 text-slate-300">{finding.detail}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPath(finding.path);
                            setActiveTab("editor");
                          }}
                          className="shrink-0 cursor-pointer rounded border border-amber-500/40 px-2.5 py-1 font-medium text-amber-300 hover:bg-amber-500/20"
                        >
                          Open File
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "publish" && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="mx-auto max-w-3xl space-y-5">
                <div>
                  <h2 className="text-lg font-semibold">
                    {isSandbox ? "Staged Changes & Dry-Run Publish" : "Commit & Publish to CDN"}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {isSandbox
                      ? "Preview your staged edits locally in Sandbox Mode. Connect a GitHub App repo to push real commits and trigger CDN workflows."
                      : "Commit changes to your bound AuthorPress repository and trigger your CDN deploy workflow."}
                  </p>
                </div>

                <div
                  className={`rounded-lg border p-4 ${
                    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Staged Changes ({changes.length})</h3>
                    {changes.length > 0 && isSandbox && (
                      <button
                        type="button"
                        onClick={handleResetSandbox}
                        className="cursor-pointer text-xs text-rose-400 hover:underline"
                      >
                        Reset All
                      </button>
                    )}
                  </div>

                  {changes.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">
                      Working tree is clean — edit any file in the left sidebar to stage changes.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-1.5">
                      {changes.map((c) => (
                        <li
                          key={c.path}
                          className={`flex items-center justify-between gap-2 rounded border px-3 py-1.5 text-xs ${
                            isLight
                              ? "border-slate-200 bg-white"
                              : "border-slate-800 bg-slate-950/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                c.kind === "added"
                                  ? "bg-emerald-500/20 text-emerald-400"
                                  : c.kind === "deleted"
                                    ? "bg-rose-500/20 text-rose-400"
                                    : "bg-amber-500/20 text-amber-400"
                              }`}
                            >
                              {c.kind}
                            </span>
                            <span className="truncate font-mono">{c.path}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRevertFile(c.path)}
                            className="shrink-0 cursor-pointer text-[11px] text-slate-400 hover:text-amber-400"
                          >
                            Revert
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div
                  className={`space-y-3 rounded-lg border p-4 ${
                    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
                  }`}
                >
                  <label className="block text-xs font-medium text-slate-400">
                    Commit Message
                    <input
                      type="text"
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      className={`mt-1.5 w-full rounded-md border px-3 py-2 text-xs ${
                        isLight
                          ? "border-slate-300 bg-white text-slate-900"
                          : "border-slate-700 bg-slate-950 text-slate-100"
                      }`}
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPublishLog(
                          `[Dry-Run] Verified ${changes.length} staged change(s) with message "${commitMessage}". ` +
                            `OPSEC check: ${opsecFindings.length} issue(s). Ready to dispatch .github/workflows/publish.yml.`,
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      {isSandbox ? "Simulate Publish" : "Commit & Dispatch Workflow"}
                    </button>

                    {!isSandbox && (
                      <Link
                        href="/"
                        className="text-xs font-medium text-sky-400 hover:underline"
                      >
                        Manage GitHub App Connection
                      </Link>
                    )}
                  </div>

                  {publishLog && (
                    <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-xs text-emerald-300">
                      {publishLog}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
