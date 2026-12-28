import { NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

export async function GET() {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { binding, ghHeaders } = resolved.ctx;
  const keyRes = await fetch(
    `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}/actions/secrets/public-key`,
    { headers: ghHeaders, cache: "no-store" },
  );

  if (!keyRes.ok) {
    const errText = await keyRes.text();
    return NextResponse.json(
      { error: `Failed to fetch repo Actions public key (${keyRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  const data = (await keyRes.json()) as { key_id: string; key: string };
  return NextResponse.json({ key_id: data.key_id, key: data.key }, { status: 200 });
}
