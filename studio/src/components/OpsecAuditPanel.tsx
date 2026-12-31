"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  runOpsecAudit,
  stripImageExifInBrowser,
  type StrippedImageResult,
} from "@/lib/opsec";

interface OpsecAuditPanelProps {
  files: Record<string, string>;
  denylist: string[];
  isLight: boolean;
  onDenylistChange: (next: string[]) => void;
  onAddCleanImage: (path: string, dataUri: string) => void;
  onOpenFile: (path: string) => void;
}

export function OpsecAuditPanel({
  files,
  denylist,
  isLight,
  onDenylistChange,
  onAddCleanImage,
  onOpenFile,
}: OpsecAuditPanelProps) {
  const [newTerm, setNewTerm] = useState("");
  const [stripping, setStripping] = useState(false);
  const [stripError, setStripError] = useState<string | null>(null);
  const [strippedResult, setStrippedResult] = useState<StrippedImageResult | null>(null);

  const report = runOpsecAudit(files, denylist);

  function handleAddTerm(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTerm.trim();
    if (!cleaned) return;
    if (!denylist.includes(cleaned)) {
      onDenylistChange([...denylist, cleaned]);
    }
    setNewTerm("");
  }

  function handleRemoveTerm(term: string) {
    onDenylistChange(denylist.filter((t) => t !== term));
  }

  async function processImageFile(file: File | undefined) {
    if (!file) return;
    setStripping(true);
    setStripError(null);
    try {
      const res = await stripImageExifInBrowser(file);
      setStrippedResult(res);
    } catch (err) {
      setStripError(err instanceof Error ? err.message : "Failed to process image.");
    } finally {
      setStripping(false);
    }
  }

  const cardClass = `rounded-xl border p-5 ${
    isLight ? "border-slate-200 bg-slate-50" : "border-slate-800 bg-slate-900/60"
  }`;

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Summary Metrics */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Browser-Side Pre-Commit OPSEC Guard</h2>
            <p className="text-xs text-slate-400">
              Strips image EXIF/IPTC/XMP metadata locally via Canvas and audits files before
              committing to GitHub.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-md border border-slate-700 px-2.5 py-1 text-slate-300">
              Scanned: <strong>{report.scannedFiles}</strong>
            </span>
            <span
              className={`rounded-md px-2.5 py-1 font-semibold ${
                report.errorCount > 0
                  ? "bg-rose-500/20 text-rose-400"
                  : "bg-emerald-500/20 text-emerald-400"
              }`}
            >
              {report.errorCount} Errors
            </span>
            <span
              className={`rounded-md px-2.5 py-1 font-semibold ${
                report.warningCount > 0
                  ? "bg-amber-500/20 text-amber-400"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {report.warningCount} Warnings
            </span>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Synced Denylist */}
          <div className={cardClass}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Identity Denylist</h3>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                Synced with site.yaml
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Stored in <code className="text-amber-300">site.yaml</code> (
              <code className="text-amber-300">opsec.denylist</code>) in your private repo and
              enforced by both Studio&apos;s pre-commit guard and CI{" "}
              <code className="text-amber-300">authorpress audit</code>.
            </p>

            <form onSubmit={handleAddTerm} className="mt-3 flex gap-2">
              <input
                type="text"
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="Real name, personal email, city..."
                className={`flex-1 rounded-md border px-2.5 py-1.5 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-950 text-slate-100"
                }`}
              />
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {denylist.length === 0 ? (
                <span className="text-xs text-slate-500">
                  No denylist terms configured yet.
                </span>
              ) : (
                denylist.map((term) => (
                  <span
                    key={term}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs text-slate-200"
                  >
                    <span>{term}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTerm(term)}
                      className="cursor-pointer text-slate-400 hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Client-Side EXIF Scrubber */}
          <div className={cardClass}>
            <h3 className="text-sm font-semibold">Client-Side Image EXIF Scrubber</h3>
            <p className="mt-1 text-xs text-slate-400">
              Select or drop a JPEG, PNG, or WebP file to strip EXIF/GPS/XMP tags locally before
              saving to <code className="text-amber-300">assets/images/</code>.
            </p>

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                processImageFile(e.dataTransfer.files?.[0]);
              }}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-5 text-center text-xs transition ${
                isLight
                  ? "border-slate-300 bg-white hover:border-amber-500"
                  : "border-slate-700 bg-slate-950/60 hover:border-amber-500/70"
              }`}
            >
              <ImagePlus className="h-6 w-6 text-amber-400" />
              <span className="mt-2 font-medium">
                {stripping ? "Scrubbing metadata locally..." : "Drop image or click to scrub EXIF"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => processImageFile(e.target.files?.[0])}
                className="hidden"
              />
            </label>

            {stripError && (
              <p className="mt-2 text-xs text-rose-400">{stripError}</p>
            )}

            {strippedResult && (
              <div className="mt-3 space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-emerald-300">
                    {strippedResult.fileName} ({strippedResult.width}&times;{strippedResult.height})
                  </span>
                  <span className="text-[11px] text-slate-300">
                    {(strippedResult.originalBytes / 1024).toFixed(1)} KB &rarr;{" "}
                    {(strippedResult.cleanBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                <p className="text-[11px] text-emerald-200">
                  {strippedResult.hadMetadata
                    ? `Stripped metadata locally: ${strippedResult.tagsFound.join(", ")}`
                    : "Re-encoded locally via Canvas (0 EXIF/IPTC/XMP tags remaining)."}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAddCleanImage(
                      `assets/images/${strippedResult.fileName}`,
                      strippedResult.dataUri,
                    )
                  }
                  className="cursor-pointer rounded bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Save Clean Image to assets/images/{strippedResult.fileName}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Findings List */}
        <div className="space-y-2">
          {report.issues.length === 0 ? (
            <div className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <span>
                All {report.scannedFiles} files passed OPSEC denylist, inline-CSS, frontmatter, and
                link integrity checks.
              </span>
            </div>
          ) : (
            report.issues.map((issue, idx) => (
              <div
                key={`${issue.path}-${issue.rule}-${idx}`}
                className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 text-xs ${
                  issue.severity === "error"
                    ? "border-rose-500/30 bg-rose-500/10"
                    : "border-amber-500/30 bg-amber-500/10"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {issue.severity === "error" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">{issue.path}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          issue.severity === "error"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {issue.rule}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-300">{issue.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenFile(issue.path)}
                  className="shrink-0 cursor-pointer rounded border border-slate-700 px-2.5 py-1 font-medium text-slate-200 hover:border-amber-500"
                >
                  Open File
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
          <span>
            Final server-side audit also runs automatically in GitHub Actions via{" "}
            <code className="text-slate-400">authorpress audit</code>.
          </span>
        </div>
      </div>
    </div>
  );
}
