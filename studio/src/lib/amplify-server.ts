import { cookies } from "next/headers";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { createClient, type BackendClient } from "@aws-amplifygen3/backend-client-js";

export interface ServerSessionContext {
  userId: string;
  accessToken: string;
  client: BackendClient;
}

/**
 * Resolve the current authenticated user's session on the server and return
 * an RLS-scoped Amplify BackendClient using the user's bearer JWT.
 */
export async function getServerSessionContext(): Promise<ServerSessionContext | null> {
  const url = process.env.AMPLIFY_BACKEND_URL ?? "";
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";
  if (!url || !publishableKey) {
    return null;
  }

  const auth = createServerAuth({
    baseUrl: `${url.replace(/\/$/, "")}/auth`,
    publishableKey,
    cookies: await cookies(),
  });

  const { data, error } = await auth.getSession();
  if (error || !data.session?.access_token || !data.session.user?.id) {
    return null;
  }

  const token = data.session.access_token;
  const client = createClient(url, publishableKey, {
    webTokenProvider: () => token,
  });

  return {
    userId: data.session.user.id,
    accessToken: token,
    client,
  };
}
