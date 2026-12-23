import { randomBytes } from "node:crypto";
import { z } from "zod";
import { calculateCosts } from "@/lib/cost-engine/calculator";
import {
  CostEngineValidationError,
  createWorkloadSchema,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import {
  buildSanitizedPublicReportSummary,
  type SanitizedPublicReportSummary,
} from "@/lib/dashboard/analytics";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

export const PUBLIC_REPORT_SLUG_PATTERN = /^[A-Za-z0-9_-]{22,128}$/;

export const createReportRequestSchema = z.object({
  workloads: z
    .array(createWorkloadSchema(MODEL_CATALOG))
    .min(1, { message: "Add at least one workload to create a shareable report." })
    .max(50, { message: "Maximum 50 workloads per shareable report." }),
});

export interface PublicReportRecord {
  id: string;
  public_slug: string;
  summary_json: SanitizedPublicReportSummary;
  schema_version: number;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
}

/**
 * Generates a cryptographically secure, unpredictable URL-safe public report slug.
 * 24 random bytes = 192 bits of entropy (32 base64url characters).
 */
export function generatePublicReportSlug(): string {
  return randomBytes(24).toString("base64url");
}

export function isValidPublicReportSlug(slug: string): boolean {
  return PUBLIC_REPORT_SLUG_PATTERN.test(slug);
}

/**
 * Validates raw workload inputs with the existing Zod cost-engine validator,
 * recomputes totals strictly on the server (never trusting client totals),
 * and returns a privacy-safe `SanitizedPublicReportSummary`.
 */
export function computeSanitizedReportFromWorkloads(
  rawWorkloads: unknown,
):
  | { ok: true; summary: SanitizedPublicReportSummary }
  | { ok: false; error: string } {
  const parsed = createReportRequestSchema.safeParse({ workloads: rawWorkloads });
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Invalid workload payload for report generation.",
    };
  }

  try {
    validateWorkloads(parsed.data.workloads, MODEL_CATALOG);
  } catch (error) {
    if (error instanceof CostEngineValidationError) {
      return {
        ok: false,
        error: error.issues[0] ?? "Workloads failed validation.",
      };
    }
    return {
      ok: false,
      error: "Workloads failed server validation.",
    };
  }

  const result = calculateCosts(parsed.data.workloads, { models: MODEL_CATALOG });
  const summary = buildSanitizedPublicReportSummary(result);
  return { ok: true, summary };
}

/**
 * Returns true if a stored report record is revoked or past its expiration timestamp.
 */
export function isReportUnavailable(
  record: Pick<PublicReportRecord, "expires_at" | "revoked_at">,
  nowMs: number = Date.now(),
): boolean {
  if (record.revoked_at !== null) {
    return true;
  }
  if (record.expires_at !== null) {
    const expiresMs = Date.parse(record.expires_at);
    if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
      return true;
    }
  }
  return false;
}
