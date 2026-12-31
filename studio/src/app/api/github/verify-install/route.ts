import { NextRequest, NextResponse } from "next/server";
import { getServerSessionContext } from "@/lib/amplify-server";
import {
  exchangeOAuthCodeForUserToken,
  listInstallationRepos,
  verifyUserOwnsInstallation,
} from "@/lib/github-app";
import { getPublicOrigin, verifyInstallState } from "@/lib/install-state";

export async function GET(request: NextRequest) {
  const origin = getPublicOrigin(request);

  function redirectWithClearedCookie(pathAndQuery: string) {
    const response = NextResponse.redirect(new URL(pathAndQuery, origin));
    response.cookies.set("ap_install_nonce", "", {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/api/github/verify-install",
      maxAge: 0,
    });
    return response;
  }

  const session = await getServerSessionContext();
  if (!session) {
    return redirectWithClearedCookie("/?auth=required");
  }

  const ghError = request.nextUrl.searchParams.get("error");
  if (ghError) {
    return redirectWithClearedCookie(
      `/studio?mode=github&error=${encodeURIComponent(ghError.slice(0, 120))}`,
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const nonceCookie = request.cookies.get("ap_install_nonce")?.value;

  if (!code || !state || !nonceCookie) {
    return redirectWithClearedCookie("/studio?mode=github&error=invalid_install_state");
  }

  const verified = verifyInstallState(state, session.userId, nonceCookie);
  if (!verified.ok) {
    return redirectWithClearedCookie("/studio?mode=github&error=invalid_install_state");
  }

  try {
    const userToken = await exchangeOAuthCodeForUserToken({
      code,
      redirectUri: `${origin}/api/github/verify-install`,
    });
    const owns = await verifyUserOwnsInstallation(userToken, verified.installationId);
    if (!owns) {
      return redirectWithClearedCookie("/studio?mode=github&error=installation_not_owned");
    }

    const repos = await listInstallationRepos(verified.installationId);
    if (repos.length === 0) {
      return redirectWithClearedCookie("/studio?mode=github&error=no_repo_selected");
    }

    // Bind the first selected repository (single-repo OPSEC model)
    const targetRepo = repos[0];
    const { error } = await session.client
      .from("repo_bindings")
      .upsert(
        {
          user_id: session.userId,
          installation_id: verified.installationId,
          repo_owner: targetRepo.owner.login,
          repo_name: targetRepo.name,
          default_branch: targetRepo.default_branch || "main",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

    if (error) {
      return redirectWithClearedCookie(
        `/studio?mode=github&error=${encodeURIComponent(error.code || "db_error")}`,
      );
    }

    return redirectWithClearedCookie("/studio?mode=github&connected=1");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "installation_failed";
    return redirectWithClearedCookie(
      `/studio?mode=github&error=${encodeURIComponent(msg.slice(0, 120))}`,
    );
  }
}
