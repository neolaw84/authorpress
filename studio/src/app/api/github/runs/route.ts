import { NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

interface GitHubWorkflowRun {
  id: number;
  name?: string;
  status?: string;
  conclusion?: string | null;
  html_url?: string;
  created_at?: string;
  head_commit?: { message?: string };
}

export async function GET() {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { binding, ghHeaders } = resolved.ctx;
  const runsRes = await fetch(
    `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}/actions/runs?per_page=6`,
    { headers: ghHeaders, cache: "no-store" },
  );

  if (!runsRes.ok) {
    const errText = await runsRes.text();
    return NextResponse.json(
      { error: `Failed to fetch Actions runs (${runsRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  const data = (await runsRes.json()) as { workflow_runs?: GitHubWorkflowRun[] };
  const runs = (data.workflow_runs ?? []).map((r) => ({
    id: r.id,
    name: r.name ?? "Workflow",
    status: r.status ?? "unknown",
    conclusion: r.conclusion ?? null,
    html_url: r.html_url ?? "",
    created_at: r.created_at ?? "",
    head_commit_message: r.head_commit?.message ?? "",
  }));

  return NextResponse.json({ runs }, { status: 200 });
}
