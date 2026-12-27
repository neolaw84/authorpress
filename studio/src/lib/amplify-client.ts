import { createClient, type BackendClient } from "@aws-amplifygen3/backend-client-js";

let browserClient: BackendClient | null = null;

/**
 * Return a singleton Amplify Gen 3 browser client, or null when backend env vars
 * are not yet configured (e.g. standalone Sandbox Mode before first local run / deploy).
 */
export function getAmplifyClient(): BackendClient | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (browserClient) {
    return browserClient;
  }
  const url = process.env.AMPLIFY_BACKEND_URL ?? "";
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";
  if (!url || !key) {
    return null;
  }
  browserClient = createClient(url, key, {
    auth: {
      sessionStore: "cookie",
    },
  });
  return browserClient;
}
