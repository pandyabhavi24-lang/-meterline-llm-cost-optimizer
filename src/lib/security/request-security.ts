import { hashClientIp } from "@/lib/db/supabase-server";

export const DEFAULT_MAX_JSON_BODY_BYTES = 16 * 1024; // 16 KB
export const DEFAULT_REPORT_TTL_DAYS = 30;
export const MIN_IP_HASH_SALT_LENGTH = 16;

export type BoundedJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Reads and parses a JSON request body while strictly enforcing a maximum raw
 * UTF-8 byte size via bounded streaming (`request.body.getReader()`).
 * Cancels the stream immediately when received bytes exceed `maxBytes` so
 * oversized payloads are never fully buffered in memory.
 */
export async function readJsonWithSizeLimit(
  request: Request,
  maxBytes: number = DEFAULT_MAX_JSON_BODY_BYTES,
): Promise<BoundedJsonResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body exceeds the maximum allowed size of ${maxBytes} bytes.`,
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {
          // Ignore cancel errors after size-limit breach.
        });
        return {
          ok: false,
          status: 413,
          error: `Request body exceeds the maximum allowed size of ${maxBytes} bytes.`,
        };
      }

      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {
      // Ignore cancel errors on failed stream reads.
    });
    return {
      ok: false,
      status: 400,
      error: "Unable to read request body.",
    };
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let rawText: string;
  try {
    rawText = new TextDecoder("utf-8", { fatal: true }).decode(combined);
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid UTF-8 encoded JSON.",
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Request body must be valid JSON.",
    };
  }
}

/**
 * Extracts a client IP according to the deployment trust model:
 *
 * - On Vercel / production (`VERCEL === "1"` or `NODE_ENV === "production"`):
 *   trusts ONLY Vercel edge-overwritten headers (`x-vercel-forwarded-for`,
 *   then `x-real-ip`). Arbitrary client-supplied `x-forwarded-for` is ignored.
 * - In local development / unit tests: also falls back to `x-forwarded-for`.
 * - Falls back to `"local"` when no trusted header is present.
 */
export function getTrustedClientIp(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): string {
  const vercelForwarded = headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 128);
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 128);
  }

  const enforceTrustedPlatformOnly =
    env.VERCEL === "1" || env.NODE_ENV === "production";

  if (!enforceTrustedPlatformOnly) {
    const forwarded = headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first.slice(0, 128);
    }
  }

  return "local";
}

/**
 * Resolves the server-only IP hashing salt.
 * Fails closed in production when `IP_HASH_SALT` is missing or too short.
 */
export function resolveIpHashSalt(
  env: Record<string, string | undefined> = process.env,
): { ok: true; salt: string } | { ok: false; error: string } {
  const rawSalt = env.IP_HASH_SALT?.trim();
  if (rawSalt && rawSalt.length >= MIN_IP_HASH_SALT_LENGTH) {
    return { ok: true, salt: rawSalt };
  }

  if (env.NODE_ENV === "production") {
    return {
      ok: false,
      error:
        "Server IP hashing is not configured safely (missing or short IP_HASH_SALT).",
    };
  }

  if (rawSalt && rawSalt.length > 0) {
    return { ok: true, salt: rawSalt };
  }

  return {
    ok: true,
    salt: "meterline-local-dev-only-ip-salt",
  };
}

/**
 * Produces a privacy-preserving rate-limit bucket key containing only a salted
 * SHA-256 hex digest of the client IP (never the raw IP).
 */
export function buildHashedRateLimitBucket(
  prefix: "intake" | "reports" | "leads",
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): { ok: true; bucketKey: string; ipHash: string } | { ok: false; error: string } {
  const saltResult = resolveIpHashSalt(env);
  if (!saltResult.ok) {
    return saltResult;
  }

  const ip = getTrustedClientIp(headers, env);
  const ipHash = hashClientIp(ip, saltResult.salt);
  return {
    ok: true,
    ipHash,
    bucketKey: `${prefix}:${ipHash}`,
  };
}

/**
 * Validates and resolves `REPORT_TTL_DAYS` (default 30, integer range 1..365).
 */
export function resolveReportTtlDays(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = env.REPORT_TTL_DAYS?.trim();
  if (!raw) return DEFAULT_REPORT_TTL_DAYS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
    return DEFAULT_REPORT_TTL_DAYS;
  }
  return parsed;
}

/**
 * Validates and normalizes `APP_URL` without trailing slashes.
 */
export function resolveCanonicalAppUrl(
  env: Record<string, string | undefined> = process.env,
  fallbackOrigin?: string,
): string | null {
  const candidate = env.APP_URL?.trim() || fallbackOrigin?.trim();
  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Returns true when running in production (`NODE_ENV === "production"`).
 */
export function isProductionEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NODE_ENV === "production";
}
