"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Workflow,
} from "lucide-react";
import {
  CDN_GUIDES,
  generatePublishWorkflowYaml,
  type CdnProvider,
} from "@/lib/cdn-workflows";
import { encryptSecretForGitHub, encryptSecretSandboxDemo } from "@/lib/crypto";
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
  changes: FileChange[];
  isSandbox: boolean;
  isLight: boolean;
  opsecErrorCount: number;
  opsecWarningCount: number;
  repoLabel?: string;
  onRevertFile: (path: string) => void;
  onResetSandbox: () => void;
  onUpdateFile: (path: string, content: string) => void;
  onCommitSuccess: (committedFiles: Record<string, string>) => void;
}

export function PublishPanel({
  files,
  changes,
  isSandbox,
  isLight,
  opsecErrorCount,
  opsecWarningCount,
  repoLabel,
  onRevertFile,
  onResetSandbox,
  onUpdateFile,
  onCommitSuccess,
}: PublishPanelProps) {
  const [commitMessage, setCommitMessage] = useState("Update site content via AuthorPress Studio");
  const [committing, setCommitting] = useState(false);
  const [commitStatus, setCommitStatus] = useState<string | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);

  // CDN Workflow Wizard state
  const [cdn, setCdn] = useState<CdnProvider>("cloudflare");
  const [targetName, setTargetName] = useState("my-author-site");
  const [extraTarget, setExtraTarget] = useState("");
  const [enableSchedule, setEnableSchedule] = useState(false);
  const [workflowNotice, setWorkflowNotice] = useState<string | null>(null);

  // Pass-Through Secrets state
  const [secretName, setSecretName] = useState("CLOUDFLARE_API_TOKEN");
  const [secretValue, setSecretValue] = useState("");
  const [encrypting, setEncrypting] = useState(false);
  const [secretStatus, setSecretStatus] = useState<string | null>(null);
  const [secretError, setSecretError] = useState<string | null>(null);

  // GitHub Actions Runs state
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
        `Committed ${changes.length} change(s) to ${repoLabel || "repo"} (${(data.commitSha ?? "").slice(0, 7)}).`,
      );
      onCommitSuccess({ ...files });
      fetchRuns();
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : "Commit failed.");
    } finally {
      setCommitting(false);
    }
  }

  function handleWriteWorkflow() {
    const content = generatePublishWorkflowYaml({
      provider: cdn,
      targetName,
      distributionOrUrlMap: extraTarget,
      hostname: extraTarget,
      enableSchedule,
    });
    onUpdateFile(".github/workflows/publish.yml", content);
    setWorkflowNotice(`Staged .github/workflows/publish.yml for ${CDN_GUIDES[cdn].name}.`);
  }

  async function handlePushPassThroughSecret(e: React.FormEvent) {
    e.preventDefault();
    setSecretError(null);
    setSecretStatus(null);
    const trimmedName = secretName.trim().toUpperCase();
    if (!trimmedName || !secretValue) {
      setSecretError("Enter both a secret name and value.");
      return;
    }

    setEncrypting(true);
    const plaintextToSeal = secretValue;
    // Immediately clear plaintext from React input state
    setSecretValue("");

    try {
      if (isSandbox) {
        const demo = await encryptSecretSandboxDemo(plaintextToSeal);
        setSecretStatus(
          `[Sandbox libsodium Seal] ${trimmedName} encrypted locally (${demo.keyId}): ${demo.ciphertext.slice(0, 28)}... Plaintext cleared & never sent.`,
        );
        return;
      }

      const pkRes = await fetch("/api/github/secrets/public-key", { cache: "no-store" });
      const pkData = (await pkRes.json()) as { key_id?: string; key?: string; error?: string };
      if (!pkRes.ok || !pkData.key || !pkData.key_id) {
        throw new Error(pkData.error || "Could not fetch repository Actions public key.");
      }

      const encryptedValue = await encryptSecretForGitHub(plaintextToSeal, pkData.key);
      const putRes = await fetch("/api/github/secrets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret_name: trimmedName,
          encrypted_value: encryptedValue,
          key_id: pkData.key_id,
        }),
      });
      const putData = (await putRes.json()) as { error?: string };
      if (!putRes.ok) {
        throw new Error(putData.error || "Failed to push encrypted secret to GitHub.");
      }

      setSecretStatus(
        `Encrypted in-browser & pushed ${trimmedName} to GitHub Actions Secrets (key ${pkData.key_id}).`,
      );
    } catch (err) {
      setSecretError(err instanceof Error ? err.message : "Failed to encrypt secret.");
    } finally {
      setEncrypting(false);
    }
  }

  async function handleDispatchWorkflow() {
    if (isSandbox) {
      setDispatchStatus(
        "[Sandbox Pipeline Preview] 1) authorpress build --emit-changed-urls -> 2) authorpress audit -> 3) CDN checksum delta upload.",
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

  const guide = CDN_GUIDES[cdn];
  const cardClass = `rounded-xl border p-5 ${
    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
  }`;
  const inputClass = `mt-1 w-full rounded-md border px-3 py-2 text-xs ${
    isLight
      ? "border-slate-300 bg-white text-slate-900"
      : "border-slate-700 bg-slate-950 text-slate-100"
  }`;

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {isSandbox ? "Publish Dashboard (Sandbox Simulation)" : `Publish Dashboard (${repoLabel})`}
            </h2>
            <p className="text-xs text-slate-400">
              Commit staged edits, configure your CDN workflow, seal secrets client-side with{" "}
              <code className="text-amber-300">libsodium</code>, and monitor builds.
            </p>
          </div>
          <Link
            href="/guides/cdn"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-sky-400 hover:border-sky-500/50"
          >
            CDN Setup Guides
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* 1. Staged Changes & Commit */}
        <section className={`${cardClass} space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Staged Changes ({changes.length})</h3>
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

          {opsecErrorCount > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                OPSEC Guard detected <strong>{opsecErrorCount}</strong> error(s). Review the OPSEC
                Guard tab before publishing.
              </span>
            </div>
          )}

          {changes.length === 0 ? (
            <p className="text-xs text-slate-400">
              Working tree is clean — edit any file in the sidebar to stage changes.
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
                onChange={(e) => setCommitMessage(e.target.value)}
                className={inputClass}
              />
            </label>
            <button
              type="button"
              disabled={committing}
              onClick={handleCommitAndPublish}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Rocket className="h-3.5 w-3.5" />
              {committing
                ? "Committing..."
                : isSandbox
                  ? "Simulate Commit"
                  : "Commit Changes to Repo"}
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

        <div className="grid gap-6 lg:grid-cols-2">
          {/* 2. CDN Workflow Wizard */}
          <section className={`${cardClass} space-y-3 text-xs`}>
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold">CDN Workflow Wizard</h3>
            </div>
            <p className="text-slate-400">
              Generates <code className="text-amber-300">.github/workflows/publish.yml</code> wired
              to AuthorPress&apos;s reusable multi-CDN delta deploy workflow.
            </p>

            <label className="block">
              <span className="text-slate-400">CDN Target</span>
              <select
                value={cdn}
                onChange={(e) => {
                  const next = e.target.value as CdnProvider;
                  setCdn(next);
                  setSecretName(CDN_GUIDES[next].requiredSecrets[0].name);
                  setTargetName(CDN_GUIDES[next].targetPlaceholder);
                }}
                className={inputClass}
              >
                <option value="cloudflare">Cloudflare Pages / R2</option>
                <option value="aws">AWS S3 + CloudFront (OIDC)</option>
                <option value="gcp">GCP Cloud Storage + Cloud CDN (OIDC)</option>
                <option value="bunny">Bunny.net (Bunny Storage + CDN)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-slate-400">{guide.targetFieldLabel}</span>
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </label>

            {cdn !== "cloudflare" && (
              <label className="block">
                <span className="text-slate-400">
                  {cdn === "aws"
                    ? "CloudFront Distribution ID (Optional)"
                    : cdn === "gcp"
                      ? "Cloud CDN URL Map Name (Optional)"
                      : "BunnyCDN Pull Zone Hostname"}
                </span>
                <input
                  type="text"
                  value={extraTarget}
                  onChange={(e) => setExtraTarget(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </label>
            )}

            <label className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                checked={enableSchedule}
                onChange={(e) => setEnableSchedule(e.target.checked)}
              />
              <span>Enable Tue/Fri 12:00 UTC scheduled serial cron</span>
            </label>

            <button
              type="button"
              onClick={handleWriteWorkflow}
              className="w-full cursor-pointer rounded-md border border-amber-500/40 bg-amber-500/15 py-2 font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              Write .github/workflows/publish.yml
            </button>

            {workflowNotice && (
              <div className="flex items-center gap-1.5 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{workflowNotice}</span>
              </div>
            )}
          </section>

          {/* 3. Pass-Through Secrets (Client-Side libsodium) */}
          <section className={`${cardClass} space-y-3 text-xs`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold">Pass-Through Secrets</h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                <Lock className="h-3 w-3" />
                libsodium Sealed-Box
              </span>
            </div>
            <p className="text-slate-400">
              Secrets are encrypted in your browser against your repo&apos;s Curve25519 key and
              never stored by Studio.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {guide.requiredSecrets.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => setSecretName(s.name)}
                  className={`cursor-pointer rounded border px-2 py-0.5 font-mono text-[10px] ${
                    secretName === s.name
                      ? "border-amber-500 bg-amber-500/20 text-amber-300"
                      : "border-slate-700 text-slate-400 hover:border-slate-500"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>

            <form onSubmit={handlePushPassThroughSecret} className="space-y-2.5">
              <label className="block">
                <span className="text-slate-400">Secret Name</span>
                <input
                  type="text"
                  value={secretName}
                  onChange={(e) => setSecretName(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className="text-slate-400">Secret Value (Cleared Immediately)</span>
                <input
                  type="password"
                  value={secretValue}
                  onChange={(e) => setSecretValue(e.target.value)}
                  placeholder="Paste API token or IAM Role ARN..."
                  className={inputClass}
                />
              </label>

              <button
                type="submit"
                disabled={encrypting}
                className="w-full cursor-pointer rounded-md bg-emerald-500 py-2 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {encrypting ? "Sealing in Browser..." : "Encrypt & Push to GitHub Secrets"}
              </button>
            </form>

            {secretStatus && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2.5 font-mono text-[11px] text-emerald-300">
                {secretStatus}
              </div>
            )}
            {secretError && (
              <div className="flex items-center gap-1.5 text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{secretError}</span>
              </div>
            )}
          </section>
        </div>

        {/* 4. GitHub Actions Build & Deploy Status */}
        <section className={`${cardClass} space-y-3 text-xs`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Build &amp; CDN Deploy Status</h3>
            <div className="flex items-center gap-2">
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
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-amber-500 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                <Rocket className="h-3 w-3" />
                {dispatching ? "Dispatching..." : "Trigger Publish Now"}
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
              In GitHub Mode, this panel triggers{" "}
              <code className="text-amber-300">workflow_dispatch</code> and polls live GitHub
              Actions build/audit/CDN deploy runs.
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
      </div>
    </div>
  );
}
