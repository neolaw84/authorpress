import { NextRequest, NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

interface IncomingChange {
  path: string;
  kind: "added" | "modified" | "deleted";
  content?: string;
}

function encodeContentForGitHub(raw: string): { content: string; encoding: "base64" | "utf-8" } {
  const dataUriMatch = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(raw);
  if (dataUriMatch) {
    return { content: dataUriMatch[1], encoding: "base64" };
  }
  return { content: raw, encoding: "utf-8" };
}

export async function POST(request: NextRequest) {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  let body: { message?: string; changes?: IncomingChange[] };
  try {
    body = (await request.json()) as { message?: string; changes?: IncomingChange[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length === 0) {
    return NextResponse.json({ error: "No changes provided to commit." }, { status: 400 });
  }

  const message = (body.message ?? "").trim() || "Update via AuthorPress Studio";
  const { binding, ghHeaders } = resolved.ctx;
  const baseUrl = `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}`;
  const branch = binding.default_branch || "main";

  // 1. Check current branch HEAD ref
  const refRes = await fetch(`${baseUrl}/git/ref/heads/${encodeURIComponent(branch)}`, {
    headers: ghHeaders,
    cache: "no-store",
  });

  // Empty repo bootstrap path (no commits yet -> use sequential Contents API)
  if (refRes.status === 404 || refRes.status === 409) {
    let lastCommitSha = "";
    let lastHtmlUrl = `https://github.com/${binding.repo_owner}/${binding.repo_name}`;

    for (const ch of changes) {
      if (ch.kind === "deleted") continue;
      const encoded = encodeContentForGitHub(ch.content ?? "");
      const base64Content =
        encoded.encoding === "base64"
          ? encoded.content
          : Buffer.from(encoded.content, "utf-8").toString("base64");

      const putRes = await fetch(
        `${baseUrl}/contents/${ch.path.split("/").map(encodeURIComponent).join("/")}`,
        {
          method: "PUT",
          headers: ghHeaders,
          body: JSON.stringify({
            message,
            content: base64Content,
            branch,
          }),
        },
      );

      if (!putRes.ok) {
        const errText = await putRes.text();
        return NextResponse.json(
          { error: `Failed to initialize ${ch.path} (${putRes.status}): ${errText}` },
          { status: 502 },
        );
      }
      const putData = (await putRes.json()) as {
        commit?: { sha?: string; html_url?: string };
      };
      if (putData.commit?.sha) lastCommitSha = putData.commit.sha;
      if (putData.commit?.html_url) lastHtmlUrl = putData.commit.html_url;
    }

    return NextResponse.json(
      { ok: true, commitSha: lastCommitSha, commitUrl: lastHtmlUrl },
      { status: 200 },
    );
  }

  if (!refRes.ok) {
    const errText = await refRes.text();
    return NextResponse.json(
      { error: `Failed to read branch ref (${refRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  const refData = (await refRes.json()) as { object: { sha: string } };
  const headCommitSha = refData.object.sha;

  // 2. Read base commit tree SHA
  const commitRes = await fetch(`${baseUrl}/git/commits/${headCommitSha}`, {
    headers: ghHeaders,
    cache: "no-store",
  });
  if (!commitRes.ok) {
    return NextResponse.json({ error: "Failed to read HEAD commit." }, { status: 502 });
  }
  const commitData = (await commitRes.json()) as { tree: { sha: string } };
  const baseTreeSha = commitData.tree.sha;

  // 3. Create blobs and build tree entries
  const treeEntries: Array<{
    path: string;
    mode: string;
    type: string;
    sha: string | null;
  }> = [];

  for (const ch of changes) {
    const cleanPath = ch.path.replace(/^\/+/, "");
    if (!cleanPath || cleanPath.includes("..")) continue;

    if (ch.kind === "deleted") {
      treeEntries.push({
        path: cleanPath,
        mode: "100644",
        type: "blob",
        sha: null,
      });
      continue;
    }

    const encoded = encodeContentForGitHub(ch.content ?? "");
    const blobRes = await fetch(`${baseUrl}/git/blobs`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        content: encoded.content,
        encoding: encoded.encoding,
      }),
    });

    if (!blobRes.ok) {
      const errText = await blobRes.text();
      return NextResponse.json(
        { error: `Failed creating blob for ${cleanPath}: ${errText}` },
        { status: 502 },
      );
    }

    const blobData = (await blobRes.json()) as { sha: string };
    treeEntries.push({
      path: cleanPath,
      mode: "100644",
      type: "blob",
      sha: blobData.sha,
    });
  }

  // 4. Create new tree
  const newTreeRes = await fetch(`${baseUrl}/git/trees`, {
    method: "POST",
    headers: ghHeaders,
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (!newTreeRes.ok) {
    const errText = await newTreeRes.text();
    return NextResponse.json({ error: `Failed creating Git tree: ${errText}` }, { status: 502 });
  }
  const newTreeData = (await newTreeRes.json()) as { sha: string };

  // 5. Create commit
  const newCommitRes = await fetch(`${baseUrl}/git/commits`, {
    method: "POST",
    headers: ghHeaders,
    body: JSON.stringify({
      message,
      tree: newTreeData.sha,
      parents: [headCommitSha],
    }),
  });
  if (!newCommitRes.ok) {
    const errText = await newCommitRes.text();
    return NextResponse.json({ error: `Failed creating commit: ${errText}` }, { status: 502 });
  }
  const newCommitData = (await newCommitRes.json()) as { sha: string; html_url: string };

  // 6. Advance branch reference
  const patchRefRes = await fetch(`${baseUrl}/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: "PATCH",
    headers: ghHeaders,
    body: JSON.stringify({ sha: newCommitData.sha }),
  });
  if (!patchRefRes.ok) {
    const errText = await patchRefRes.text();
    return NextResponse.json({ error: `Failed updating branch ref: ${errText}` }, { status: 502 });
  }

  return NextResponse.json(
    {
      ok: true,
      commitSha: newCommitData.sha,
      commitUrl: newCommitData.html_url,
    },
    { status: 200 },
  );
}
