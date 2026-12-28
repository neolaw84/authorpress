"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FileCode2,
  GitBranch,
  KeyRound,
  Palette,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { getAmplifyClient } from "@/lib/amplify-client";

const FEATURES = [
  {
    icon: FileCode2,
    title: "Schema-Driven YAML & Frontmatter GUI",
    body: "Forms generated straight from AuthorPress Pydantic v2 schemas for site.yaml, serial.yaml, volume.yaml, and post/chapter metadata.",
  },
  {
    icon: Palette,
    title: "Theme & BYO-CSS Studio",
    body: "Inspect the live Dark/Light Component Gallery, customize tokens with WCAG AA contrast checks, or switch to Replace mode with your own CSS.",
  },
  {
    icon: ShieldCheck,
    title: "Browser-Side Pre-Commit OPSEC Guard",
    body: "Scrub EXIF/IPTC/XMP metadata from images on your device and scan for denylist terms, inline CSS, or WIP markers before committing.",
  },
  {
    icon: KeyRound,
    title: "Zero-Storage Pass-Through Secrets",
    body: "Encrypt CDN credentials with libsodium directly against your repository's GitHub Actions public key—never persisted on our servers.",
  },
];

export default function HomePage() {
  const [authReady, setAuthReady] = useState(false);
  const [signedInUser, setSignedInUser] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const client = getAmplifyClient();
    if (!client) {
      setAuthReady(true);
      return;
    }
    client.auth
      .getSession()
      .then(({ data }) => {
        setSignedInUser(data.session?.user?.name || data.session?.user?.email || null);
      })
      .catch(() => {
        setSignedInUser(null);
      })
      .finally(() => setAuthReady(true));
  }, []);

  async function handleGitHubSignIn() {
    const client = getAmplifyClient();
    if (!client) {
      setAuthError(
        "Backend auth is not running in this local preview yet. Launch Interactive Sandbox Mode to explore immediately.",
      );
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    const { data, error } = await client.auth.signIn.social({
      provider: "github",
      callbackURL: "/studio?mode=github",
    });
    if (error) {
      setAuthError(error.message || "Could not start GitHub sign-in.");
      setSigningIn(false);
      return;
    }
    if (data?.url) {
      window.location.assign(data.url);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-10">
      <header className="flex items-center justify-between border-b border-slate-800/80 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-semibold tracking-tight text-slate-100">
              AuthorPress Studio
            </span>
            <p className="text-xs text-slate-400">
              Zero-lock-in browser control plane for indie &amp; pseudonymous authors
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Link
            href="/guides/cdn"
            className="hidden rounded-lg border border-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:border-amber-500/50 hover:text-amber-300 sm:inline-flex"
          >
            CDN Guides
          </Link>
          {authReady && signedInUser ? (
            <Link
              href="/studio?mode=github"
              className="rounded-lg bg-slate-800 px-3.5 py-2 font-medium text-slate-100 ring-1 ring-slate-700 hover:bg-slate-700"
            >
              Open Studio ({signedInUser})
            </Link>
          ) : (
            <Link
              href="/studio?mode=sandbox"
              className="rounded-lg border border-slate-700 px-3.5 py-2 font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-300"
            >
              Sandbox Demo
            </Link>
          )}
        </div>
      </header>

      <section className="my-14 grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
            <GitBranch className="h-3.5 w-3.5" />
            Scoped to 1 GitHub Repo &bull; Zero Credential Storage
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-50 sm:text-5xl">
            Own your words, your look, and your CDN.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
            AuthorPress Studio pairs with a single private AuthorPress repository on your GitHub
            account. Write Markdown with live{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
              :::accordion
            </code>{" "}
            and serial 3-anchor previews, edit YAML configs with schema-driven forms, customize or
            replace CSS, scrub image EXIF locally, and publish straight to your CDN.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              href="/studio?mode=sandbox"
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
            >
              <Play className="h-4 w-4" />
              Try Interactive Sandbox
            </Link>

            <button
              type="button"
              onClick={handleGitHubSignIn}
              disabled={signingIn}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-800 disabled:opacity-60"
            >
              <GitBranch className="h-4 w-4 text-sky-400" />
              {signingIn ? "Connecting to GitHub..." : "Continue with GitHub"}
            </button>
          </div>

          {authError && (
            <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">
              {authError}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-amber-400">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-semibold text-slate-100">{item.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-6 text-xs text-slate-500">
        <span>Powered by AuthorPress + AWS Amplify Gen 3</span>
        <div className="flex items-center gap-4">
          <Link href="/guides/cdn" className="text-slate-400 hover:text-amber-300">
            CDN Setup Guides
          </Link>
          <span>Zero passwords &bull; Zero broad PATs &bull; Client-side EXIF scrubbing</span>
        </div>
      </footer>
    </main>
  );
}
