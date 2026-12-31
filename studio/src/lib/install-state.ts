import crypto from "node:crypto";
import type { NextRequest } from "next/server";

const KEY_DOMAIN_PREFIX = "authorpress-install-state:";

interface InstallStatePayload {
  uid: string;
  iid: number;
  nonce: string;
  exp: number;
}

function normalizePrivateKey(raw: string): string {
  return raw.replace(/^"(.*)"$/, "$1").replace(/\\n/g, "\n").trim();
}

function getInstallStateHmacKey(): Buffer {
  const rawKey = process.env.GITHUB_PRIVATE_KEY;
  if (!rawKey) {
    throw new Error("Missing GITHUB_PRIVATE_KEY in server environment for install state signing.");
  }
  return crypto
    .createHash("sha256")
    .update(KEY_DOMAIN_PREFIX + normalizePrivateKey(rawKey))
    .digest();
}

/**
 * Determine the public request origin, honoring reverse-proxy headers
 * (e.g. AWS Amplify / CloudFront) when valid, otherwise falling back to nextUrl.origin.
 */
export function getPublicOrigin(request: NextRequest): string {
  const rawProto = request.headers.get("x-forwarded-proto");
  const rawHost = request.headers.get("x-forwarded-host");

  if (rawProto && rawHost) {
    const proto = rawProto.split(",")[0]?.trim().toLowerCase();
    const host = rawHost
      .split(",")[0]
      ?.trim()
      .replace(/^https?:\/\//i, "");

    if ((proto === "http" || proto === "https") && host) {
      return `${proto}://${host}`;
    }
  }

  return request.nextUrl.origin;
}

/**
 * Create an HMAC-SHA256 signed OAuth state token bound to a Studio userId,
 * GitHub App installationId, and one-time nonce.
 */
export function createInstallState({
  userId,
  installationId,
  ttlSeconds = 300,
}: {
  userId: string;
  installationId: number;
  ttlSeconds?: number;
}): { state: string; nonce: string } {
  const key = getInstallStateHmacKey();
  const nonce = crypto.randomBytes(16).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;

  const payload: InstallStatePayload = {
    uid: userId,
    iid: installationId,
    nonce,
    exp,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest()
    .toString("base64url");

  return {
    state: `${payloadB64}.${sigB64}`,
    nonce,
  };
}

/**
 * Verify an HMAC-SHA256 signed OAuth install state token against the current
 * authenticated userId, expected one-time nonce cookie, and expiration time.
 */
export function verifyInstallState(
  state: string,
  expectedUserId: string,
  expectedNonce: string,
): { ok: true; installationId: number } | { ok: false; reason: string } {
  const parts = state.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "malformed_state" };
  }

  const [payloadB64, sigB64] = parts;
  const key = getInstallStateHmacKey();
  const expectedSig = crypto.createHmac("sha256", key).update(payloadB64).digest();
  const actualSig = Buffer.from(sigB64, "base64url");

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return { ok: false, reason: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid_payload_json" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, reason: "invalid_payload" };
  }

  const payload = parsed as Partial<InstallStatePayload>;
  if (
    typeof payload.uid !== "string" ||
    typeof payload.iid !== "number" ||
    !Number.isInteger(payload.iid) ||
    payload.iid <= 0 ||
    typeof payload.nonce !== "string" ||
    typeof payload.exp !== "number"
  ) {
    return { ok: false, reason: "invalid_payload_fields" };
  }

  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    return { ok: false, reason: "expired" };
  }

  if (payload.uid !== expectedUserId) {
    return { ok: false, reason: "user_mismatch" };
  }

  const payloadNonceBuf = Buffer.from(payload.nonce, "utf8");
  const expectedNonceBuf = Buffer.from(expectedNonce, "utf8");
  if (
    payloadNonceBuf.length !== expectedNonceBuf.length ||
    !crypto.timingSafeEqual(payloadNonceBuf, expectedNonceBuf)
  ) {
    return { ok: false, reason: "nonce_mismatch" };
  }

  return { ok: true, installationId: payload.iid };
}
