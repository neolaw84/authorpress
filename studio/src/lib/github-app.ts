import crypto from "node:crypto";

export interface GitHubRepoSummary {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  owner: {
    login: string;
  };
  html_url: string;
}

function normalizePrivateKey(raw: string): string {
  return raw.replace(/^"(.*)"$/, "$1").replace(/\\n/g, "\n").trim();
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

/**
 * Create a short-lived RS256 JWT signed with the GitHub App's private key.
 * Valid for 9 minutes (GitHub maximum is 10 minutes).
 */
export function createGitHubAppJwt(): string {
  const appId = process.env.GITHUB_APP_ID;
  const rawKey = process.env.GITHUB_PRIVATE_KEY;
  if (!appId || !rawKey) {
    throw new Error("Missing GITHUB_APP_ID or GITHUB_PRIVATE_KEY in server environment.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: now - 60,
      exp: now + 9 * 60,
      iss: appId,
    }),
  );

  const signingInput = `${header}.${payload}`;
  const privateKey = normalizePrivateKey(rawKey);
  const signature = crypto
    .createSign("RSA-SHA256")
    .update(signingInput)
    .sign(privateKey);

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Exchange a GitHub App installation_id for a short-lived (1 hour) scoped token.
 * Optionally pin the token strictly to the specified repository names.
 */
export async function getInstallationAccessToken(
  installationId: number,
  repositories?: string[],
): Promise<string> {
  const jwt = createGitHubAppJwt();
  const hasRepos = Boolean(repositories && repositories.length > 0);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${jwt}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (hasRepos) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers,
      body: hasRepos ? JSON.stringify({ repositories }) : undefined,
      cache: "no-store",
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to mint installation token (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { token: string };
  return data.token;
}

/**
 * Exchange a GitHub OAuth authorization code for a short-lived user access token
 * used solely to verify installation ownership via GET /user/installations.
 */
export async function exchangeOAuthCodeForUserToken({
  code,
  redirectUri,
}: {
  code: string;
  redirectUri: string;
}): Promise<string> {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret =
    process.env.GITHUB_CLIENT_SECRET_OAUTH || process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET_OAUTH/GITHUB_CLIENT_SECRET in server environment.",
    );
  }

  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
    cache: "no-store",
  });

  const data = (await res.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    const detail = data.error_description || data.error || `HTTP ${res.status}`;
    throw new Error(`Failed to exchange GitHub OAuth code: ${detail}`);
  }

  return data.access_token;
}

/**
 * Verify that the GitHub user represented by userAccessToken owns/can access
 * the specified GitHub App installation_id.
 */
export async function verifyUserOwnsInstallation(
  userAccessToken: string,
  installationId: number,
): Promise<boolean> {
  for (let page = 1; page <= 5; page++) {
    const res = await fetch(
      `https://api.github.com/user/installations?per_page=100&page=${page}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${userAccessToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to verify user installations (${res.status}): ${body}`);
    }

    const data = (await res.json()) as { installations?: Array<{ id: number }> };
    const installations = data.installations ?? [];
    if (installations.some((inst) => inst.id === installationId)) {
      return true;
    }
    if (installations.length < 100) {
      break;
    }
  }

  return false;
}

/**
 * List repositories accessible to a GitHub App installation.
 */
export async function listInstallationRepos(
  installationId: number,
): Promise<GitHubRepoSummary[]> {
  const token = await getInstallationAccessToken(installationId);
  const res = await fetch("https://api.github.com/installation/repositories?per_page=100", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to list installation repositories (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { repositories?: GitHubRepoSummary[] };
  return data.repositories ?? [];
}
