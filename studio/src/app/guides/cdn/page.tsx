import Link from "next/link";
import { ArrowLeft, BookOpen, KeyRound, ShieldCheck } from "lucide-react";
import {
  CDN_GUIDES,
  generatePublishWorkflowYaml,
  type CdnProvider,
} from "@/lib/cdn-workflows";

const PROVIDERS: CdnProvider[] = ["cloudflare", "aws", "gcp", "bunny"];

export default function CdnGuidesPage() {
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <Link
            href="/studio?mode=sandbox"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Studio Workspace
          </Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-50">
            Independent Multi-CDN Setup Guides
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            AuthorPress decouples your private writing repository from your public CDN edge. Pick
            any of the four Day-0 CDN workflows below and push secrets straight to GitHub Actions
            using client-side <code className="text-amber-300">libsodium</code> Pass-Through
            Secrets.
          </p>
        </div>

        <Link
          href="/"
          className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50"
        >
          Studio Home
        </Link>
      </header>

      <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
        <div className="flex items-center gap-2 font-semibold text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          Zero-Credential-Storage Guarantee
        </div>
        <p className="mt-1 leading-relaxed">
          AuthorPress Studio never stores your CDN tokens or IAM role ARNs in its database. When you
          use Pass-Through Secrets inside the Publish tab, your browser encrypts values with your
          repository&apos;s Curve25519 Actions public key before sending ciphertext to GitHub.
        </p>
      </div>

      <div className="mt-8 space-y-8">
        {PROVIDERS.map((id) => {
          const guide = CDN_GUIDES[id];
          const sampleWorkflow = generatePublishWorkflowYaml({
            provider: id,
            targetName: guide.targetPlaceholder,
          });

          return (
            <section
              key={id}
              id={id}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-100">{guide.name}</h2>
                  <p className="mt-1 text-sm text-slate-400">{guide.tagline}</p>
                </div>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                  {guide.authMethod}
                </span>
              </div>

              <p className="mt-3 text-xs text-slate-400">
                <strong className="text-slate-300">Policy / AUP note:</strong> {guide.aupNote}
              </p>

              <div className="mt-5 grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                      Setup Steps
                    </h3>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-300">
                      {guide.setupSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                      GitHub Actions Secrets
                    </h3>
                    <ul className="mt-2 space-y-2 text-xs">
                      {guide.requiredSecrets.map((sec) => (
                        <li
                          key={sec.name}
                          className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <code className="font-mono font-semibold text-amber-300">
                              {sec.name}
                            </code>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                sec.required
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {sec.required ? "Required" : "Optional"}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-400">{sec.description}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">
                      Caller Workflow (<code className="text-amber-300">.github/workflows/publish.yml</code>)
                    </span>
                  </div>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0a0e16] p-4 font-mono text-xs leading-relaxed text-slate-200">
                    <code>{sampleWorkflow}</code>
                  </pre>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
