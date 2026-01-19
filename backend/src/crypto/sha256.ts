// src/crypto/sha256.ts
import { createHash } from "crypto";

/**
 * Generates a SHA-256 hash of the input.
 * A stable fingerprint makes indexing idempotent.
 */
export function sha256(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

