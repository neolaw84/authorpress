import Link from "next/link";
import siteSchema from "@/schemas/site.schema.json";
import cssContract from "@/schemas/css-contract.json";
import sandboxFixture from "@/schemas/sandbox-fixture.json";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; connected?: string; error?: string }>;
}) {
  const params = await searchParams;
  const isSandbox = params.mode !== "github";
  const filePaths = Object.keys(sandboxFixture);

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <Link href="/" className="text-xs font-medium text-amber-400 hover:underline">
            &larr; Back to AuthorPress Studio
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-100">
            Workspace {isSandbox ? "(Interactive Sandbox)" : "(GitHub Repo)"}
          </h1>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          {isSandbox ? "Zero-Login Sandbox Active" : "GitHub Connected"}
        </span>
      </header>

      {params.error && (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          GitHub connection notice: {params.error}
        </div>
      )}

      <section className="mt-6 grid gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-200">Exported Schemas Loaded</h2>
          <p className="mt-1 text-xs text-slate-400">
            Root schema: <code className="text-amber-300">{siteSchema.title}</code>
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-200">BYO-CSS Component Contract</h2>
          <p className="mt-1 text-xs text-slate-400">
            {cssContract.components.length} semantic component selectors &amp; Dark/Light starters ready.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-200">Sandbox Fixture Files</h2>
          <p className="mt-1 text-xs text-slate-400">
            {filePaths.length} files loaded from <code className="text-amber-300">author-a-dual-blog-serial</code>.
          </p>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-semibold text-slate-200">Preloaded Files</h2>
        <ul className="mt-3 grid gap-1.5 text-xs text-slate-400 sm:grid-cols-2">
          {filePaths.map((fp) => (
            <li key={fp} className="truncate font-mono text-slate-300">
              {fp}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
