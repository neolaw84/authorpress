import { getServerSessionContext } from "@/lib/amplify-server";
import { getInstallationAccessToken } from "@/lib/github-app";

export interface RepoBindingRecord {
  id: string;
  installation_id: number;
  repo_owner: string;
  repo_name: string;
  default_branch: string;
  cdn_provider: string;
  updated_at: string;
}

export interface BoundRepoContext {
  userId: string;
  binding: RepoBindingRecord;
  token: string;
  ghHeaders: Record<string, string>;
}

/**
 * Resolve the authenticated user's single bound GitHub App repository via RLS
 * and mint a short-lived 1-hour installation token scoped strictly to that repo.
 */
export async function requireBoundRepoContext(): Promise<
  { ok: true; ctx: BoundRepoContext } | { ok: false; status: number; error: string }
> {
  const session = await getServerSessionContext();
  if (!session) {
    return { ok: false, status: 401, error: "Not signed in with GitHub." };
  }

  const { data, error } = await session.client
    .from("repo_bindings")
    .select("id, installation_id, repo_owner, repo_name, default_branch, cdn_provider, updated_at")
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, error: error.message || "Failed to read repo binding." };
  }
  if (!data) {
    return { ok: false, status: 404, error: "No GitHub repository bound yet." };
  }

  const binding = data as RepoBindingRecord;
  const token = await getInstallationAccessToken(binding.installation_id, [binding.repo_name]);

  return {
    ok: true,
    ctx: {
      userId: session.userId,
      binding,
      token,
      ghHeaders: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
    },
  };
}
