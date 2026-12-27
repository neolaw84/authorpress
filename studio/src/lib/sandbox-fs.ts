import sandboxFixture from "@/schemas/sandbox-fixture.json";

export type FileChangeKind = "added" | "modified" | "deleted";

export interface FileChange {
  path: string;
  kind: FileChangeKind;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  children?: FileTreeNode[];
}

export const SANDBOX_STORAGE_KEY = "authorpress_studio_sandbox_v1";

/**
 * Return a fresh copy of the preloaded example author repository.
 */
export function getBaselineFiles(): Record<string, string> {
  return { ...(sandboxFixture as Record<string, string>) };
}

/**
 * Load Sandbox files from localStorage, falling back cleanly to the baseline fixture.
 */
export function loadSandboxFiles(): Record<string, string> {
  const baseline = getBaselineFiles();
  if (typeof window === "undefined") {
    return baseline;
  }
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) {
      return baseline;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return baseline;
    }
    const entries = Object.entries(parsed as Record<string, unknown>).filter(
      ([key, val]) => typeof key === "string" && typeof val === "string",
    ) as [string, string][];
    if (entries.length === 0) {
      return baseline;
    }
    return Object.fromEntries(entries);
  } catch {
    return baseline;
  }
}

/**
 * Persist Sandbox files to localStorage.
 */
export function saveSandboxFiles(files: Record<string, string>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(files));
  } catch {
    // Ignore quota errors cleanly in browser preview
  }
}

/**
 * Clear localStorage sandbox edits and restore the pristine baseline fixture.
 */
export function resetSandboxFiles(): Record<string, string> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SANDBOX_STORAGE_KEY);
    } catch {
      // Ignore storage access failures
    }
  }
  return getBaselineFiles();
}

/**
 * Compute sorted added, modified, and deleted paths relative to baseline.
 */
export function computeFileChanges(
  current: Record<string, string>,
  baseline: Record<string, string>,
): FileChange[] {
  const allPaths = new Set([...Object.keys(current), ...Object.keys(baseline)]);
  const changes: FileChange[] = [];

  for (const path of Array.from(allPaths).sort()) {
    const inCurrent = Object.prototype.hasOwnProperty.call(current, path);
    const inBaseline = Object.prototype.hasOwnProperty.call(baseline, path);
    if (inCurrent && !inBaseline) {
      changes.push({ path, kind: "added" });
    } else if (!inCurrent && inBaseline) {
      changes.push({ path, kind: "deleted" });
    } else if (inCurrent && inBaseline && current[path] !== baseline[path]) {
      changes.push({ path, kind: "modified" });
    }
  }

  return changes;
}

/**
 * Build a nested directory tree from flat relative paths.
 * Pins site.yaml first at root, then sorts directories before files alphabetically.
 */
export function buildFileTree(paths: string[]): FileTreeNode[] {
  interface MutableDir {
    name: string;
    path: string;
    dirs: Map<string, MutableDir>;
    files: FileTreeNode[];
  }

  const root: MutableDir = { name: "", path: "", dirs: new Map(), files: [] };

  for (const fullPath of paths) {
    const parts = fullPath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let cursor = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const currentPath = parts.slice(0, i + 1).join("/");
      const isLeaf = i === parts.length - 1;

      if (isLeaf) {
        cursor.files.push({ name: part, path: currentPath, type: "file" });
      } else {
        let nextDir = cursor.dirs.get(part);
        if (!nextDir) {
          nextDir = { name: part, path: currentPath, dirs: new Map(), files: [] };
          cursor.dirs.set(part, nextDir);
        }
        cursor = nextDir;
      }
    }
  }

  function finalize(dir: MutableDir, isRoot: boolean): FileTreeNode[] {
    const dirNodes: FileTreeNode[] = Array.from(dir.dirs.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((d) => ({
        name: d.name,
        path: d.path,
        type: "dir",
        children: finalize(d, false),
      }));

    const fileNodes = [...dir.files].sort((a, b) => a.name.localeCompare(b.name));

    if (isRoot) {
      const siteYamlIdx = fileNodes.findIndex((f) => f.path === "site.yaml");
      if (siteYamlIdx !== -1) {
        const [siteYaml] = fileNodes.splice(siteYamlIdx, 1);
        return [siteYaml, ...dirNodes, ...fileNodes];
      }
    }

    return [...dirNodes, ...fileNodes];
  }

  return finalize(root, true);
}

/**
 * Convert a human title into a clean URL/filename slug.
 */
export function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "untitled";
}

/**
 * Scaffold a new dated blog post following AuthorPress publish_status conventions.
 */
export function scaffoldBlogPost(
  blogSourceDir: string,
  title: string,
): { path: string; content: string } {
  const trimmedTitle = title.trim() || "Untitled Post";
  const today = new Date().toISOString().slice(0, 10);
  const slug = slugifyTitle(trimmedTitle);
  const dir = blogSourceDir.replace(/\/+$/, "");
  const path = `${dir}/${today}-${slug}.md`;

  const content = [
    "---",
    `title: "${trimmedTitle.replace(/"/g, '\\"')}"`,
    `date: ${today}`,
    'type: "Post"',
    "tags: []",
    'summary: ""',
    'publish_status: "draft" # change to "publish" when ready',
    "---",
    "",
    `# ${trimmedTitle}`,
    "",
    "Start writing here...",
    "",
  ].join("\n");

  return { path, content };
}

/**
 * Scaffold the next numbered serial chapter inside a volume folder.
 */
export function scaffoldSerialChapter(
  serialSourceDir: string,
  volumeSlug: string,
  existingPaths: string[],
  title: string,
): { path: string; content: string } {
  const trimmedTitle = title.trim() || "Untitled Chapter";
  const dir = `${serialSourceDir.replace(/\/+$/, "")}/${volumeSlug.replace(/^\/+|\/+$/g, "")}`;
  const escapedDir = dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const chapterPattern = new RegExp(`^${escapedDir}/ch-(\\d+)\\.md$`);

  let maxNum = 0;
  for (const p of existingPaths) {
    const match = chapterPattern.exec(p);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  const nextNum = maxNum + 1;
  const padded = String(nextNum).padStart(3, "0");
  const today = new Date().toISOString().slice(0, 10);
  const path = `${dir}/ch-${padded}.md`;

  const content = [
    "---",
    `number: ${nextNum}`,
    `title: "${trimmedTitle.replace(/"/g, '\\"')}"`,
    `publish_date: ${today}`,
    'summary: ""',
    'publish_status: "draft" # change to "publish" when ready',
    "---",
    "",
    `Chapter ${nextNum} opens here...`,
    "",
  ].join("\n");

  return { path, content };
}

/**
 * Return true when file contents represent an embedded image data URI.
 */
export function isImageDataUri(content: string): boolean {
  return content.startsWith("data:image/");
}
