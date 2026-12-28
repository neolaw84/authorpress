import { NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

const TEXT_EXTS = new Set([".md", ".yaml", ".yml", ".css", ".txt", ".json"]);
const IMAGE_MIMES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};
const MAX_IMAGE_BYTES = 250 * 1024;
const MAX_FILES = 120;

interface TreeEntry {
  path: string;
  type: string;
  sha: string;
  size?: number;
}

function getExt(path: string): string {
  const idx = path.lastIndexOf(".");
  return idx >= 0 ? path.slice(idx).toLowerCase() : "";
}

export async function GET() {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { binding, ghHeaders } = resolved.ctx;
  const baseUrl = `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}`;

  const treeRes = await fetch(
    `${baseUrl}/git/trees/${encodeURIComponent(binding.default_branch)}?recursive=1`,
    { headers: ghHeaders, cache: "no-store" },
  );

  // Empty repository (no commits yet) returns 404 or 409
  if (treeRes.status === 404 || treeRes.status === 409) {
    return NextResponse.json({ empty: true, files: {}, binding }, { status: 200 });
  }

  if (!treeRes.ok) {
    const errText = await treeRes.text();
    return NextResponse.json(
      { error: `Failed to read repo tree (${treeRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  const treeData = (await treeRes.json()) as { tree?: TreeEntry[] };
  const candidates = (treeData.tree ?? [])
    .filter((entry) => {
      if (entry.type !== "blob") return false;
      if (
        entry.path.startsWith("dist/") ||
        entry.path.startsWith(".authorpress-cache/") ||
        entry.path.startsWith(".git/")
      ) {
        return false;
      }
      const ext = getExt(entry.path);
      if (TEXT_EXTS.has(ext)) return true;
      if (IMAGE_MIMES[ext] && (entry.size ?? 0) <= MAX_IMAGE_BYTES) return true;
      return false;
    })
    .slice(0, MAX_FILES);

  const files: Record<string, string> = {};
  const batchSize = 10;

  for (let i = 0; i < candidates.length; i += batchSize) {
    const slice = candidates.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (entry) => {
        const blobRes = await fetch(`${baseUrl}/git/blobs/${entry.sha}`, {
          headers: ghHeaders,
          cache: "no-store",
        });
        if (!blobRes.ok) return;
        const blob = (await blobRes.json()) as { content?: string; encoding?: string };
        if (!blob.content) return;

        const cleanB64 = blob.content.replace(/\n/g, "");
        const ext = getExt(entry.path);
        const imageMime = IMAGE_MIMES[ext];
        if (imageMime) {
          files[entry.path] = `data:${imageMime};base64,${cleanB64}`;
        } else {
          files[entry.path] = Buffer.from(cleanB64, "base64").toString("utf-8");
        }
      }),
    );
  }

  return NextResponse.json(
    {
      empty: Object.keys(files).length === 0,
      files,
      binding,
    },
    { status: 200 },
  );
}
