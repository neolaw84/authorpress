# AuthorPress Studio — Security Model & Tenant Isolation

> **Scope**: Multi-tenant isolation, GitHub App installation ownership verification, token scoping, and repository creation design for `studio/`.

---

## 1. Multi-Tenant Isolation Model

AuthorPress Studio enforces strict per-user isolation across authentication, database storage, and GitHub API proxying:

1. **Session Layer (Amplify Gen 3 Better Auth)**:
   - Users sign in via GitHub through Amplify Gen 3 managed authentication (`socialProviders.github` in `studio/amplify.jsonc`).
   - Server routes resolve the active session via `getServerSessionContext()` (`studio/src/lib/amplify-server.ts`), creating a bearer-authenticated `BackendClient` bound to the caller's JWT.
2. **Database Layer (Postgres 17 + Row Level Security)**:
   - `public.repo_bindings` stores one record per Studio user (`user_id text not null unique default auth.uid()`).
   - RLS is enabled on `public.repo_bindings` with `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies enforcing `(select auth.uid()) = user_id`.
   - One user cannot query, overwrite, or delete another user's binding row.
3. **Operational Route Isolation (`requireBoundRepoContext()`)**:
   - Operational endpoints (`/api/github/files`, `/api/github/commit`, `/api/github/dispatch`, `/api/github/runs`, `/api/github/secrets`, `/api/github/secrets/public-key`) **never** accept `installation_id`, `repo_owner`, or `repo_name` from client requests.
   - Instead, `requireBoundRepoContext()` (`studio/src/lib/github-repo-server.ts`) resolves the caller's single binding through their RLS-protected Postgres client and mints a short-lived 1-hour installation token server-side.
4. **Zero Persistent Credentials**:
   - Studio never persists GitHub PATs, OAuth user tokens, or plaintext CDN credentials.
   - CDN deployment secrets are encrypted in the browser (`libsodium` `crypto_box_seal` against the repository's GitHub Actions Curve25519 public key) and forwarded directly to GitHub Actions Secrets.

---

## 2. Security Finding & Remediation: Installation IDOR & Token Scope Hardening

### 2.1 Root Cause Identified

During security review of the GitHub App binding flow, two gaps were identified:

1. **Installation IDOR in `/api/github/install-callback` (`studio/src/app/api/github/install-callback/route.ts`)**:
   - Previously, `GET /api/github/install-callback?installation_id=<id>` accepted a query parameter `installation_id` and immediately used the GitHub App's own RS256 JWT (`listInstallationRepos(installationId)`) to resolve repository metadata and upsert `public.repo_bindings` for `session.userId`.
   - Because GitHub `installation_id` values are predictable integers and the App's own JWT has access to every installation of `authorpress-studio`, an attacker (User B) signed into their own Studio account could pass Victim User A's `installation_id` to `/api/github/install-callback?installation_id=<victim_id>` and bind User A's repository to User B's account—allowing reads, commits, workflow dispatches, and Actions secret overwrites against User A's repo.
2. **Unpinned Installation Access Tokens (`studio/src/lib/github-app.ts`)**:
   - `getInstallationAccessToken(installationId)` minted tokens without passing `{ repositories: [binding.repo_name] }` in `POST /app/installations/{id}/access_tokens`. If an author ever granted the GitHub App access to more than one repository on GitHub, the minted token was not cryptographically pinned to the single bound repository.

### 2.2 Remediation Architecture

To eliminate installation spoofing without requiring broad account permissions or storing user OAuth tokens:

```mermaid
sequenceDiagram
    actor User as Authenticated Studio User
    participant GHApp as GitHub App Install UI
    participant CB as /api/github/install-callback
    participant GHOAuth as GitHub OAuth Authorize
    participant Verify as /api/github/verify-install
    participant DB as Postgres (RLS + UNIQUE)

    User->>GHApp: Install App on 1 selected repo
    GHApp-->>CB: Redirect ?installation_id=X
    CB->>CB: Require active Studio session
    CB->>CB: Sign HMAC state (uid, iid=X, nonce, 5m exp) + HttpOnly nonce cookie
    CB-->>GHOAuth: Redirect (client_id, redirect_uri=.../verify-install, state)
    GHOAuth-->>Verify: Redirect ?code=C&state=S
    Verify->>Verify: Check session, HMAC state, exp, uid==session.userId, timingSafeEqual(nonce)
    Verify->>GHOAuth: Exchange code C -> short-lived user token (memory only)
    Verify->>GHOAuth: GET /user/installations -> confirm installation X belongs to user
    Verify->>Verify: Discard user token immediately (never logged or persisted)
    Verify->>DB: Upsert public.repo_bindings (1 user = 1 repo, UNIQUE installation_id)
    Verify-->>User: Redirect /studio?mode=github&connected=1
```

Key controls:
- **Signed Anti-CSRF & Binding State (`studio/src/lib/install-state.ts`)**:
  - Uses a 32-byte HMAC-SHA256 key derived via SHA-256 from `authorpress-install-state:` + normalized `GITHUB_PRIVATE_KEY`.
  - Encodes `{ uid, iid, nonce, exp }` (5-minute TTL) alongside an `HttpOnly; SameSite=Lax` cookie (`ap_install_nonce`, scoped to `/api/github/verify-install`, `Secure` on HTTPS origins).
  - `/api/github/verify-install` verifies the active session matches `uid`, validates the HMAC signature and expiration with `crypto.timingSafeEqual`, checks the cookie nonce, and clears the cookie on every response.
  - Proxy origin resolution (`getPublicOrigin`) honors `x-forwarded-proto` and `x-forwarded-host` so Amplify Gen 3 SSR deployments build accurate public callback URLs.
- **Proof of Installation Ownership (`verifyUserOwnsInstallation`)**:
  - `/api/github/verify-install` exchanges the OAuth `code` (`POST https://github.com/login/oauth/access_token`) and queries `GET https://api.github.com/user/installations` (paginated) to confirm GitHub recognizes the authenticated GitHub user as having access to `installation_id`.
  - The user access token exists strictly in request-scoped memory and is discarded immediately without persistence or logging.
- **Single-Repo Token Pinning**:
  - `requireBoundRepoContext()` passes `[binding.repo_name]` to `getInstallationAccessToken(binding.installation_id, [binding.repo_name])`, pinning every minted 1-hour installation token strictly to the single bound repository.
- **Database Uniqueness Constraint**:
  - An additive Postgres migration adds `UNIQUE (installation_id)` on `public.repo_bindings` as defense-in-depth against two Studio users ever referencing the same installation ID.
- **Amplify Gen 3 Secret Scoping**:
  - `GITHUB_CLIENT_SECRET` in Amplify Gen 3 uses `--scope BACKEND` (available only to managed Better Auth).
  - Because Next.js SSR route handlers (`/api/github/verify-install`) run in the compute runtime rather than the backend auth container, SSR code exchange reads `GITHUB_CLIENT_SECRET_OAUTH` (set in Amplify with default scope `ALL`, falling back locally to `GITHUB_CLIENT_SECRET`).

---

## 3. Why Studio Does Not Create Repositories via API

GitHub Apps **cannot** call `POST /user/repos` for personal GitHub accounts (`403 Resource not accessible by integration`)—there is no GitHub App account permission that creates personal repositories.

Enabling API-driven repository creation would require converting Studio's integration into a classic GitHub OAuth App with the broad `repo` scope, which grants read/write access to **every public and private repository** in the user's account. That violates AuthorPress's core OPSEC and least-privilege guarantee.

Instead, Studio keeps the security boundary intact with a guided two-step onboarding flow in `studio/src/components/RepoOnboarding.tsx`:
1. **Create a new repo on GitHub** via a direct deep link (`https://github.com/new?name=my-authorpress-site&description=My+AuthorPress+publication`).
2. **Select that 1 repository** via the `authorpress-studio` GitHub App installation, after which Studio's **1-Click AuthorPress Scaffolder** populates `site.yaml`, starter content, and the selected CDN workflow in a single commit.

---

## 4. `1 User = 1 Repo` Architectural Decision

AuthorPress Studio enforces a strict **1 user = 1 repository** binding (`user_id unique` and `installation_id unique` on `public.repo_bindings`):

- **OPSEC & Blast-Radius Containment**: A single workspace cannot accidentally cross-pollinate pen names, local denylists, or draft files stored in browser `localStorage` across separate publications.
- **Reduced Attack Surface**: Operational API routes resolve the bound repository exclusively from the authenticated session (`auth.uid()`), eliminating client-supplied `repoId` / `installationId` parameters that commonly introduce IDOR bugs.
- **Clean Upgrade Path**: Re-binding to a different repository remains seamless (`onConflict: "user_id"` updates the single binding). If multi-publication support is ever added post-hackathon, introducing a normalized `user_repositories` table with explicit workspace isolation is an additive change that leaves the core security model intact.
