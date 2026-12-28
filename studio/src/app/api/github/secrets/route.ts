import { NextRequest, NextResponse } from "next/server";
import { requireBoundRepoContext } from "@/lib/github-repo-server";

const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]*$/;

export async function PUT(request: NextRequest) {
  const resolved = await requireBoundRepoContext();
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  // Zero-credential-storage invariant: reject any accidental plaintext field
  if ("plaintext" in body || "value" in body || "secret" in body) {
    return NextResponse.json(
      { error: "Plaintext secrets are rejected; encrypt client-side with libsodium first." },
      { status: 400 },
    );
  }

  const secretName = String(body.secret_name ?? "").trim();
  const encryptedValue = String(body.encrypted_value ?? "").trim();
  const keyId = String(body.key_id ?? "").trim();

  if (!SECRET_NAME_RE.test(secretName)) {
    return NextResponse.json(
      { error: "Invalid secret_name (must match ^[A-Z][A-Z0-9_]*$)." },
      { status: 400 },
    );
  }
  if (!encryptedValue || !keyId) {
    return NextResponse.json(
      { error: "Both encrypted_value and key_id are required." },
      { status: 400 },
    );
  }

  const { binding, ghHeaders } = resolved.ctx;
  const putRes = await fetch(
    `https://api.github.com/repos/${binding.repo_owner}/${binding.repo_name}/actions/secrets/${encodeURIComponent(secretName)}`,
    {
      method: "PUT",
      headers: ghHeaders,
      body: JSON.stringify({
        encrypted_value: encryptedValue,
        key_id: keyId,
      }),
    },
  );

  if (!putRes.ok) {
    const errText = await putRes.text();
    return NextResponse.json(
      { error: `GitHub Secrets API error (${putRes.status}): ${errText}` },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true, secret_name: secretName }, { status: 200 });
}
