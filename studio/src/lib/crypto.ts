"use client";

/**
 * Seal a plaintext secret in the browser using GitHub Actions' Curve25519 public key.
 * Plaintext never leaves the user's browser.
 */
export async function encryptSecretForGitHub(
  plaintext: string,
  base64PublicKey: string,
): Promise<string> {
  const sodium = (await import("libsodium-wrappers")).default;
  await sodium.ready;

  const binKey = sodium.from_base64(base64PublicKey, sodium.base64_variants.ORIGINAL);
  const binSec = sodium.from_string(plaintext);
  const encBytes = sodium.crypto_box_seal(binSec, binKey);
  return sodium.to_base64(encBytes, sodium.base64_variants.ORIGINAL);
}

/**
 * Sandbox-mode demonstration using an ephemeral local Curve25519 keypair
 * so users can verify real libsodium sealed-box encryption with zero login.
 */
export async function encryptSecretSandboxDemo(
  plaintext: string,
): Promise<{ ciphertext: string; keyId: string }> {
  const sodium = (await import("libsodium-wrappers")).default;
  await sodium.ready;

  const kp = sodium.crypto_box_keypair();
  const binSec = sodium.from_string(plaintext);
  const encBytes = sodium.crypto_box_seal(binSec, kp.publicKey);
  const keyId = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL).slice(0, 12);

  return {
    ciphertext: sodium.to_base64(encBytes, sodium.base64_variants.ORIGINAL),
    keyId: `sandbox-${keyId}`,
  };
}
