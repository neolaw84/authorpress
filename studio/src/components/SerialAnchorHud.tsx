"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Compass,
  Sparkles,
} from "lucide-react";
import { resolveSerialAnchors } from "@/lib/serial-anchors";

interface SerialAnchorHudProps {
  files: Record<string, string>;
  serialRoot: string;
  activePath: string;
  isLight: boolean;
  onSelectFile: (path: string) => void;
}

export function SerialAnchorHud({
  files,
  serialRoot,
  activePath,
  isLight,
  onSelectFile,
}: SerialAnchorHudProps) {
  const [open, setOpen] = useState(false);
  const [includeFuture, setIncludeFuture] = useState(false);

  const resolution = useMemo(
    () => resolveSerialAnchors(files, serialRoot, { includeFuture }),
    [files, serialRoot, includeFuture],
  );

  const anchors = [
    {
      label: "1. Entry (Vol 1 Ch 1)",
      chapter: resolution.entryChapter,
    },
    {
      label: "2. Current Vol Start",
      chapter: resolution.currentVolumeStart,
    },
    {
      label: "3. Latest Published",
      chapter: resolution.latestChapter,
    },
  ];

  return (
    <div
      className={`shrink-0 border-b px-4 py-1.5 text-xs ${
        isLight ? "border-slate-200 bg-amber-50/60" : "border-slate-800 bg-amber-500/5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-amber-400 hover:opacity-85"
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <Compass className="h-3.5 w-3.5" />
            <span>{resolution.title}</span>
          </button>
          <span className="text-[11px] text-slate-400">
            Published: <strong className="text-emerald-400">{resolution.publishedCount}</strong>
            {" · "}Drafts: <strong>{resolution.draftCount}</strong>
            {" · "}Scheduled: <strong className="text-sky-400">{resolution.futureCount}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIncludeFuture((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
            includeFuture
              ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
              : isLight
                ? "border-slate-300 bg-white text-slate-600"
                : "border-slate-700 bg-slate-900 text-slate-300"
          }`}
        >
          <CalendarClock className="h-3 w-3" />
          {includeFuture ? "Including Future (--include-future)" : "Include Future"}
        </button>
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap gap-2 pb-0.5">
          {anchors.map((a) => {
            const ch = a.chapter;
            const isCurrent = ch?.path === activePath;
            return (
              <button
                key={a.label}
                type="button"
                disabled={!ch}
                onClick={() => ch && onSelectFile(ch.path)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] transition disabled:cursor-default disabled:opacity-50 ${
                  isCurrent
                    ? "border-amber-500 bg-amber-500/20 font-semibold text-amber-300"
                    : isLight
                      ? "border-slate-300 bg-white text-slate-700 hover:border-amber-500"
                      : "border-slate-700 bg-slate-900/90 text-slate-200 hover:border-amber-500/60"
                }`}
              >
                {a.label.startsWith("3") ? (
                  <Sparkles className="h-3 w-3 text-amber-400" />
                ) : (
                  <BookOpen className="h-3 w-3 text-amber-400" />
                )}
                <span className="text-slate-400">{a.label}:</span>
                <span>
                  {ch
                    ? `Vol ${ch.volumeNumber} Ch ${ch.number} (${ch.title})`
                    : "None published"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
