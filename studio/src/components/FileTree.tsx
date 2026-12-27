"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  buildFileTree,
  computeFileChanges,
  scaffoldBlogPost,
  scaffoldSerialChapter,
  type FileChangeKind,
  type FileTreeNode,
} from "@/lib/sandbox-fs";

interface FileTreeProps {
  files: Record<string, string>;
  baseline: Record<string, string>;
  selectedPath: string;
  onSelect: (path: string) => void;
  onCreateFile: (path: string, content: string) => void;
  onDeleteFile: (path: string) => void;
  onResetSandbox: () => void;
  isSandbox: boolean;
  isLight: boolean;
}

type CreatorKind = "post" | "chapter" | "custom";

function getFileIcon(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".webp")) {
    return ImageIcon;
  }
  if (lower.endsWith(".css")) {
    return Palette;
  }
  if (lower.endsWith(".yaml") || lower.endsWith(".yml") || lower.endsWith(".json")) {
    return FileCode2;
  }
  return FileText;
}

export function FileTree({
  files,
  baseline,
  selectedPath,
  onSelect,
  onCreateFile,
  onDeleteFile,
  onResetSandbox,
  isSandbox,
  isLight,
}: FileTreeProps) {
  const [query, setQuery] = useState("");
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [showCreator, setShowCreator] = useState(false);
  const [creatorKind, setCreatorKind] = useState<CreatorKind>("post");
  const [blogDir, setBlogDir] = useState("content/articles");
  const [volumeSlug, setVolumeSlug] = useState("vol-02");
  const [newTitle, setNewTitle] = useState("");
  const [customPath, setCustomPath] = useState("assets/css/custom.css");
  const [confirmReset, setConfirmReset] = useState(false);

  const changeMap = useMemo(() => {
    const map = new Map<string, FileChangeKind>();
    for (const c of computeFileChanges(files, baseline)) {
      map.set(c.path, c.kind);
    }
    return map;
  }, [files, baseline]);

  const filteredPaths = useMemo(() => {
    const allPaths = Object.keys(files);
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return allPaths;
    return allPaths.filter((p) => p.toLowerCase().includes(trimmed));
  }, [files, query]);

  const treeNodes = useMemo(() => buildFileTree(filteredPaths), [filteredPaths]);

  function toggleDir(dirPath: string) {
    setCollapsedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (creatorKind === "post") {
      const created = scaffoldBlogPost(blogDir, newTitle);
      onCreateFile(created.path, created.content);
    } else if (creatorKind === "chapter") {
      const created = scaffoldSerialChapter(
        "content/serials/ashes-of-meridian",
        volumeSlug,
        Object.keys(files),
        newTitle,
      );
      onCreateFile(created.path, created.content);
    } else {
      const clean = customPath.trim().replace(/^\/+/, "");
      if (!clean) return;
      const starter = clean.endsWith(".css")
        ? "@layer custom {\n  :root {\n    --ap-accent: #f5a65b;\n  }\n}\n"
        : "";
      onCreateFile(clean, files[clean] ?? starter);
    }
    setNewTitle("");
    setShowCreator(false);
  }

  function handleResetClick() {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    onResetSandbox();
  }

  function renderNode(node: FileTreeNode, depth: number) {
    if (node.type === "dir") {
      const isExpanded = query.trim().length > 0 || !collapsedDirs[node.path];
      const FolderIcon = isExpanded ? FolderOpen : Folder;
      return (
        <div key={node.path}>
          <button
            type="button"
            onClick={() => toggleDir(node.path)}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
            className={`flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs font-medium transition ${
              isLight
                ? "text-slate-700 hover:bg-slate-200/70"
                : "text-slate-300 hover:bg-slate-800/70"
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
            )}
            <FolderIcon className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{node.name}</span>
          </button>
          {isExpanded && node.children?.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const Icon = getFileIcon(node.path);
    const isSelected = node.path === selectedPath;
    const changeKind = changeMap.get(node.path);

    return (
      <div
        key={node.path}
        style={{ paddingLeft: `${depth * 12 + 16}px` }}
        className={`group flex items-center justify-between gap-1 rounded-md py-1 pr-1.5 text-xs transition ${
          isSelected
            ? isLight
              ? "bg-amber-500/15 font-semibold text-amber-900 ring-1 ring-amber-500/40"
              : "bg-amber-500/15 font-semibold text-amber-200 ring-1 ring-amber-500/30"
            : isLight
              ? "text-slate-600 hover:bg-slate-200/70"
              : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(node.path)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
        >
          <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span className="truncate">{node.name}</span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {changeKind === "added" && (
            <span
              title="Added file"
              className="rounded bg-emerald-500/20 px-1 text-[10px] font-bold text-emerald-400"
            >
              A
            </span>
          )}
          {changeKind === "modified" && (
            <span
              title="Modified file"
              className="rounded bg-amber-500/20 px-1 text-[10px] font-bold text-amber-400"
            >
              M
            </span>
          )}
          {node.path !== "site.yaml" && (
            <button
              type="button"
              onClick={() => onDeleteFile(node.path)}
              title={`Delete ${node.name}`}
              className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 group-hover:inline-flex"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside
      className={`flex h-full flex-col border-r ${
        isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/70"
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 border-b px-3 py-2.5 ${
          isLight ? "border-slate-200" : "border-slate-800"
        }`}
      >
        <span
          className={`text-[11px] font-semibold tracking-wider uppercase ${
            isLight ? "text-slate-500" : "text-slate-400"
          }`}
        >
          Repository Files
        </span>
        <button
          type="button"
          onClick={() => setShowCreator((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-400 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
        >
          {showCreator ? <X className="h-3 w-3" /> : <FilePlus2 className="h-3 w-3" />}
          {showCreator ? "Close" : "+ New"}
        </button>
      </div>

      {showCreator && (
        <form
          onSubmit={handleCreateSubmit}
          className={`space-y-2 border-b p-3 text-xs ${
            isLight ? "border-slate-200 bg-white" : "border-slate-800 bg-slate-950/70"
          }`}
        >
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["post", "Post"],
                ["chapter", "Chapter"],
                ["custom", "File"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => setCreatorKind(kind)}
                className={`cursor-pointer rounded py-1 text-[11px] font-medium ${
                  creatorKind === kind
                    ? "bg-amber-500 text-slate-950"
                    : isLight
                      ? "bg-slate-100 text-slate-700"
                      : "bg-slate-800 text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {creatorKind === "post" && (
            <>
              <select
                value={blogDir}
                onChange={(e) => setBlogDir(e.target.value)}
                className={`w-full rounded border px-2 py-1 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              >
                <option value="content/articles">Articles Blog</option>
                <option value="content/short-stories">Short Stories Blog</option>
              </select>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Post title..."
                className={`w-full rounded border px-2 py-1 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              />
            </>
          )}

          {creatorKind === "chapter" && (
            <>
              <select
                value={volumeSlug}
                onChange={(e) => setVolumeSlug(e.target.value)}
                className={`w-full rounded border px-2 py-1 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              >
                <option value="vol-01">Volume 1 (vol-01)</option>
                <option value="vol-02">Volume 2 (vol-02)</option>
              </select>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Chapter title..."
                className={`w-full rounded border px-2 py-1 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              />
            </>
          )}

          {creatorKind === "custom" && (
            <input
              type="text"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              placeholder="assets/css/custom.css"
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${
                isLight
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-700 bg-slate-900 text-slate-100"
              }`}
            />
          )}

          <button
            type="submit"
            className="w-full cursor-pointer rounded bg-amber-500 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            Create Draft
          </button>
        </form>
      )}

      <div className="p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files..."
            className={`w-full rounded-md border py-1.5 pr-2 pl-8 text-xs focus:outline-none ${
              isLight
                ? "border-slate-300 bg-white text-slate-900 focus:border-amber-500"
                : "border-slate-800 bg-slate-950/60 text-slate-200 focus:border-amber-500/60"
            }`}
          />
        </div>
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {treeNodes.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-slate-500">No matching files.</p>
        ) : (
          treeNodes.map((node) => renderNode(node, 0))
        )}
      </div>

      {isSandbox && (
        <div
          className={`border-t p-2.5 ${isLight ? "border-slate-200" : "border-slate-800"}`}
        >
          <button
            type="button"
            onClick={handleResetClick}
            className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
              confirmReset
                ? "border-rose-500 bg-rose-500/15 text-rose-400"
                : isLight
                  ? "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {confirmReset ? "Click again to confirm reset" : "Reset Sandbox"}
          </button>
        </div>
      )}
    </aside>
  );
}
