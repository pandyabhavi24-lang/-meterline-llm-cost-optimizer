import { z } from "zod";
import type {
  CostEngineOptions,
  ModelPricing,
  Workload,
} from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

/** Zod schema for supported provider IDs. */
export const providerIdSchema = z.enum([
  "openai",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "groq",
]);

/** Zod schema for supported workload task categories. */
export const taskTypeSchema = z.enum([
  "chat",
  "classification_extraction",
  "summarization",
  "code_generation",
  "rag_qa",
  "agentic",
]);

/** Zod schema for model quality tiers. */
export const qualityTierSchema = z.enum(["frontier", "mid", "economical"]);

/** Zod schema for pricing data availability (independent of source verification). */
export const pricingAvailabilitySchema = z.enum(["available", "partial", "missing"]);

/** Zod schema for external source verification status (independent of data availability). */
export const sourceVerificationStatusSchema = z.enum([
  "officially_verified",
  "search_summary_only",
  "conflicting_sources",
  "unverified",
]);

/** Zod schema for workload quality requirements. */
export const qualityRequirementSchema = z.enum([
  "must_stay_frontier",
  "good_enough",
  "cheapest_that_works",
]);

/** Validates that a YYYY-MM-DD string represents a real calendar date (e.g., rejects 2026-02-29 and 2026-99-99). */
export function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const nonNegativeFiniteNumber = (fieldLabel: string) =>
  z
    .number({ message: `${fieldLabel} must be a valid number.` })
    .finite({ message: `${fieldLabel} must be a finite number.` })
    .min(0, { message: `${fieldLabel} must be non-negative (>= 0).` });

const percentageSchema = (fieldLabel: string) =>
  z
    .number({ message: `${fieldLabel} must be a valid number.` })
    .finite({ message: `${fieldLabel} must be a finite number.` })
    .min(0, { message: `${fieldLabel} must be between 0 and 100.` })
    .max(100, { message: `${fieldLabel} must be between 0 and 100.` });

/** Zod schema validating a single `ModelPricing` record. */
export const modelPricingSchema = z
  .object({
    id: z.string().trim().min(1, { message: "Model ID must not be empty." }),
    provider: providerIdSchema,
    developer: z.string().trim().min(1, { message: "Developer must not be empty." }),
    hostedByThirdParty: z.boolean(),
    displayName: z.string().trim().min(1, { message: "Display name must not be empty." }),
    inputPricePer1M: nonNegativeFiniteNumber("Input price per 1M").nullable(),
    outputPricePer1M: nonNegativeFiniteNumber("Output price per 1M").nullable(),
    cachedInputPricePer1M: nonNegativeFiniteNumber("Cached input price per 1M").nullable(),
    allowCachedHigherThanInput: z.boolean().optional(),
    hasSeparateCacheWriteFee: z.boolean(),
    cacheWriteNote: z.string().optional(),
    batchInputPricePer1M: nonNegativeFiniteNumber("Batch input price per 1M").nullable(),
    batchOutputPricePer1M: nonNegativeFiniteNumber("Batch output price per 1M").nullable(),
    batchDiscountPercent: percentageSchema("Batch discount percentage").nullable(),
    batchStacksWithCaching: z.boolean(),
    batchAppliesToCachedReads: z.boolean(),
    longContextThresholdTokens: nonNegativeFiniteNumber("Long-context threshold tokens").optional(),
    longContextInputPricePer1M: nonNegativeFiniteNumber("Long-context input price").optional(),
    longContextOutputPricePer1M: nonNegativeFiniteNumber("Long-context output price").optional(),
    longContextCachedInputPricePer1M: nonNegativeFiniteNumber("Long-context cached price").nullable().optional(),
    longContextBatchInputPricePer1M: nonNegativeFiniteNumber("Long-context batch input price").nullable().optional(),
    longContextBatchOutputPricePer1M: nonNegativeFiniteNumber("Long-context batch output price").nullable().optional(),
    contextWindowTokens: z
      .number({ message: "Context window must be a valid number." })
      .finite()
      .positive({ message: "Context window must be greater than 0." }),
    supportedTasks: z.array(taskTypeSchema).min(1, {
      message: "Model must support at least one task category.",
    }),
    qualityTier: qualityTierSchema,
    lifecycleStatus: z.enum(["production", "preview"]),
    evidenceStatus: z.enum(["evidence_backed", "provisional"]),
    capabilities: z.object({
      promptCaching: z.boolean(),
      batchProcessing: z.boolean(),
    }),
    pricingAvailability: pricingAvailabilitySchema,
    sourceVerificationStatus: sourceVerificationStatusSchema,
    effectiveUntil: z
      .string()
      .refine(isValidCalendarDate, {
        message: "effectiveUntil must be a real calendar date in YYYY-MM-DD format.",
      })
      .optional(),
    pricingSourceUrl: z.string().trim().url({ message: "Pricing source URL must be a valid URL." }),
    dateLastVerified: z
      .string()
      .refine(isValidCalendarDate, {
        message: "Date last verified must be a real calendar date in YYYY-MM-DD format.",
      })
      .nullable(),
    notes: z.array(z.string()).optional(),
  })
  .superRefine((model, ctx) => {
    if (
      model.pricingAvailability !== "missing" &&
      (model.inputPricePer1M === null || model.outputPricePer1M === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["pricingAvailability"],
        message: `Model "${model.id}" cannot have pricingAvailability="${model.pricingAvailability}" when base input/output prices are null.`,
      });
    }
    if (
      model.sourceVerificationStatus === "officially_verified" &&
      (model.inputPricePer1M === null ||
        model.outputPricePer1M === null ||
        model.dateLastVerified === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceVerificationStatus"],
        message: `Model "${model.id}" cannot be marked officially_verified without non-null base prices and dateLastVerified.`,
      });
    }
    if (model.capabilities.promptCaching && model.cachedInputPricePer1M === null) {
      ctx.addIssue({
        code: "custom",
        path: ["capabilities", "promptCaching"],
        message: `Model "${model.id}" cannot enable promptCaching without a verified cachedInputPricePer1M.`,
      });
    }
    if (
      model.capabilities.batchProcessing &&
      (model.batchInputPricePer1M === null || model.batchOutputPricePer1M === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["capabilities", "batchProcessing"],
        message: `Model "${model.id}" cannot enable batchProcessing without verified batch input/output prices.`,
      });
    }
    // Contradictory cache/batch stacking flags.
    if (model.batchAppliesToCachedReads && !model.batchStacksWithCaching) {
      ctx.addIssue({
        code: "custom",
        path: ["batchAppliesToCachedReads"],
        message: `Model "${model.id}" cannot set batchAppliesToCachedReads=true when batchStacksWithCaching=false.`,
      });
    }
    if (
      model.batchStacksWithCaching &&
      (!model.capabilities.batchProcessing || !model.capabilities.promptCaching)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["batchStacksWithCaching"],
        message: `Model "${model.id}" cannot enable batchStacksWithCaching without both verified promptCaching and batchProcessing.`,
      });
    }
    if (
      model.batchAppliesToCachedReads &&
      (!model.capabilities.batchProcessing || model.batchDiscountPercent === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["batchAppliesToCachedReads"],
        message: `Model "${model.id}" cannot enable batchAppliesToCachedReads without verified batchProcessing and batchDiscountPercent.`,
      });
    }
    // Cached read price must not exceed standard input price unless explicitly documented.
    if (
      model.cachedInputPricePer1M !== null &&
      model.inputPricePer1M !== null &&
      model.cachedInputPricePer1M > model.inputPricePer1M &&
      !model.allowCachedHigherThanInput
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["cachedInputPricePer1M"],
        message: `Model "${model.id}" cachedInputPricePer1M ($${model.cachedInputPricePer1M}) exceeds inputPricePer1M ($${model.inputPricePer1M}) without allowCachedHigherThanInput=true.`,
      });
    }
    // Incomplete long-context pricing definitions.
    const hasAnyLongBase =
      model.longContextThresholdTokens !== undefined ||
      model.longContextInputPricePer1M !== undefined ||
      model.longContextOutputPricePer1M !== undefined;
    const hasAllLongBase =
      model.longContextThresholdTokens !== undefined &&
      model.longContextInputPricePer1M !== undefined &&
      model.longContextOutputPricePer1M !== undefined;

    if (hasAnyLongBase && !hasAllLongBase) {
      ctx.addIssue({
        code: "custom",
        path: ["longContextThresholdTokens"],
        message: `Model "${model.id}" has an incomplete long-context definition; threshold, input price, and output price must all be provided together.`,
      });
    }

    const hasLongCachedValue =
      model.longContextCachedInputPricePer1M !== undefined &&
      model.longContextCachedInputPricePer1M !== null;
    if (hasLongCachedValue && !hasAllLongBase) {
      ctx.addIssue({
        code: "custom",
        path: ["longContextCachedInputPricePer1M"],
        message: `Model "${model.id}" specifies longContextCachedInputPricePer1M without a complete long-context pricing tier.`,
      });
    }
    if (
      hasLongCachedValue &&
      model.longContextInputPricePer1M !== undefined &&
      (model.longContextCachedInputPricePer1M as number) > model.longContextInputPricePer1M &&
      !model.allowCachedHigherThanInput
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["longContextCachedInputPricePer1M"],
        message: `Model "${model.id}" longContextCachedInputPricePer1M exceeds longContextInputPricePer1M without allowCachedHigherThanInput=true.`,
      });
    }

    const hasLongBatchIn =
      model.longContextBatchInputPricePer1M !== undefined &&
      model.longContextBatchInputPricePer1M !== null;
    const hasLongBatchOut =
      model.longContextBatchOutputPricePer1M !== undefined &&
      model.longContextBatchOutputPricePer1M !== null;
    if (hasLongBatchIn !== hasLongBatchOut) {
      ctx.addIssue({
        code: "custom",
        path: ["longContextBatchInputPricePer1M"],
        message: `Model "${model.id}" must provide both longContextBatchInputPricePer1M and longContextBatchOutputPricePer1M together, or leave both null/undefined.`,
      });
    }
    if ((hasLongBatchIn || hasLongBatchOut) && !hasAllLongBase) {
      ctx.addIssue({
        code: "custom",
        path: ["longContextBatchInputPricePer1M"],
        message: `Model "${model.id}" specifies long-context batch rates without a complete long-context pricing tier.`,
      });
    }
  });

/** Creates a Zod schema for a `Workload` verified against a specific model catalog. */
export function createWorkloadSchema(
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
) {
  const validModelIds = new Set(catalog.map((m) => m.id));

  return z.object({
    workloadId: z.string().trim().min(1, { message: "Workload ID must not be empty." }),
    currentModelId: z
      .string()
      .trim()
      .min(1, { message: "Current model ID must not be empty." })
      .refine((id) => validModelIds.has(id), {
        message: "Model ID does not exist in the pricing catalog.",
      }),
    monthlyRequests: nonNegativeFiniteNumber("Monthly requests").int({
      message: "Monthly requests must be a whole integer.",
    }),
    averageInputTokens: nonNegativeFiniteNumber("Average input tokens"),
    averageOutputTokens: nonNegativeFiniteNumber("Average output tokens"),
    taskType: taskTypeSchema,
    qualityRequirement: qualityRequirementSchema,
    repeatedInputPercent: percentageSchema("Repeated input percentage"),
    batchablePercent: percentageSchema("Batchable request percentage"),
  });
}

/** Zod schema validating optional engine configuration parameters. */
export const costEngineOptionsSchema = z.object({
  easyRequestPercent: percentageSchema("Easy request percentage").optional(),
  applyCommittedCapacity: z.boolean().optional(),
  includeUnverifiedAndPreviewModels: z.boolean().optional(),
  models: z.array(modelPricingSchema).min(1, { message: "Model catalog must not be empty." }).optional(),
});

/** Error thrown when cost engine inputs fail Zod validation. */
export class CostEngineValidationError extends Error {
  public readonly issues: readonly string[];

  constructor(message: string, issues: readonly string[]) {
    super(message);
    this.name = "CostEngineValidationError";
    this.issues = issues;
  }
}

/** Formats Zod issues into clear, beginner-friendly strings. */
function formatZodIssues(issues: readonly z.core.$ZodIssue[]): string[] {
  return issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "input";
    return `${path}: ${issue.message}`;
  });
}

/** Validates an array of model pricing entries and returns parsed objects or throws. */
export function validateModelCatalog(models: readonly ModelPricing[]): readonly ModelPricing[] {
  const parsed = z.array(modelPricingSchema).min(1).safeParse(models);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error.issues);
    throw new CostEngineValidationError(
      `Invalid model pricing catalog: ${issues.join("; ")}`,
      issues,
    );
  }
  const seen = new Set<string>();
  for (const model of parsed.data) {
    if (seen.has(model.id)) {
      const msg = `Duplicate model ID "${model.id}" found in pricing catalog.`;
      throw new CostEngineValidationError(msg, [msg]);
    }
    seen.add(model.id);
  }
  return parsed.data;
}

/** Validates engine options and resolves defaults. */
export function validateOptions(options?: CostEngineOptions): {
  easyRequestPercent: number;
  applyCommittedCapacity: boolean;
  includeUnverifiedAndPreviewModels: boolean;
  models: readonly ModelPricing[];
} {
  if (options === undefined) {
    return {
      easyRequestPercent: 70,
      applyCommittedCapacity: true,
      includeUnverifiedAndPreviewModels: false,
      models: MODEL_CATALOG,
    };
  }

  const parsed = costEngineOptionsSchema.safeParse(options);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error.issues);
    throw new CostEngineValidationError(
      `Invalid cost engine options: ${issues.join("; ")}`,
      issues,
    );
  }

  const catalog = options.models ? validateModelCatalog(options.models) : MODEL_CATALOG;

  return {
    easyRequestPercent: parsed.data.easyRequestPercent ?? 70,
    applyCommittedCapacity: parsed.data.applyCommittedCapacity ?? true,
    includeUnverifiedAndPreviewModels: parsed.data.includeUnverifiedAndPreviewModels ?? false,
    models: catalog,
  };
}

/** Validates an array of workloads against the given model catalog. */
export function validateWorkloads(
  workloads: readonly Workload[],
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
): readonly Workload[] {
  const workloadSchema = createWorkloadSchema(catalog);
  const arraySchema = z.array(workloadSchema).min(1, {
    message: "At least one workload is required.",
  });

  const parsed = arraySchema.safeParse(workloads);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error.issues);
    throw new CostEngineValidationError(
      `Invalid workload input: ${issues.join("; ")}`,
      issues,
    );
  }

  const seenIds = new Set<string>();
  for (const workload of parsed.data) {
    if (seenIds.has(workload.workloadId)) {
      const msg = `Duplicate workload ID "${workload.workloadId}".`;
      throw new CostEngineValidationError(msg, [msg]);
    }
    seenIds.add(workload.workloadId);
  }

  return parsed.data;
}
