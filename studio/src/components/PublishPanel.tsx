"use client";

import yaml from "js-yaml";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  RefreshCw,
  Rocket,
  Settings2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { PublishWorkflowForm } from "@/components/PublishWorkflowForm";
import {
  CLOUDFORMATION_TEMPLATE_PATH,
  getCloudFormationLaunchUrl,
  hasPublicCloudFormationS3Url,
  parseAwsPublishWorkflowYaml,
} from "@/lib/cdn-workflows";
import type { FileChange } from "@/lib/sandbox-fs";

interface WorkflowRunItem {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  head_commit_message: string;
}

interface PublishPanelProps {
  files: Record<string, string>;
  baselinePublishYaml?: string;
  changes: FileChange[];
  isSandbox: boolean;
  isLight: boolean;
  opsecErrorCount: number;
  opsecWarningCount: number;
  repoLabel?: string;
  onRevertFile: (path: string) => void;
  onResetSandbox: () => void;
  onUpdateFile: (path: string, content: string) => void;
  onOpenYamlFile: (path: string) => void;
  onCommitSuccess: (committedFiles: Record<string, string>) => void;
}

interface CommitChangesCardProps {
  title: string;
  subtitle?: string;
  changes: FileChange[];
  isSandbox: boolean;
  isLight: boolean;
  opsecErrorCount: number;
  opsecWarningCount: number;
  commitMessage: string;
  committing: boolean;
  commitStatus: string | null;
  commitError: string | null;
  cardClass: string;
  inputClass: string;
  onCommitMessageChange: (msg: string) => void;
  onRevertFile: (path: string) => void;
  onResetSandbox: () => void;
  onCommit: () => void;
}

function CommitChangesCard({
  title,
  subtitle,
  changes,
  isSandbox,
  isLight,
  opsecErrorCount,
  opsecWarningCount,
  commitMessage,
  committing,
  commitStatus,
  commitError,
  cardClass,
  inputClass,
  onCommitMessageChange,
  onRevertFile,
  onResetSandbox,
  onCommit,
}: CommitChangesCardProps) {
  return (
    <section className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
              opsecErrorCount > 0
                ? "bg-rose-500/20 text-rose-300"
                : opsecWarningCount > 0
                  ? "bg-amber-500/20 text-amber-300"
                  : "bg-emerald-500/15 text-emerald-400"
            }`}
          >
            {opsecErrorCount > 0 ? (
              <ShieldAlert className="h-3 w-3" />
            ) : (
              <ShieldCheck className="h-3 w-3" />
            )}
            OPSEC: {opsecErrorCount} error(s), {opsecWarningCount} warning(s)
          </span>
          {changes.length > 0 && isSandbox && (
            <button
              type="button"
              onClick={onResetSandbox}
              className="cursor-pointer text-xs text-rose-400 hover:underline"
            >
              Reset All
            </button>
          )}
        </div>
      </div>

      {opsecErrorCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            OPSEC Guard detected <strong>{opsecErrorCount}</strong> error(s). Review the OPSEC Guard
            tab before publishing.
          </span>
        </div>
      )}

      {changes.length === 0 ? (
        <p className="text-xs text-slate-400">
          Working tree is clean — edit any file to stage changes for your next commit.
        </p>
      ) : (
        <ul className="max-h-48 space-y-1.5 overflow-y-auto">
          {changes.map((c) => (
            <li
              key={c.path}
              className={`flex items-center justify-between gap-2 rounded border px-3 py-1.5 text-xs ${
                isLight ? "border-slate-200 bg-white" : "border-slate-800 bg-slate-950/60"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    c.kind === "added"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : c.kind === "deleted"
                        ? "bg-rose-500/20 text-rose-400"
                        : "bg-amber-500/20 text-amber-400"
                  }`}
                >
                  {c.kind}
                </span>
                <span className="truncate font-mono">{c.path}</span>
              </div>
              <button
                type="button"
                onClick={() => onRevertFile(c.path)}
                className="shrink-0 cursor-pointer text-[11px] text-slate-400 hover:text-amber-400"
              >
                Revert
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block flex-1 text-xs text-slate-400">
          Commit Message
          <input
            type="text"
            value={commitMessage}
            onChange={(e) => onCommitMessageChange(e.target.value)}
            className={inputClass}
          />
        </label>
        <button
          type="button"
          disabled={committing || (!isSandbox && changes.length === 0)}
          onClick={onCommit}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
        >
          <Rocket className="h-3.5 w-3.5" />
          {committing
            ? "Committing..."
            : isSandbox
              ? "Simulate Commit & Publish"
              : "Commit & Publish"}
        </button>
      </div>

      {commitStatus && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-xs text-emerald-300">
          {commitStatus}
        </div>
      )}
      {commitError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {commitError}
        </div>
      )}
    </section>
  );
}

function getSiteDomainFallback(siteYamlText: string | undefined): string {
  if (!siteYamlText) return "";
  try {
    const parsed = yaml.load(siteYamlText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
    const doc = parsed as Record<string, unknown>;
    const site =
      doc.site && typeof doc.site === "object" && !Array.isArray(doc.site)
        ? (doc.site as Record<string, unknown>)
        : null;
    const rawDomain = typeof site?.domain === "string" ? site.domain.trim() : "";
    if (!rawDomain.startsWith("http") || rawDomain.includes("example.org")) {
      return "";
    }
    return rawDomain;
  } catch {
    return "";
  }
}

export function PublishPanel({
  files,
  baselinePublishYaml,
  changes,
  isSandbox,
  isLight,
  opsecErrorCount,
  opsecWarningCount,
  repoLabel,
  onRevertFile,
  onResetSandbox,
  onUpdateFile,
  onOpenYamlFile,
  onCommitSuccess,
}: PublishPanelProps) {
  const workflowPath = ".github/workflows/publish.yml";
  const committedConfig = parseAwsPublishWorkflowYaml(baselinePublishYaml);
  const currentConfig = parseAwsPublishWorkflowYaml(files[workflowPath]);
  const isConfigured = committedConfig.isConfigured;

  const [sandboxViewOverride, setSandboxViewOverride] = useState<"setup" | "everyday" | null>(null);
  const showSetupState =
    isSandbox && sandboxViewOverride !== null
      ? sandboxViewOverride === "setup"
      : !isConfigured;

  const [commitMessage, setCommitMessage] = useState(() =>
    showSetupState
      ? "chore: configure AWS S3 + CloudFront OIDC publishing"
      : "Update site content via AuthorPress Studio",
  );
  const [committing, setCommitting] = useState(false);
  const [commitStatus, setCommitStatus] = useState<string | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);

  const [runs, setRuns] = useState<WorkflowRunItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null);

  async function fetchRuns() {
    if (isSandbox) return;
    setLoadingRuns(true);
    try {
      const res = await fetch("/api/github/runs", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { runs?: WorkflowRunItem[] };
        setRuns(data.runs ?? []);
      }
    } finally {
      setLoadingRuns(false);
    }
  }

  useEffect(() => {
    if (!isSandbox) {
      fetchRuns();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSandbox]);

  async function handleCommitAndPublish() {
    setCommitError(null);
    setCommitStatus(null);

    if (isSandbox) {
      setCommitStatus(
        `[Sandbox Dry-Run] Staged ${changes.length} change(s) with message "${commitMessage}". ` +
          `OPSEC: ${opsecErrorCount} error(s), ${opsecWarningCount} warning(s).`,
      );
      return;
    }

    if (changes.length === 0) {
      setCommitError("No staged changes to commit.");
      return;
    }

    setCommitting(true);
    try {
      const payloadChanges = changes.map((c) => ({
        path: c.path,
        kind: c.kind,
        content: c.kind === "deleted" ? undefined : files[c.path],
      }));
      const res = await fetch("/api/github/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: commitMessage, changes: payloadChanges }),
      });
      const data = (await res.json()) as { ok?: boolean; commitSha?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Commit failed.");
      }

      setCommitStatus(
        `Committed ${changes.length} change(s) to ${repoLabel || "repo"} (${(data.commitSha ?? "").slice(0, 7)}) — GitHub Actions deploy started.`,
      );
      onCommitSuccess({ ...files });
      window.setTimeout(fetchRuns, 1800);
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : "Commit failed.");
    } finally {
      setCommitting(false);
    }
  }

  async function handleDispatchWorkflow() {
    if (isSandbox) {
      setDispatchStatus(
        "[Sandbox Pipeline Preview] 1) authorpress build --emit-changed-urls -> 2) authorpress audit -> 3) AWS OIDC delta sync + surgical CloudFront invalidation.",
      );
      return;
    }

    setDispatching(true);
    setDispatchStatus(null);
    try {
      const res = await fetch("/api/github/dispatch", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to trigger publish workflow.");
      }
      setDispatchStatus("Dispatched .github/workflows/publish.yml on GitHub Actions.");
      window.setTimeout(fetchRuns, 1800);
    } catch (err) {
      setDispatchStatus(err instanceof Error ? err.message : "Dispatch failed.");
    } finally {
      setDispatching(false);
    }
  }

  const liveSiteUrl =
    currentConfig.siteUrl ||
    committedConfig.siteUrl ||
    getSiteDomainFallback(files["site.yaml"]);
  const [repoOwner, repoName] = (repoLabel ?? "").split("/");
  const cfnLaunchUrl = getCloudFormationLaunchUrl({
    region: currentConfig.awsRegion || committedConfig.awsRegion,
    bucketName: currentConfig.s3Bucket || committedConfig.s3Bucket,
    githubOwner: repoOwner,
    githubRepo: repoName,
  });
  const isQuickCreate = hasPublicCloudFormationS3Url();

  const cardClass = `rounded-xl border p-5 ${
    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
  }`;
  const inputClass = `mt-1 w-full rounded-md border px-3 py-2 text-xs ${
    isLight
      ? "border-slate-300 bg-white text-slate-900"
      : "border-slate-700 bg-slate-950 text-slate-100"
  }`;

  const deploymentsCard = (
    <section className={`${cardClass} space-y-3 text-xs`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Recent Deployments</h3>
        <div className="flex flex-wrap items-center gap-2">
          {liveSiteUrl && (
            <a
              href={liveSiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-500/25"
            >
              <ExternalLink className="h-3 w-3" />
              Live Site
            </a>
          )}
          {!isSandbox && (
            <button
              type="button"
              onClick={fetchRuns}
              disabled={loadingRuns}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-slate-500"
            >
              <RefreshCw className={`h-3 w-3 ${loadingRuns ? "animate-spin" : ""}`} />
              Refresh
            </button>
          )}
          <button
            type="button"
            disabled={dispatching}
            onClick={handleDispatchWorkflow}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-60"
          >
            <Rocket className="h-3 w-3" />
            {dispatching ? "Dispatching..." : "Re-run Workflow"}
          </button>
        </div>
      </div>

      {dispatchStatus && (
        <div className="rounded-md border border-sky-500/30 bg-sky-500/10 p-2.5 font-mono text-[11px] text-sky-300">
          {dispatchStatus}
        </div>
      )}

      {isSandbox ? (
        <p className="text-slate-400">
          In GitHub Mode, commits to <code className="text-amber-300">main</code> trigger{" "}
          <code className="text-amber-300">.github/workflows/publish.yml</code> automatically via
          secretless AWS OIDC, and live runs appear here.
        </p>
      ) : runs.length === 0 ? (
        <p className="text-slate-400">No GitHub Actions runs recorded yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {runs.map((run) => (
            <li
              key={run.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 ${
                isLight ? "border-slate-200 bg-white" : "border-slate-800 bg-slate-950/60"
              }`}
            >
              <div className="min-w-0">
                <div className="font-medium">{run.name}</div>
                <div className="truncate text-[11px] text-slate-400">
                  {run.head_commit_message || "Manual workflow dispatch"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    run.conclusion === "success"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : run.conclusion === "failure"
                        ? "bg-rose-500/20 text-rose-400"
                        : "bg-amber-500/20 text-amber-400"
                  }`}
                >
                  {run.conclusion || run.status}
                </span>
                {run.html_url && (
                  <a
                    href={run.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-400 hover:underline"
                  >
                    Logs
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {isSandbox
                ? "Publish Dashboard (Sandbox Simulation)"
                : showSetupState
                  ? `Set Up AWS Hosting (${repoLabel})`
                  : `Publish (${repoLabel})`}
            </h2>
            <p className="text-xs text-slate-400">
              {showSetupState
                ? "Follow Steps 1 -> 2 -> 3 once to provision Private S3 + CloudFront and stage your secretless OIDC workflow."
                : "Review staged changes, commit to main to trigger automatic builds, and monitor CloudFront deployments."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSandbox && (
              <button
                type="button"
                onClick={() =>
                  setSandboxViewOverride(showSetupState ? "everyday" : "setup")
                }
                className="cursor-pointer rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-amber-300 hover:border-amber-500/60"
              >
                {showSetupState ? "Preview Everyday View" : "Preview Setup View"}
              </button>
            )}
            <Link
              href="/guides/cdn"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-sky-400 hover:border-sky-500/50"
            >
              AWS Setup Guide
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {showSetupState ? (
          <>
            {/* Step 1: Provision AWS Hosting (One-Time) */}
            <section className={`${cardClass} space-y-3 text-xs`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sky-400">
                  <Cloud className="h-4 w-4" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Step 1: Provision AWS Hosting (One-Time)
                  </h3>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-400">
                  Zero Secrets Stored
                </span>
              </div>
              <p className="text-slate-400">
                {isQuickCreate
                  ? "Launch the AuthorPress CloudFormation Quick-Create stack in AWS. It creates your Private S3 bucket, CloudFront OAC distribution, directory index rewrite function, and single-repo OIDC IAM Role."
                  : "Download the AuthorPress CloudFormation template and upload it in AWS Console. It creates your Private S3 bucket, CloudFront OAC distribution, and single-repo OIDC IAM Role."}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={cfnLaunchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {isQuickCreate ? "Launch CloudFormation Stack" : "Open CloudFormation Console"}
                </a>
                <a
                  href={CLOUDFORMATION_TEMPLATE_PATH}
                  download="aws-s3-cloudfront.yaml"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium ${
                    isLight
                      ? "border-slate-300 bg-white text-slate-800 hover:border-sky-400"
                      : "border-slate-700 bg-slate-950 text-slate-200 hover:border-sky-500/60"
                  }`}
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  Download YAML
                </a>
              </div>
            </section>

            {/* Step 2: Paste CloudFormation Outputs */}
            <section className={`${cardClass} space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  Step 2: Paste CloudFormation Outputs
                </h3>
                {currentConfig.isConfigured && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Staged in {workflowPath}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Copy <code className="text-amber-300">AwsRegion</code>,{" "}
                <code className="text-amber-300">BucketName</code>,{" "}
                <code className="text-amber-300">DistributionId</code>,{" "}
                <code className="text-amber-300">RoleArn</code>, and{" "}
                <code className="text-amber-300">SiteUrl</code> from your CloudFormation Stack
                Outputs tab. Everything stays declarative inside{" "}
                <code className="text-amber-300">{workflowPath}</code>.
              </p>

              <PublishWorkflowForm
                workflowYaml={files[workflowPath]}
                repoLabel={repoLabel}
                isLight={isLight}
                mode="stage"
                showCloudFormationCard={false}
                onChangeYaml={(nextYaml) => onUpdateFile(workflowPath, nextYaml)}
              />
            </section>

            {/* Step 3: Commit & First Deploy */}
            <CommitChangesCard
              title={`Step 3: Commit & First Deploy (${changes.length} staged)`}
              subtitle="Committing to main automatically runs authorpress build, authorpress audit, S3 sync, and CloudFront invalidation."
              changes={changes}
              isSandbox={isSandbox}
              isLight={isLight}
              opsecErrorCount={opsecErrorCount}
              opsecWarningCount={opsecWarningCount}
              commitMessage={commitMessage}
              committing={committing}
              commitStatus={commitStatus}
              commitError={commitError}
              cardClass={cardClass}
              inputClass={inputClass}
              onCommitMessageChange={setCommitMessage}
              onRevertFile={onRevertFile}
              onResetSandbox={onResetSandbox}
              onCommit={handleCommitAndPublish}
            />

            {!isSandbox && runs.length > 0 && deploymentsCard}
          </>
        ) : (
          <>
            {/* State B1: Everyday Review & Publish */}
            <CommitChangesCard
              title={`1. Review & Publish (${changes.length} staged)`}
              subtitle="Commit edits to main to trigger an incremental build, OPSEC audit, and CloudFront deploy."
              changes={changes}
              isSandbox={isSandbox}
              isLight={isLight}
              opsecErrorCount={opsecErrorCount}
              opsecWarningCount={opsecWarningCount}
              commitMessage={commitMessage}
              committing={committing}
              commitStatus={commitStatus}
              commitError={commitError}
              cardClass={cardClass}
              inputClass={inputClass}
              onCommitMessageChange={setCommitMessage}
              onRevertFile={onRevertFile}
              onResetSandbox={onResetSandbox}
              onCommit={handleCommitAndPublish}
            />

            {/* State B2: Recent Deployments */}
            {deploymentsCard}

            {/* State B3: Compact AWS Hosting Bar */}
            <section
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 text-xs ${
                isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/40"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="font-semibold">AWS Hosting:</span>
                <span className="font-mono text-slate-400">
                  {committedConfig.awsRegion || "us-east-1"} &bull;{" "}
                  {committedConfig.s3Bucket || "not set"}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                  Secretless OIDC
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={cfnLaunchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-sky-500/60"
                >
                  <ExternalLink className="h-3 w-3 text-sky-400" />
                  CloudFormation
                </a>
                <button
                  type="button"
                  onClick={() => onOpenYamlFile(workflowPath)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Edit Hosting Config in YAML GUI
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
