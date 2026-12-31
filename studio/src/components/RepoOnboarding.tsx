"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, GitBranch, Play, Rocket, Sparkles } from "lucide-react";
import { getAmplifyClient } from "@/lib/amplify-client";
import { buildPresetFiles, type PresetId } from "@/lib/repo-presets";

interface RepoOnboardingProps {
  state: "unbound" | "empty";
  repoFullName?: string;
  authError?: string | null;
  isLight: boolean;
  onInitialized: (files: Record<string, string>) => void;
}

export function RepoOnboarding({
  state,
  repoFullName,
  authError,
  isLight,
  onInitialized,
}: RepoOnboardingProps) {
  const appSlug = process.env.NEXT_PUBLIC_GITHUB_APP_SLUG || "authorpress-studio";
  const installUrl = `https://github.com/apps/${appSlug}/installations/new`;

  const [preset, setPreset] = useState<PresetId>("two-blogs-serial");
  const [authorName, setAuthorName] = useState("Pen Name");
  const [siteTitle, setSiteTitle] = useState("Essays & Serialized Fiction");
  const [domain, setDomain] = useState("https://example.org");
  const [awsRegion, setAwsRegion] = useState("us-east-1");
  const [cdnTarget, setCdnTarget] = useState("my-author-site-bucket");
  const [distributionId, setDistributionId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(authError ?? null);

  async function handleGitHubLogin() {
    const client = getAmplifyClient();
    if (!client) {
      setError("Amplify backend auth is not active on this origin. Use Interactive Sandbox Mode to explore locally.");
      return;
    }
    const { data, error: signInErr } = await client.auth.signIn.social({
      provider: "github",
      callbackURL: "/studio?mode=github",
    });
    if (signInErr) {
      setError(signInErr.message);
      return;
    }
    if (data?.url) {
      window.location.assign(data.url);
    }
  }

  async function handleInitializeRepo(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const files = buildPresetFiles({
        preset,
        authorName,
        siteTitle,
        domain,
        cdn: "aws",
        cdnTarget,
        awsRegion,
        cloudfrontDistributionId: distributionId,
      });
      const changes = Object.entries(files).map(([path, content]) => ({
        path,
        kind: "added" as const,
        content,
      }));

      const res = await fetch("/api/github/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `chore: scaffold AuthorPress (${preset}) via Studio`,
          changes,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || "Failed to initialize repository.");
      }

      onInitialized(files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Initialization failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const cardClass = `mx-auto w-full max-w-2xl rounded-xl border p-6 ${
    isLight ? "border-slate-200 bg-white text-slate-900" : "border-slate-800 bg-slate-900/70 text-slate-100"
  }`;

  const inputClass = `mt-1 w-full rounded-md border px-3 py-2 text-xs ${
    isLight
      ? "border-slate-300 bg-white text-slate-900"
      : "border-slate-700 bg-slate-950 text-slate-100"
  }`;

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      {state === "unbound" ? (
        <div className={cardClass}>
          <div className="flex items-center gap-2 text-amber-400">
            <GitBranch className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wider uppercase">
              Single-Repo GitHub App Connection
            </span>
          </div>

          <h2 className="mt-2 text-xl font-bold">Connect One AuthorPress Repository</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Unlike broad GitHub OAuth tokens that expose all your private repositories, AuthorPress
            Studio uses a GitHub App installation scoped strictly to{" "}
            <strong className="text-slate-200">one selected repository</strong> and intentionally
            never asks for account-wide repo-creation permissions (<code>repo</code> scope). New
            users should create an empty repo on GitHub first, then select just that 1 repository
            and let Studio&apos;s 1-Click Scaffolder populate it.
          </p>

          {error && (
            <div className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGitHubLogin}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <GitBranch className="h-4 w-4" />
              1. Sign In with GitHub
            </button>

            <a
              href="https://github.com/new?name=my-authorpress-site&description=My+AuthorPress+publication"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 hover:border-amber-500/60"
            >
              <ExternalLink className="h-4 w-4 text-amber-400" />
              Create a new repo on GitHub
            </a>

            <a
              href={installUrl}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 hover:border-amber-500/60"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
              2. Select 1 Repo via GitHub App
            </a>

            <Link
              href="/studio?mode=sandbox"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline"
            >
              <Play className="h-3.5 w-3.5" />
              Or try Interactive Sandbox
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleInitializeRepo} className={cardClass}>
          <div className="flex items-center gap-2 text-amber-400">
            <Rocket className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wider uppercase">
              1-Click AuthorPress Scaffolder
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold">
            Initialize <code className="text-amber-300">{repoFullName || "Bound Repo"}</code>
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Your bound repository does not have a <code className="text-amber-300">site.yaml</code>{" "}
            yet. Pick a preset to scaffold starter content and your CDN workflow in one commit.
          </p>

          {error && (
            <div className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-slate-400">Site Preset</span>
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as PresetId)}
                className={inputClass}
              >
                <option value="two-blogs-serial">
                  two-blogs-serial (2 Blogs + Serialized Fiction)
                </option>
                <option value="single-blog-minisites">
                  single-blog-minisites (1 Blog + Auto-Discovered Mini-Sites)
                </option>
                <option value="minimal">minimal (Clean Single Blog)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-slate-400">Author / Pen Name</span>
              <input
                type="text"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="text-slate-400">Site Title</span>
              <input
                type="text"
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="text-slate-400">Canonical Domain</span>
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="text-slate-400">AWS Region (S3 Bucket)</span>
              <input
                type="text"
                value={awsRegion}
                onChange={(e) => setAwsRegion(e.target.value)}
                placeholder="us-east-1 or ap-southeast-2"
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="text-slate-400">Private S3 Bucket Name</span>
              <input
                type="text"
                value={cdnTarget}
                onChange={(e) => setCdnTarget(e.target.value)}
                placeholder="my-author-site-bucket"
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className="text-slate-400">CloudFront Distribution ID (Optional)</span>
              <input
                type="text"
                value={distributionId}
                onChange={(e) => setDistributionId(e.target.value)}
                placeholder="E1A2B3C4D5E6F7 (add after CloudFormation)"
                className={inputClass}
              />
            </label>

            <p className="text-[11px] text-slate-400 sm:col-span-2">
              Studio configures <strong className="text-slate-200">AWS S3 + CloudFront (Secretless OIDC)</strong> by default. You can launch the CloudFormation stack from the Publish tab right after scaffolding.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            <Rocket className="h-4 w-4" />
            {submitting ? "Scaffolding Repository..." : "Initialize AuthorPress Repo"}
          </button>
        </form>
      )}
    </div>
  );
}
