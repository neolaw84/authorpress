import Link from "next/link";
import { ArrowLeft, Play } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
        404 &mdash; Page Not Found
      </span>
      <h1 className="mt-4 text-3xl font-bold text-slate-100">Page not found</h1>
      <p className="mt-2 text-sm text-slate-400">
        The AuthorPress Studio route you requested does not exist.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back Home
        </Link>
        <Link
          href="/studio?mode=sandbox"
          className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
        >
          <Play className="h-3.5 w-3.5" />
          Try Interactive Sandbox
        </Link>
      </div>
    </main>
  );
}
