import type {
  CostEngineResult,
  ModelPricing,
  OptimizationStageId,
  QualityRequirement,
  QualityTier,
  SourceVerificationStatus,
  Workload,
  WorkloadCostBreakdown,
} from "@/lib/cost-engine/types";
import {
  calculateBaseCost,
  compareCandidateModels,
  isModelEligibleForWorkload,
  roundUsd,
} from "@/lib/pricing/models";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

export type SmartCtaTier = "sales" | "standard" | "notify";

export interface SmartCtaRecommendation {
  tier: SmartCtaTier;
  monthlySavingsDisplay: number;
  isEstimateOnly: boolean;
  eyebrow: string;
  headline: string;
  description: string;
  actionLabel: string;
  placeholderNote: string;
}

/**
 * Resolves the assignment's Smart CTA threshold strictly from `result.display.monthlySavings`.
 * Returns `null` when the calculation is missing, incomplete, or unpriced so users never
 * see a misleading CTA.
 */
export function getSmartCta(
  result: CostEngineResult | null,
): SmartCtaRecommendation | null {
  if (
    !result ||
    result.pricingStatus !== "complete" ||
    result.display.monthlySavings === null ||
    result.display.currentMonthlyCost === null
  ) {
    return null;
  }

  const savings = result.display.monthlySavings;
  const isEstimateOnly = result.estimateOnly;
  const estimateQualifier = isEstimateOnly
    ? " Based on estimate-only pricing and/or the 20% committed-capacity assumption."
    : "";

  if (savings > 1000) {
    return {
      tier: "sales",
      monthlySavingsDisplay: savings,
      isEstimateOnly,
      eyebrow: "High-Impact Optimization",
      headline: "Talk to engineering sales about a rollout plan",
      description: `Projected savings exceed $1,000/month.${estimateQualifier} A dedicated review can validate benchmark quality, caching architecture, and volume commitments before switching production traffic.`,
      actionLabel: "Request optimization review",
      placeholderNote:
        "Placeholder workflow: live sales contact and lead capture backend are not yet connected.",
    };
  }

  if (savings < 50) {
    return {
      tier: "notify",
      monthlySavingsDisplay: savings,
      isEstimateOnly,
      eyebrow: "Stay Updated",
      headline: "Get notified when lower-cost models launch",
      description: `Current projected savings are below $50/month.${estimateQualifier} We can alert you when new provider pricing drops or newly verified models unlock better unit economics for these workloads.`,
      actionLabel: "Notify me of pricing drops",
      placeholderNote:
        "Placeholder workflow: email subscription and report delivery backend (Resend/DB) are not yet connected.",
    };
  }

  return {
    tier: "standard",
    monthlySavingsDisplay: savings,
    isEstimateOnly,
    eyebrow: "Recommended Next Step",
    headline: "Validate these estimates against your own evals",
    description: `Projected savings fall between $50 and $1,000/month.${estimateQualifier} Confirm provider rate cards directly, run a shadow evaluation on your target task, and verify caching or batch eligibility.`,
    actionLabel: "Review optimization breakdown",
    placeholderNote:
      "Scrolls to the detailed stage breakdown and model caveats below. Automated export and email sharing are not yet implemented.",
  };
}

export interface StageChartDatum {
  stage: OptimizationStageId;
  shortLabel: string;
  label: string;
  costAfter: number;
  savings: number;
  /** Fraction of total portfolio savings (0–100) for bar width rendering. */
  shareOfTotalSavingsPercent: number;
  isAssumption: boolean;
  appliedCount: number;
  totalWorkloads: number;
}

export interface SavingsChartModel {
  available: boolean;
  totalMonthlySavings: number | null;
  hasAnySavings: boolean;
  stages: StageChartDatum[];
  unavailableReason: string | null;
}

/**
 * Transforms `CostEngineResult.display` into chart-ready stage bars.
 * Never fabricates `$0` bars when portfolio pricing is incomplete.
 */
export function buildSavingsChartModel(
  result: CostEngineResult | null,
): SavingsChartModel {
  if (!result) {
    return {
      available: false,
      totalMonthlySavings: null,
      hasAnySavings: false,
      stages: [],
      unavailableReason: "Add a workload to visualize savings by optimization stage.",
    };
  }

  if (result.pricingStatus === "incomplete") {
    return {
      available: false,
      totalMonthlySavings: null,
      hasAnySavings: false,
      stages: [],
      unavailableReason:
        "Chart hidden because one or more workloads lack base pricing data. Complete portfolio totals cannot be plotted without inventing missing prices.",
    };
  }

  const totalSavings = result.display.monthlySavings ?? 0;
  const totalWorkloads = result.workloads.length;
  const committedPct = result.config.committedCapacityDiscountPercent;

  const rawStages: {
    stage: OptimizationStageId;
    shortLabel: string;
    label: string;
    costAfter: number | null;
    savings: number | null;
    isAssumption: boolean;
  }[] = [
    {
      stage: "downgrade",
      shortLabel: "Downgrade",
      label: "Stage A: Model downgrade",
      costAfter: result.display.costAfterDowngrade,
      savings: result.display.savingsDowngrade,
      isAssumption: false,
    },
    {
      stage: "caching",
      shortLabel: "Caching",
      label: "Stage B: Prompt caching",
      costAfter: result.display.costAfterCaching,
      savings: result.display.savingsCaching,
      isAssumption: false,
    },
    {
      stage: "batch",
      shortLabel: "Batch",
      label: "Stage C: Batch processing",
      costAfter: result.display.costAfterBatch,
      savings: result.display.savingsBatch,
      isAssumption: false,
    },
    {
      stage: "routing",
      shortLabel: "Routing",
      label: "Stage D: Smart routing",
      costAfter: result.display.costAfterRouting,
      savings: result.display.savingsRouting,
      isAssumption: false,
    },
    {
      stage: "capacity",
      shortLabel: "Capacity",
      label: `Stage E: Committed capacity (${committedPct}% assumption)`,
      costAfter: result.display.finalMonthlyCost,
      savings: result.display.savingsCapacity,
      isAssumption: true,
    },
  ];

  const stages: StageChartDatum[] = rawStages.map((entry) => {
    const savingsVal = entry.savings ?? 0;
    const appliedCount = result.workloads.filter(
      (workload) => workload.stages[entry.stage].applied,
    ).length;
    return {
      stage: entry.stage,
      shortLabel: entry.shortLabel,
      label: entry.label,
      costAfter: entry.costAfter ?? 0,
      savings: savingsVal,
      shareOfTotalSavingsPercent:
        totalSavings > 0
          ? Math.min(100, Math.max(0, (savingsVal / totalSavings) * 100))
          : 0,
      isAssumption: entry.isAssumption,
      appliedCount,
      totalWorkloads,
    };
  });

  return {
    available: true,
    totalMonthlySavings: totalSavings,
    hasAnySavings: totalSavings > 0,
    stages,
    unavailableReason: null,
  };
}

/**
 * Determines whether the savings percentage is mathematically valid to display.
 * Requires complete pricing, a non-null percentage, and a strictly positive baseline cost.
 */
export function hasValidSavingsPercent(result: CostEngineResult): boolean {
  return (
    result.pricingStatus === "complete" &&
    result.display.currentMonthlyCost !== null &&
    result.display.currentMonthlyCost > 0 &&
    result.display.savingsPercent !== null
  );
}

const ALLOWED_TIERS_BY_REQUIREMENT: Record<
  QualityRequirement,
  readonly QualityTier[]
> = {
  must_stay_frontier: ["frontier"],
  good_enough: ["frontier", "mid"],
  cheapest_that_works: ["frontier", "mid", "economical"],
};

export interface ModelComparisonRow {
  rank: number;
  modelId: string;
  displayName: string;
  provider: ModelPricing["provider"];
  qualityTier: QualityTier;
  evidenceStatus: ModelPricing["evidenceStatus"];
  sourceVerificationStatus: SourceVerificationStatus;
  inputPricePer1M: number;
  outputPricePer1M: number;
  longContextApplied: boolean;
  hostedByThirdParty: boolean;
  developer: string;
  baseMonthlyCost: number;
  deltaFromCurrent: number | null;
  isCurrentModel: boolean;
  isEngineRecommended: boolean;
  promptCachingAvailable: boolean;
  batchAvailable: boolean;
}

export interface WorkloadModelComparison {
  workloadId: string;
  currentModelId: string;
  taskType: Workload["taskType"];
  qualityRequirement: QualityRequirement;
  allowedTiers: readonly QualityTier[];
  rows: ModelComparisonRow[];
  totalEligibleCount: number;
  excludedPreviewOrConflictingCount: number;
  limitationNote: string | null;
}

/**
 * Builds a top-3 base-rate model comparison for a single workload using the exact
 * eligibility rules (`isModelEligibleForWorkload`), cost math (`calculateBaseCost`),
 * and deterministic tie-breaking (`compareCandidateModels`) from `src/lib/pricing/models.ts`.
 *
 * Ranks strictly on unoptimized base monthly spend (before caching, batching, smart
 * routing, and committed capacity) so it never duplicates or conflicts with the
 * 5-stage pipeline.
 */
export function buildWorkloadModelComparison(
  workload: Workload,
  breakdown: WorkloadCostBreakdown,
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
): WorkloadModelComparison {
  const allowedTiers = ALLOWED_TIERS_BY_REQUIREMENT[workload.qualityRequirement];

  if (breakdown.pricingStatus === "missing_base_pricing") {
    return {
      workloadId: workload.workloadId,
      currentModelId: workload.currentModelId,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      allowedTiers,
      rows: [],
      totalEligibleCount: 0,
      excludedPreviewOrConflictingCount: 0,
      limitationNote:
        "Comparison unavailable because the current workload model lacks base input/output pricing.",
    };
  }

  const excludedPreviewOrConflictingCount = catalog.filter(
    (model) =>
      allowedTiers.includes(model.qualityTier) &&
      model.supportedTasks.includes(workload.taskType) &&
      workload.averageInputTokens <= model.contextWindowTokens &&
      (model.lifecycleStatus === "preview" ||
        model.sourceVerificationStatus === "conflicting_sources"),
  ).length;

  const eligibleEntries: {
    model: ModelPricing;
    baseCost: NonNullable<ReturnType<typeof calculateBaseCost>>;
  }[] = [];

  for (const model of catalog) {
    if (!allowedTiers.includes(model.qualityTier)) {
      continue;
    }
    if (
      !isModelEligibleForWorkload(
        model,
        workload.taskType,
        workload.averageInputTokens,
        { includeUnverifiedAndPreviewModels: false },
      )
    ) {
      continue;
    }
    const baseCost = calculateBaseCost(model, workload);
    if (!baseCost) {
      continue;
    }
    eligibleEntries.push({ model, baseCost });
  }

  eligibleEntries.sort((a, b) =>
    compareCandidateModels(
      a.model,
      a.baseCost.totalCostScaled,
      b.model,
      b.baseCost.totalCostScaled,
      workload,
    ),
  );

  const recommendedIds = new Set<string>();
  if (breakdown.recommendedModels.primaryModelId) {
    recommendedIds.add(breakdown.recommendedModels.primaryModelId);
  }
  if (breakdown.recommendedModels.easyModelId) {
    recommendedIds.add(breakdown.recommendedModels.easyModelId);
  }
  if (breakdown.recommendedModels.hardModelId) {
    recommendedIds.add(breakdown.recommendedModels.hardModelId);
  }

  const currentBase = breakdown.currentMonthlyCost;
  const rows: ModelComparisonRow[] = eligibleEntries
    .slice(0, 3)
    .map((entry, idx) => ({
      rank: idx + 1,
      modelId: entry.model.id,
      displayName: entry.model.displayName,
      provider: entry.model.provider,
      qualityTier: entry.model.qualityTier,
      evidenceStatus: entry.model.evidenceStatus,
      sourceVerificationStatus: entry.model.sourceVerificationStatus,
      inputPricePer1M:
        entry.baseCost.longContextApplied &&
        entry.model.longContextInputPricePer1M !== undefined
          ? entry.model.longContextInputPricePer1M
          : (entry.model.inputPricePer1M ?? 0),
      outputPricePer1M:
        entry.baseCost.longContextApplied &&
        entry.model.longContextOutputPricePer1M !== undefined
          ? entry.model.longContextOutputPricePer1M
          : (entry.model.outputPricePer1M ?? 0),
      longContextApplied: entry.baseCost.longContextApplied,
      hostedByThirdParty: entry.model.hostedByThirdParty,
      developer: entry.model.developer,
      baseMonthlyCost: roundUsd(entry.baseCost.totalCost),
      deltaFromCurrent:
        currentBase !== null
          ? roundUsd(entry.baseCost.totalCost - currentBase)
          : null,
      isCurrentModel: entry.model.id === workload.currentModelId,
      isEngineRecommended: recommendedIds.has(entry.model.id),
      promptCachingAvailable: entry.model.capabilities.promptCaching,
      batchAvailable: entry.model.capabilities.batchProcessing,
    }));

  const notes: string[] = [];
  if (eligibleEntries.length === 0) {
    notes.push(
      "No catalogued GA models satisfy this workload's task, context window, and quality requirement.",
    );
  } else if (eligibleEntries.length < 3) {
    notes.push(
      `Only ${eligibleEntries.length} eligible GA catalogued model${eligibleEntries.length === 1 ? "" : "s"} match the selected task, context window, and quality tier.`,
    );
  }
  if (excludedPreviewOrConflictingCount > 0) {
    notes.push(
      `${excludedPreviewOrConflictingCount} preview or conflicting-source model${excludedPreviewOrConflictingCount === 1 ? " is" : "s are"} excluded from default ranking.`,
    );
  }

  return {
    workloadId: workload.workloadId,
    currentModelId: workload.currentModelId,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    allowedTiers,
    rows,
    totalEligibleCount: eligibleEntries.length,
    excludedPreviewOrConflictingCount,
    limitationNote: notes.length > 0 ? notes.join(" ") : null,
  };
}

export interface SanitizedPublicReportSummary {
  workloadCount: number;
  currency: CostEngineResult["currency"];
  pricingStatus: CostEngineResult["pricingStatus"];
  savingsClassification: CostEngineResult["savingsClassification"];
  sourceVerificationStatus: CostEngineResult["sourceVerificationStatus"];
  estimateOnly: boolean;
  currentMonthlyCost: number | null;
  optimizedMonthlyCost: number | null;
  monthlySavings: number | null;
  annualSavings: number | null;
  savingsPercent: number | null;
  stageSavings: {
    downgrade: number | null;
    caching: number | null;
    batch: number | null;
    routing: number | null;
    capacity: number | null;
  };
  committedCapacityAssumptionPercent: number;
}

/**
 * Produces a privacy-safe, anonymized summary payload suitable for a future
 * persistent public report endpoint (excludes workload IDs, raw prompt text,
 * personal information, and API keys).
 */
export function buildSanitizedPublicReportSummary(
  result: CostEngineResult,
): SanitizedPublicReportSummary {
  return {
    workloadCount: result.workloads.length,
    currency: result.currency,
    pricingStatus: result.pricingStatus,
    savingsClassification: result.savingsClassification,
    sourceVerificationStatus: result.sourceVerificationStatus,
    estimateOnly: result.estimateOnly,
    currentMonthlyCost: result.display.currentMonthlyCost,
    optimizedMonthlyCost: result.display.finalMonthlyCost,
    monthlySavings: result.display.monthlySavings,
    annualSavings: result.display.annualSavings,
    savingsPercent: hasValidSavingsPercent(result)
      ? result.display.savingsPercent
      : null,
    stageSavings: {
      downgrade: result.display.savingsDowngrade,
      caching: result.display.savingsCaching,
      batch: result.display.savingsBatch,
      routing: result.display.savingsRouting,
      capacity: result.display.savingsCapacity,
    },
    committedCapacityAssumptionPercent:
      result.config.committedCapacityDiscountPercent,
  };
}
