// src/utils/retry.ts
import { logger } from "../observability/logger.js";

export async function retry<T>(
  fn: () => Promise<T>,
  opts: { tries?: number; baseMs?: number; label?: string; requestId?: string } = {}
): Promise<T> {
  const tries = opts.tries ?? 5;
  const baseMs = opts.baseMs ?? 250;
  const label = opts.label ?? "retry";

  let lastErr: unknown;

  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const wait = baseMs * Math.pow(2, attempt - 1);
      const errMessage = err instanceof Error ? err.message : String(err);

      logger.warn(
        { requestId: opts.requestId, label, attempt, tries, wait, err: errMessage },
        "operation failed; retrying"
      );

      await new Promise((r) => setTimeout(r, wait));
    }
  }

  throw lastErr;
}

