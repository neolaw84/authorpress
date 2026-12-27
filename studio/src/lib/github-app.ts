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
 */
export async function getInstallationAccessToken(installationId: number): Promise<string> {
  const jwt = createGitHubAppJwt();
  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${jwt}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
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
