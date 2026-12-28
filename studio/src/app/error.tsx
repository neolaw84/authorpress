"use client";

import Link from "next/link";
import { AlertTriangle, Play, RotateCcw } from "lucide-react";

export default function StudioErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="mt-4 text-2xl font-bold text-slate-100">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-400">
        {error.message || "An unexpected error occurred in AuthorPress Studio."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry
        </button>
        <Link
          href="/studio?mode=sandbox"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50"
        >
          <Play className="h-3.5 w-3.5 text-amber-400" />
          Open Sandbox Demo
        </Link>
      </div>
    </main>
  );
}
