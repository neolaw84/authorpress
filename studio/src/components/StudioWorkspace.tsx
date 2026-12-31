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
  PanelLeftClose,
  PanelLeftOpen,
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
import { PublishPanel } from "@/components/PublishPanel";
import { RepoOnboarding } from "@/components/RepoOnboarding";
import { ThemeStudio } from "@/components/ThemeStudio";
import { YamlFormBuilder } from "@/components/YamlFormBuilder";
import {
  getSiteDenylist,
  loadLocalDenylist,
  runOpsecAudit,
  saveLocalDenylist,
  setSiteDenylist,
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

  const [baseline, setBaseline] = useState<Record<string, string>>(() =>
    isSandbox ? getBaselineFiles() : {},
  );
  const [files, setFiles] = useState<Record<string, string>>(() =>
    isSandbox ? getBaselineFiles() : {},
  );
  const [githubState, setGithubState] = useState<"loading" | "unbound" | "empty" | "ready">(
    isSandbox ? "ready" : "loading",
  );
  const [repoLabel, setRepoLabel] = useState<string>("");
  const [githubLoadError, setGithubLoadError] = useState<string | null>(null);
  const [localDenylist, setLocalDenylist] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>(DEFAULT_PATH);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("editor");
  const [uiTheme, setUiTheme] = useState<"dark" | "light">("dark");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(
    connected ? "GitHub App installation connected." : null,
  );

  useEffect(() => {
    setLocalDenylist(loadLocalDenylist());
    if (isSandbox) {
      const loaded = loadSandboxFiles();
      setFiles(loaded);
      if (!loaded[DEFAULT_PATH]) {
        setSelectedPath(Object.keys(loaded)[0] ?? "site.yaml");
      }
      setHydrated(true);
      return;
    }

    setHydrated(true);
    fetch("/api/github/files", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          empty?: boolean;
          files?: Record<string, string>;
          binding?: { repo_owner?: string; repo_name?: string };
          error?: string;
        };
        if (res.status === 401 || res.status === 404) {
          setGithubState("unbound");
          setGithubLoadError(data.error ?? null);
          return;
        }
        if (!res.ok) {
          setGithubState("unbound");
          setGithubLoadError(data.error || "Could not load repository files.");
          return;
        }
        const label =
          data.binding?.repo_owner && data.binding?.repo_name
            ? `${data.binding.repo_owner}/${data.binding.repo_name}`
            : "";
        setRepoLabel(label);

        const repoFiles = data.files ?? {};
        if (data.empty || !repoFiles["site.yaml"]) {
          setGithubState("empty");
          return;
        }
        setBaseline(repoFiles);
        setFiles(repoFiles);
        const firstMd =
          Object.keys(repoFiles).find((p) => p.startsWith("content/") && p.endsWith(".md")) ??
          "site.yaml";
        setSelectedPath(firstMd);
        setGithubState("ready");
      })
      .catch(() => {
        setGithubState("unbound");
        setGithubLoadError("Network error while loading GitHub repository.");
      });
  }, [isSandbox]);

  useEffect(() => {
    if (isSandbox && hydrated) {
      saveSandboxFiles(files);
    }
  }, [files, hydrated, isSandbox]);

  useEffect(() => {
    if (hydrated) {
      saveLocalDenylist(localDenylist);
    }
  }, [localDenylist, hydrated]);

  const denylist = useMemo(
    () => (files["site.yaml"] ? getSiteDenylist(files["site.yaml"]) : localDenylist),
    [files, localDenylist],
  );

  function handleDenylistChange(next: string[]) {
    if (files["site.yaml"]) {
      setFiles((prev) => ({
        ...prev,
        "site.yaml": setSiteDenylist(prev["site.yaml"], next),
      }));
      return;
    }
    setLocalDenylist(next);
  }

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
    setBaseline(getBaselineFiles());
    setFiles(fresh);
    setSelectedPath(fresh[DEFAULT_PATH] ? DEFAULT_PATH : "site.yaml");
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
          {activeTab === "editor" && (isSandbox || githubState === "ready") && (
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
          )}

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
            {isSandbox ? "Sandbox Demo" : repoLabel || "GitHub Repo"}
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
          <Link
            href="/guides/cdn"
            className={`hidden rounded-md border px-2.5 py-1.5 text-xs font-medium sm:inline-flex ${
              isLight
                ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            CDN Guides
          </Link>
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

      {/* Main Split Shell or GitHub Onboarding */}
      {!isSandbox && githubState === "loading" ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          Loading bound GitHub repository...
        </div>
      ) : !isSandbox && (githubState === "unbound" || githubState === "empty") ? (
        <RepoOnboarding
          state={githubState}
          repoFullName={repoLabel}
          authError={githubLoadError}
          isLight={isLight}
          onInitialized={(createdFiles) => {
            setBaseline(createdFiles);
            setFiles(createdFiles);
            setSelectedPath("site.yaml");
            setGithubState("ready");
            showToast(`Initialized AuthorPress inside ${repoLabel}`);
          }}
        />
      ) : (
      <div className="relative flex min-h-0 flex-1">
        {/* Desktop Sidebar (Editor Only) */}
        {activeTab === "editor" && !sidebarCollapsed && (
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
        )}

        {/* Mobile Drawer Sidebar (Editor Only) */}
        {activeTab === "editor" && mobileSidebarOpen && (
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
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed((v) => !v)}
                    title={sidebarCollapsed ? "Show File Tree" : "Hide File Tree"}
                    aria-label={sidebarCollapsed ? "Show File Tree" : "Hide File Tree"}
                    className={`hidden cursor-pointer rounded border p-1 lg:inline-flex ${
                      isLight
                        ? "border-slate-300 bg-white text-slate-600 hover:text-slate-900"
                        : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-100"
                    }`}
                  >
                    {sidebarCollapsed ? (
                      <PanelLeftOpen className="h-3.5 w-3.5" />
                    ) : (
                      <PanelLeftClose className="h-3.5 w-3.5" />
                    )}
                  </button>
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
              repoLabel={repoLabel}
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
              onDenylistChange={handleDenylistChange}
              onAddCleanImage={handleAddCleanImage}
              onOpenFile={(path) => {
                setSelectedPath(path);
                setActiveTab("editor");
              }}
            />
          )}

          {activeTab === "publish" && (
            <PublishPanel
              files={files}
              baselinePublishYaml={baseline[".github/workflows/publish.yml"]}
              changes={changes}
              isSandbox={isSandbox}
              isLight={isLight}
              opsecErrorCount={opsecReport.errorCount}
              opsecWarningCount={opsecReport.warningCount}
              repoLabel={repoLabel}
              onRevertFile={handleRevertFile}
              onResetSandbox={handleResetSandbox}
              onUpdateFile={handleUpdateSpecificFile}
              onOpenYamlFile={(path) => {
                setSelectedPath(path);
                setActiveTab("yaml");
              }}
              onCommitSuccess={(committed) => {
                setBaseline(committed);
                showToast("Committed changes to GitHub.");
              }}
            />
          )}
        </main>
      </div>
      )}
    </div>
  );
}
