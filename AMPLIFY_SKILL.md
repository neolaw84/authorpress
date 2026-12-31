# AWS Agent Toolkit — `aws-amplify` Skill Proof & Usage

AuthorPress Studio was built and deployed on AWS Amplify Gen 3 using the official `aws-amplify` skill installed via AWS Agent Toolkit.

## Installed Skill Proof

Installation and verification commands run in the workspace:

```powershell
aws agent-toolkit add-skill --skill-name aws-amplify
aws agent-toolkit list-installed-skills
```

Recorded terminal output:

```json
> aws agent-toolkit list-installed-skills
{                                                                                                                                                                                                                                 
    "skills": [
        {
            "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
            "name": "aws-amplify",
            "path": "C:\\Users\\htooh/.agents\\skills\\aws-amplify\\SKILL.md"
        }
    ]
}
```

## How the `aws-amplify` Skill Guided AuthorPress Studio

- **Declarative Gen 3 Configuration (`studio/amplify.jsonc`)**: Configured Next.js deployment via `npx @aws-amplifygen3/adapter-nextjs` alongside managed `backend.auth.socialProviders.github` without mixing Gen 1/Gen 2 tooling.
- **Additive Postgres 17 Migrations & Strict RLS (`studio/migrations/`)**:
  - `20261227112137_create_repo_bindings.sql` creates `public.repo_bindings`, grants `authenticated` permissions, enables Row-Level Security, and enforces `(select auth.uid()) = user_id` across `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.
  - `20261231002500_unique_installation_id.sql` adds `UNIQUE (installation_id)` defensively without modifying already-applied migration checksums.
- **Scoped Environment Variables & Secrets (`studio/scripts/push-amplify-vars.mjs`)**: Separates managed auth secrets (`aws amplifygen3 var set GITHUB_CLIENT_SECRET --secret --scope BACKEND`) from SSR compute runtime variables and secrets piped via stdin (never committed or echoed).
- **Security Headers & `preview` → `production` Parity**: Configured framework-level security headers (`CSP` allowing `AMPLIFY_BACKEND_URL` in `connect-src`, `X-Frame-Options`, `Referrer-Policy`) in `studio/next.config.ts` and verified both `preview` and `production` environments end-to-end via `aws amplifygen3 deploy -e production`.

## Live Production Deployment

- **Studio Production URL**: <https://authorpress-studio.amplify.app>
- **Zero-Login Sandbox Mode**: <https://authorpress-studio.amplify.app/studio?mode=sandbox>
- **Multi-CDN Setup Guides**: <https://authorpress-studio.amplify.app/guides/cdn>
