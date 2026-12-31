import { NextRequest, NextResponse } from "next/server";
import { getServerSessionContext } from "@/lib/amplify-server";
import { createInstallState, getPublicOrigin } from "@/lib/install-state";

export async function GET(request: NextRequest) {
  const origin = getPublicOrigin(request);
  const session = await getServerSessionContext();
  if (!session) {
    return NextResponse.redirect(new URL("/?auth=required", origin));
  }

  const rawId = request.nextUrl.searchParams.get("installation_id");
  const installationId = rawId ? Number(rawId) : NaN;
  if (!Number.isInteger(installationId) || installationId <= 0) {
    return NextResponse.redirect(new URL("/studio?mode=github&error=missing_installation", origin));
  }

  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return NextResponse.redirect(
      new URL("/studio?mode=github&error=missing_github_client_id", origin),
    );
  }

  const { state, nonce } = createInstallState({
    userId: session.userId,
    installationId,
  });

  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", `${origin}/api/github/verify-install`);
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set("ap_install_nonce", nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/api/github/verify-install",
    maxAge: 300,
  });

  return response;
}
