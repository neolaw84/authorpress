import { NextRequest, NextResponse } from "next/server";
import { getServerSessionContext } from "@/lib/amplify-server";
import { listInstallationRepos } from "@/lib/github-app";

export async function GET(request: NextRequest) {
  const session = await getServerSessionContext();
  if (!session) {
    return NextResponse.redirect(new URL("/?auth=required", request.url));
  }

  const rawId = request.nextUrl.searchParams.get("installation_id");
  const installationId = rawId ? Number(rawId) : NaN;
  if (!Number.isInteger(installationId) || installationId <= 0) {
    return NextResponse.redirect(new URL("/studio?mode=github&error=missing_installation", request.url));
  }

  try {
    const repos = await listInstallationRepos(installationId);
    if (repos.length === 0) {
      return NextResponse.redirect(new URL("/studio?mode=github&error=no_repo_selected", request.url));
    }

    // Bind the first selected repository (single-repo OPSEC model)
    const targetRepo = repos[0];
    const { error } = await session.client
      .from("repo_bindings")
      .upsert(
        {
          user_id: session.userId,
          installation_id: installationId,
          repo_owner: targetRepo.owner.login,
          repo_name: targetRepo.name,
          default_branch: targetRepo.default_branch || "main",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

    if (error) {
      return NextResponse.redirect(
        new URL(
          `/studio?mode=github&error=${encodeURIComponent(error.code || "db_error")}`,
          request.url,
        ),
      );
    }

    return NextResponse.redirect(new URL("/studio?mode=github&connected=1", request.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "installation_failed";
    return NextResponse.redirect(
      new URL(
        `/studio?mode=github&error=${encodeURIComponent(msg.slice(0, 120))}`,
        request.url,
      ),
    );
  }
}
