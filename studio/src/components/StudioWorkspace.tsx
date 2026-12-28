"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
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
import { FileTree } from "@/components/FileTree";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { OpsecAuditPanel } from "@/components/OpsecAuditPanel";
import { ThemeStudio } from "@/components/ThemeStudio";
import { YamlFormBuilder } from "@/components/YamlFormBuilder";
import {
  loadLocalDenylist,
  runOpsecAudit,
  saveLocalDenylist,
} from "@/lib/opsec";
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
  const [denylist, setDenylist] = useState<string[]>([]);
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
    setDenylist(loadLocalDenylist());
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

  useEffect(() => {
    if (hydrated) {
      saveLocalDenylist(denylist);
    }
  }, [denylist, hydrated]);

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

  function handleUpdateSpecificFile(path: string, nextContent: string) {
    setFiles((prev) => ({ ...prev, [path]: nextContent }));
  }

  function handleAddCleanImage(path: string, dataUri: string) {
    setFiles((prev) => ({ ...prev, [path]: dataUri }));
    setSelectedPath(path);
    showToast(`Saved EXIF-clean image to ${path}`);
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

  const opsecReport = useMemo(() => runOpsecAudit(files, denylist), [files, denylist]);
  const totalOpsecIssues = opsecReport.errorCount + opsecReport.warningCount;

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof PenLine;
    badge?: number | string;
    badgeAlert?: boolean;
  }> = [
    { id: "editor", label: "Editor", icon: PenLine },
    { id: "yaml", label: "YAML GUI", icon: FileCode2 },
    { id: "theme", label: "Theme & CSS", icon: Palette },
    {
      id: "opsec",
      label: "OPSEC Guard",
      icon: ShieldCheck,
      badge: totalOpsecIssues > 0 ? totalOpsecIssues : undefined,
      badgeAlert: opsecReport.errorCount > 0,
    },
    {
      id: "publish",
      label: "Publish",
      icon: Rocket,
      badge: changes.length > 0 ? changes.length : undefined,
    },
  ];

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
                        : tab.badgeAlert
                          ? "bg-rose-500/25 text-rose-400"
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
                    Upload new images via the <strong>OPSEC Guard</strong> tab to strip EXIF locally.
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
            <YamlFormBuilder
              files={files}
              selectedPath={selectedPath}
              isLight={isLight}
              onUpdateFile={handleUpdateSpecificFile}
              onSelectFile={handleSelectFile}
            />
          )}

          {activeTab === "theme" && (
            <ThemeStudio
              files={files}
              isLight={isLight}
              onUpdateFile={handleUpdateSpecificFile}
              onOpenFile={(path) => {
                setSelectedPath(path);
                setActiveTab("editor");
              }}
            />
          )}

          {activeTab === "opsec" && (
            <OpsecAuditPanel
              files={files}
              denylist={denylist}
              isLight={isLight}
              onDenylistChange={setDenylist}
              onAddCleanImage={handleAddCleanImage}
              onOpenFile={(path) => {
                setSelectedPath(path);
                setActiveTab("editor");
              }}
            />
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
                            `OPSEC check: ${opsecReport.errorCount} error(s), ${opsecReport.warningCount} warning(s). ` +
                            (opsecReport.errorCount > 0
                              ? "Resolve OPSEC errors before publishing."
                              : "Ready to dispatch .github/workflows/publish.yml."),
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
