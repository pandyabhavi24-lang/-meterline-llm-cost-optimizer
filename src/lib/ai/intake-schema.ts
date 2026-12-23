import { z } from "zod";
import type {
  ModelPricing,
  QualityRequirement,
  SourceVerificationStatus,
  TaskType,
  Workload,
} from "@/lib/cost-engine/types";
import {
  CostEngineValidationError,
  createWorkloadSchema,
  qualityRequirementSchema,
  taskTypeSchema,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

/** Maximum plain-English description length accepted by the intake endpoint. */
export const MAX_INTAKE_DESCRIPTION_CHARS = 2000;

/** Maximum number of existing workload IDs accepted for uniqueness hints. */
export const MAX_EXISTING_WORKLOAD_IDS = 100;

/** Maximum serialized input token budget (conservative UTF-8 byte upper bound + overhead). */
export const MAX_INTAKE_INPUT_TOKENS_UPPER_BOUND = 8192;

/** Maximum output tokens requested from Gemini (including minimal thinking tokens). */
export const MAX_INTAKE_OUTPUT_TOKENS = 1024;

/** Default server request timeout for Gemini extraction calls. */
export const INTAKE_REQUEST_TIMEOUT_MS = 15_000;

/** Selected official Gemini model for structured JSON workload extraction. */
export const GEMINI_INTAKE_MODEL = "gemini-3.1-flash-lite";

/**
 * Pricing metadata for the intake parser model only (NOT used for user workload cost math).
 * Matches `PRICING_SOURCES.md` (`ai.google.dev/gemini-api/docs/pricing`).
 */
export const GEMINI_INTAKE_PRICING: {
  readonly inputPricePer1M: number;
  readonly outputPricePer1M: number;
  readonly sourceUrl: string;
  readonly verificationStatus: SourceVerificationStatus;
} = {
  inputPricePer1M: 0.25,
  outputPricePer1M: 1.5,
  sourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
  verificationStatus: "search_summary_only",
};

/** How each extracted field value was produced by the intake parser. */
export type FieldProvenance = "explicit" | "inferred" | "defaulted" | "missing";

export const fieldProvenanceSchema = z.enum([
  "explicit",
  "inferred",
  "defaulted",
  "missing",
]);

/** Canonical list of all 9 required `Workload` fields. */
export const WORKLOAD_FIELD_NAMES = [
  "workloadId",
  "currentModelId",
  "monthlyRequests",
  "averageInputTokens",
  "averageOutputTokens",
  "taskType",
  "qualityRequirement",
  "repeatedInputPercent",
  "batchablePercent",
] as const satisfies readonly (keyof Workload)[];

export type WorkloadFieldName = (typeof WORKLOAD_FIELD_NAMES)[number];

/** Request payload validated by `POST /api/workload-intake`. */
export const intakeRequestSchema = z.object({
  description: z
    .string({ message: "Please provide a plain-English workload description." })
    .trim()
    .min(1, {
      message: "Please enter a workload description before analysing.",
    })
    .max(MAX_INTAKE_DESCRIPTION_CHARS, {
      message: `Description must be ${MAX_INTAKE_DESCRIPTION_CHARS} characters or fewer.`,
    }),
  existingWorkloadIds: z
    .array(z.string().trim().min(1).max(120))
    .max(MAX_EXISTING_WORKLOAD_IDS)
    .optional(),
});

export type IntakeRequestPayload = z.infer<typeof intakeRequestSchema>;

/** Nullable extracted representation matching the 9 `Workload` fields. */
export interface ExtractedWorkloadFields {
  workloadId: string | null;
  currentModelId: string | null;
  monthlyRequests: number | null;
  averageInputTokens: number | null;
  averageOutputTokens: number | null;
  taskType: TaskType | null;
  qualityRequirement: QualityRequirement | null;
  repeatedInputPercent: number | null;
  batchablePercent: number | null;
}

export type FieldProvenanceMap = Record<WorkloadFieldName, FieldProvenance>;

/**
 * Zod schema validating the raw structured JSON returned by Gemini.
 * Unknown/ambiguous fields must be `null` rather than invented numbers or models.
 */
export const geminiExtractionSchema = z.object({
  workload: z.object({
    workloadId: z.string().trim().min(1).max(120).nullable(),
    currentModelId: z.string().trim().min(1).nullable(),
    monthlyRequests: z.number().finite().nullable(),
    averageInputTokens: z.number().finite().nullable(),
    averageOutputTokens: z.number().finite().nullable(),
    taskType: taskTypeSchema.nullable(),
    qualityRequirement: qualityRequirementSchema.nullable(),
    repeatedInputPercent: z.number().finite().nullable(),
    batchablePercent: z.number().finite().nullable(),
  }),
  fieldProvenance: z.object({
    workloadId: fieldProvenanceSchema,
    currentModelId: fieldProvenanceSchema,
    monthlyRequests: fieldProvenanceSchema,
    averageInputTokens: fieldProvenanceSchema,
    averageOutputTokens: fieldProvenanceSchema,
    taskType: fieldProvenanceSchema,
    qualityRequirement: fieldProvenanceSchema,
    repeatedInputPercent: fieldProvenanceSchema,
    batchablePercent: fieldProvenanceSchema,
  }),
  missingFields: z.array(z.enum(WORKLOAD_FIELD_NAMES)),
  clarificationNeeded: z.boolean(),
  clarificationMessage: z.string().trim().nullable(),
  assumptions: z.array(z.string().trim().min(1)).max(12),
});

export type RawGeminiExtraction = z.infer<typeof geminiExtractionSchema>;

export interface IntakeBudgetMetadata {
  dailyLimitUsd: number;
  reservedOrSpentUsd: number;
  remainingUsd: number;
  accountingMode: "process_local" | "supabase_atomic";
  isGloballyEnforced: boolean;
}

export interface IntakeMetadata {
  model: string;
  pricingVerificationStatus: SourceVerificationStatus;
  pricingSourceUrl: string;
  estimatedRequestCostUsd: number;
  budget: IntakeBudgetMetadata;
}

export interface IntakeApiSuccessResponse {
  status: "ready" | "needs_clarification";
  workload: ExtractedWorkloadFields;
  fieldProvenance: FieldProvenanceMap;
  missingFields: WorkloadFieldName[];
  clarificationMessage: string | null;
  assumptions: string[];
  metadata: IntakeMetadata;
}

export type IntakeErrorCode =
  | "INVALID_REQUEST"
  | "PAYLOAD_TOO_LARGE"
  | "AI_NOT_CONFIGURED"
  | "INVALID_BUDGET_CONFIG"
  | "BUDGET_BACKEND_UNAVAILABLE"
  | "RATE_LIMITED"
  | "BUDGET_EXCEEDED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_ERROR"
  | "MALFORMED_OUTPUT"
  | "VALIDATION_FAILED";

export interface IntakeApiErrorResponse {
  error: string;
  code: IntakeErrorCode;
  fallbackToManual: true;
  retryAfterSeconds?: number;
}

export type NormalizedExtractionResult =
  | {
      ok: true;
      status: "ready" | "needs_clarification";
      workload: ExtractedWorkloadFields;
      fieldProvenance: FieldProvenanceMap;
      missingFields: WorkloadFieldName[];
      clarificationMessage: string | null;
      assumptions: string[];
    }
  | {
      ok: false;
      error: string;
      issues: string[];
    };

/**
 * Generates a collision-free workload ID given existing IDs.
 */
function ensureUniqueWorkloadId(
  candidateId: string,
  existingIds: readonly string[],
): { id: string; adjusted: boolean } {
  const taken = new Set(existingIds.map((id) => id.trim()));
  if (!taken.has(candidateId)) {
    return { id: candidateId, adjusted: false };
  }
  let suffix = 2;
  while (taken.has(`${candidateId}-${suffix}`)) {
    suffix += 1;
  }
  return { id: `${candidateId}-${suffix}`, adjusted: true };
}

/**
 * Normalizes and validates raw structured Gemini output against Meterline's
 * existing `MODEL_CATALOG` and `createWorkloadSchema` / `validateWorkloads`.
 */
export function normalizeAndValidateExtraction(
  raw: unknown,
  options: {
    catalog?: readonly ModelPricing[];
    existingWorkloadIds?: readonly string[];
  } = {},
): NormalizedExtractionResult {
  const catalog = options.catalog ?? MODEL_CATALOG;
  const existingWorkloadIds = options.existingWorkloadIds ?? [];

  const parsed = geminiExtractionSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "AI response did not match the expected workload structure.",
      issues: parsed.error.issues.map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "response";
        return `${path}: ${issue.message}`;
      }),
    };
  }

  const workload: ExtractedWorkloadFields = { ...parsed.data.workload };
  const fieldProvenance: FieldProvenanceMap = { ...parsed.data.fieldProvenance };
  const assumptions = [...parsed.data.assumptions];
  const invalidIssues: string[] = [];

  // Re-use the existing Zod schema field validators from src/lib/cost-engine/validation.ts.
  const fieldSchema = createWorkloadSchema(catalog);
  const shape = fieldSchema.shape;

  for (const field of WORKLOAD_FIELD_NAMES) {
    const value = workload[field];
    if (value === null) {
      fieldProvenance[field] = "missing";
      continue;
    }

    const fieldCheck = shape[field].safeParse(value);
    if (!fieldCheck.success) {
      for (const issue of fieldCheck.error.issues) {
        invalidIssues.push(`${field}: ${issue.message}`);
      }
      continue;
    }

    if (fieldProvenance[field] === "missing") {
      fieldProvenance[field] = "inferred";
    }
  }

  if (invalidIssues.length > 0) {
    return {
      ok: false,
      error: "AI returned one or more invalid workload values.",
      issues: invalidIssues,
    };
  }

  // Ensure any non-null workloadId does not collide with existing workloads.
  if (workload.workloadId !== null) {
    const unique = ensureUniqueWorkloadId(
      workload.workloadId,
      existingWorkloadIds,
    );
    if (unique.adjusted) {
      workload.workloadId = unique.id;
      fieldProvenance.workloadId = "defaulted";
      assumptions.push(
        `Adjusted workload ID to "${unique.id}" to keep it unique alongside existing workloads.`,
      );
    }
  }

  // Derive missingFields strictly from normalized null values so contradictory
  // Gemini output cannot mark a valid, non-null field as missing.
  const missingFields = WORKLOAD_FIELD_NAMES.filter(
    (field) => workload[field] === null,
  );

  const needsClarification =
    parsed.data.clarificationNeeded || missingFields.length > 0;

  if (missingFields.length === 0) {
    // All 9 fields are non-null: run full existing validateWorkloads check.
    const candidate = workload as Workload;
    try {
      const dummyExisting: Workload[] = existingWorkloadIds.map((id) => ({
        workloadId: id,
        currentModelId: catalog[0]?.id ?? candidate.currentModelId,
        monthlyRequests: 0,
        averageInputTokens: 0,
        averageOutputTokens: 0,
        taskType: "chat",
        qualityRequirement: "good_enough",
        repeatedInputPercent: 0,
        batchablePercent: 0,
      }));
      validateWorkloads([...dummyExisting, candidate], catalog);
    } catch (error) {
      if (error instanceof CostEngineValidationError) {
        return {
          ok: false,
          error: "Extracted workload failed Meterline validation rules.",
          issues: [...error.issues],
        };
      }
      return {
        ok: false,
        error: "Extracted workload failed validation.",
        issues: ["Unexpected validation error."],
      };
    }
  }

  const trimmedClarification = parsed.data.clarificationMessage?.trim() || null;
  const clarificationMessage = needsClarification
    ? trimmedClarification ??
      (missingFields.length > 0
        ? `Please review and supply missing or ambiguous field(s): ${missingFields.join(", ")}.`
        : "Please review the extracted workload values below for any ambiguity before confirming.")
    : null;

  return {
    ok: true,
    status: needsClarification ? "needs_clarification" : "ready",
    workload,
    fieldProvenance,
    missingFields,
    clarificationMessage,
    assumptions,
  };
}
