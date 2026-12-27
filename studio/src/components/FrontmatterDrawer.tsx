"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, SlidersHorizontal } from "lucide-react";
import type { DocKind } from "@/lib/frontmatter";

interface FrontmatterDrawerProps {
  docKind: DocKind;
  frontmatter: Record<string, unknown>;
  error?: string;
  isLight: boolean;
  onUpdate: (next: Record<string, unknown>) => void;
}

function formatDateValue(val: unknown): string {
  if (!val) return "";
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? "" : val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function formatTagsValue(val: unknown): string {
  if (Array.isArray(val)) {
    return val.map((v) => String(v)).join(", ");
  }
  return typeof val === "string" ? val : "";
}

export function FrontmatterDrawer({
  docKind,
  frontmatter,
  error,
  isLight,
  onUpdate,
}: FrontmatterDrawerProps) {
  const [open, setOpen] = useState(false);

  const publishStatus = frontmatter.publish_status === "draft" ? "draft" : "publish";
  const title = String(frontmatter.title ?? "");
  const dateKey = docKind === "chapter" ? "publish_date" : "date";
  const dateValue = formatDateValue(frontmatter[dateKey]);
  const chapterNum =
    typeof frontmatter.number === "number"
      ? String(frontmatter.number)
      : String(frontmatter.number ?? "");
  const summaryKey = docKind === "minisite" ? "synopsis" : "summary";
  const summaryValue = String(frontmatter[summaryKey] ?? "");
  const tagsValue = formatTagsValue(frontmatter.tags);

  function patchField(key: string, value: unknown) {
    const next = { ...frontmatter };
    if (value === undefined || value === "") {
      delete next[key];
    } else {
      next[key] = value;
    }
    onUpdate(next);
  }

  return (
    <div
      className={`shrink-0 border-b ${
        isLight ? "border-slate-200 bg-slate-50/90" : "border-slate-800 bg-slate-900/60"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1.5 font-medium hover:text-amber-400"
        >
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
          <span>Frontmatter</span>
          <span className="rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300 uppercase">
            {docKind}
          </span>
        </button>

        <div className="flex items-center gap-2">
          {error && <span className="text-[11px] text-rose-400">{error}</span>}
          <button
            type="button"
            onClick={() =>
              patchField("publish_status", publishStatus === "draft" ? "publish" : "draft")
            }
            className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
              publishStatus === "draft"
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-400"
                : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
            }`}
          >
            publish_status: {publishStatus}
          </button>
        </div>
      </div>

      {open && (
        <div
          className={`grid gap-3 border-t px-4 py-3 text-xs sm:grid-cols-2 lg:grid-cols-4 ${
            isLight ? "border-slate-200 bg-white" : "border-slate-800 bg-slate-950/60"
          }`}
        >
          <label className="block sm:col-span-2">
            <span className="text-[11px] font-medium text-slate-400">Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => patchField("title", e.target.value)}
              className={`mt-1 w-full rounded border px-2.5 py-1.5 text-xs ${
                isLight
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-700 bg-slate-900 text-slate-100"
              }`}
            />
          </label>

          {docKind !== "minisite" && docKind !== "page" && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-400">
                {docKind === "chapter" ? "Publish Date" : "Date"}
              </span>
              <input
                type="date"
                value={dateValue}
                onChange={(e) => patchField(dateKey, e.target.value)}
                className={`mt-1 w-full rounded border px-2.5 py-1.5 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              />
            </label>
          )}

          {docKind === "chapter" && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-400">Chapter #</span>
              <input
                type="number"
                min={1}
                value={chapterNum}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10);
                  patchField("number", Number.isFinite(n) ? n : undefined);
                }}
                className={`mt-1 w-full rounded border px-2.5 py-1.5 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              />
            </label>
          )}

          {docKind !== "chapter" && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-400">Tags (comma-separated)</span>
              <input
                type="text"
                value={tagsValue}
                onChange={(e) => {
                  const parsed = e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  patchField("tags", parsed.length > 0 ? parsed : []);
                }}
                placeholder="Systems, Fiction"
                className={`mt-1 w-full rounded border px-2.5 py-1.5 text-xs ${
                  isLight
                    ? "border-slate-300 bg-white text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              />
            </label>
          )}

          <label className="block sm:col-span-2 lg:col-span-4">
            <span className="text-[11px] font-medium text-slate-400">
              {docKind === "minisite" ? "Synopsis" : "Summary"}
            </span>
            <input
              type="text"
              value={summaryValue}
              onChange={(e) => patchField(summaryKey, e.target.value)}
              placeholder="Brief reader-facing summary..."
              className={`mt-1 w-full rounded border px-2.5 py-1.5 text-xs ${
                isLight
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-700 bg-slate-900 text-slate-100"
              }`}
            />
          </label>
        </div>
      )}
    </div>
  );
}
