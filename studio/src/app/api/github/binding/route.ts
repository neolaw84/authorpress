import { NextResponse } from "next/server";
import { getServerSessionContext } from "@/lib/amplify-server";

export async function GET() {
  const session = await getServerSessionContext();
  if (!session) {
    return NextResponse.json({ binding: null, authenticated: false }, { status: 200 });
  }

  const { data, error } = await session.client
    .from("repo_bindings")
    .select("id, installation_id, repo_owner, repo_name, default_branch, cdn_provider, updated_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { binding: null, authenticated: true, error: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ binding: data ?? null, authenticated: true }, { status: 200 });
}
