import { NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

export async function POST() {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { binding, ghHeaders } = resolved.ctx;
  const dispatchRes = await fetch(
    `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}/actions/workflows/publish.yml/dispatches`,
    {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        ref: binding.default_branch || "main",
      }),
    },
  );

  if (dispatchRes.status === 404) {
    return NextResponse.json(
      {
        error:
          "Workflow .github/workflows/publish.yml not found yet. Generate and commit it via the CDN Workflow Wizard first.",
      },
      { status: 404 },
    );
  }

  if (!dispatchRes.ok) {
    const errText = await dispatchRes.text();
    return NextResponse.json(
      { error: `Failed to dispatch workflow (${dispatchRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
