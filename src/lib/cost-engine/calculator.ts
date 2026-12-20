import type {
  CostEngineOptions,
  CostEngineResult,
  DisplaySummaryValues,
  ModelPricing,
  SavingsClassification,
  StageOutcome,
  VerifiedPortfolioTotals,
  Workload,
  WorkloadCostBreakdown,
} from "@/lib/cost-engine/types";
import {
  validateOptions,
  validateWorkloads,
} from "@/lib/cost-engine/validation";
import { applyModelDowngrade } from "@/lib/cost-engine/optimizations/downgrade";
import { applyPromptCaching } from "@/lib/cost-engine/optimizations/caching";
import { applyBatchProcessing } from "@/lib/cost-engine/optimizations/batch";
import { applySmartRouting } from "@/lib/cost-engine/optimizations/routing";
import {
  applyCommittedCapacity,
  COMMITTED_CAPACITY_DISCOUNT_PERCENT,
} from "@/lib/cost-engine/optimizations/capacity";
import {
  calculateBaseCost,
  clampNonNegative,
  combinePricingAvailability,
  combineSourceVerificationStatus,
  computePercent,
  findModelById,
  mulDecimal,
  roundUsd,
  subDecimal,
  sumDecimal,
} from "@/lib/pricing/models";

function skippedMissingPricingStage(
  stage: StageOutcome["stage"],
  reason: string,
  warnings: readonly string[] = [],
  isAssumption?: boolean,
): StageOutcome {
  return {
    stage,
    applied: false,
    costBefore: null,
    costAfter: null,
    savings: null,
    reason,
    warnings,
    ...(isAssumption !== undefined ? { isAssumption } : {}),
  };
}

function toDisplayValues(totals: VerifiedPortfolioTotals): DisplaySummaryValues {
  return {
    currentMonthlyCost: roundUsd(totals.currentMonthlyCost),
    costAfterDowngrade: roundUsd(totals.costsAfterStage.downgrade),
    costAfterCaching: roundUsd(totals.costsAfterStage.caching),
    costAfterBatch: roundUsd(totals.costsAfterStage.batch),
    costAfterRouting: roundUsd(totals.costsAfterStage.routing),
    finalMonthlyCost: roundUsd(totals.finalMonthlyCost),
    savingsDowngrade: roundUsd(totals.savingsByStage.downgrade),
    savingsCaching: roundUsd(totals.savingsByStage.caching),
    savingsBatch: roundUsd(totals.savingsByStage.batch),
    savingsRouting: roundUsd(totals.savingsByStage.routing),
    savingsCapacity: roundUsd(totals.savingsByStage.capacity),
    monthlySavings: roundUsd(totals.monthlySavings),
    annualSavings: roundUsd(totals.annualSavings),
    savingsPercent: roundUsd(totals.savingsPercent),
  };
}

/**
 * Evaluates a single validated workload through the deterministic 5-stage pipeline:
 * A. Model downgrade -> B. Prompt caching -> C. Batch processing ->
 * D. Smart routing -> E. Meterline committed capacity (20% assumption).
 */
function calculateWorkload(
  workload: Workload,
  catalog: readonly ModelPricing[],
  easyRequestPercent: number,
  applyCommittedCapacityFlag: boolean,
  includeUnverifiedAndPreviewModels: boolean,
): WorkloadCostBreakdown {
  const currentModel = findModelById(workload.currentModelId, catalog);
  if (!currentModel) {
    throw new Error(`Model "${workload.currentModelId}" not found in validated catalog.`);
  }

  const workloadWarnings: string[] = [];

  if (workload.averageInputTokens > currentModel.contextWindowTokens) {
    workloadWarnings.push(
      `Workload "${workload.workloadId}" average input (${workload.averageInputTokens.toLocaleString("en-US")} tokens) exceeds "${currentModel.id}" context window (${currentModel.contextWindowTokens.toLocaleString("en-US")} tokens).`,
    );
  }
  if (currentModel.lifecycleStatus === "preview") {
    workloadWarnings.push(
      `Current model "${currentModel.id}" is in Preview status (not GA production).`,
    );
  }
  if (currentModel.sourceVerificationStatus === "conflicting_sources") {
    workloadWarnings.push(
      `Current model "${currentModel.id}" has CONFLICTING source pricing. Cost figures are marked estimate-only and must not be treated as officially verified.`,
    );
  } else if (currentModel.sourceVerificationStatus !== "officially_verified") {
    workloadWarnings.push(
      `Current model "${currentModel.id}" has sourceVerificationStatus="${currentModel.sourceVerificationStatus}" — calculations using this model are estimates pending direct official-page verification.`,
    );
  }
  if (currentModel.effectiveUntil) {
    workloadWarnings.push(
      `Pricing for "${currentModel.id}" is scheduled to change after ${currentModel.effectiveUntil}; future rates are not applied prematurely.`,
    );
  }
  if (currentModel.hostedByThirdParty) {
    workloadWarnings.push(
      `Current model "${currentModel.id}" is a third-party open-weight model developed by ${currentModel.developer} and hosted on ${currentModel.provider}.`,
    );
  }
  if (currentModel.provider === "deepseek") {
    workloadWarnings.push(
      `Current model "${currentModel.id}" uses conservative Peak rates; Off-Peak UTC windows are 50% lower.`,
    );
  }

  const base = calculateBaseCost(currentModel, workload);
  if (!base) {
    const missingMsg = `Base input/output pricing is unavailable for current model "${currentModel.id}" (workload "${workload.workloadId}"). Monetary values are reported as null rather than $0.00.`;
    workloadWarnings.push(missingMsg);
    return {
      workloadId: workload.workloadId,
      currentModelId: currentModel.id,
      pricingStatus: "missing_base_pricing",
      pricingAvailability: "missing",
      sourceVerificationStatus: currentModel.sourceVerificationStatus,
      estimateOnly: true,
      savingsClassification: "unavailable",
      recommendedModelId: null,
      recommendedModels: {
        mode: "unavailable",
        primaryModelId: null,
        easyModelId: null,
        hardModelId: null,
      },
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      monthlyRequests: workload.monthlyRequests,
      baseInputCost: null,
      baseOutputCost: null,
      currentMonthlyCost: null,
      costsAfterStage: {
        downgrade: null,
        caching: null,
        batch: null,
        routing: null,
        capacity: null,
      },
      savingsByStage: {
        downgrade: null,
        caching: null,
        batch: null,
        routing: null,
        capacity: null,
      },
      finalMonthlyCost: null,
      monthlySavings: null,
      annualSavings: null,
      savingsPercent: null,
      stages: {
        downgrade: skippedMissingPricingStage("downgrade", missingMsg),
        caching: skippedMissingPricingStage("caching", missingMsg),
        batch: skippedMissingPricingStage("batch", missingMsg),
        routing: skippedMissingPricingStage("routing", missingMsg),
        capacity: skippedMissingPricingStage("capacity", missingMsg, [], true),
      },
      routingSplit: null,
      warnings: Array.from(new Set(workloadWarnings)),
    };
  }

  if (base.longContextApplied && currentModel.longContextThresholdTokens !== undefined) {
    workloadWarnings.push(
      `Long-context pricing cliff triggered for "${currentModel.id}": average input exceeds ${currentModel.longContextThresholdTokens.toLocaleString("en-US")} tokens.`,
    );
  }

  const currentCost = clampNonNegative(base.totalCost);

  // Stage A: Model downgrade
  const stageA = applyModelDowngrade(
    workload,
    currentModel,
    currentCost,
    base.totalCostScaled,
    catalog,
    { includeUnverifiedAndPreviewModels },
  );
  const costAfterA = clampNonNegative(stageA.outcome.costAfter ?? currentCost);

  // Stage B: Prompt caching (applied to Stage A result)
  const stageB = applyPromptCaching(workload, stageA.segments, costAfterA);
  const costAfterB = clampNonNegative(stageB.outcome.costAfter ?? costAfterA);

  // Stage C: Batch processing (applied to Stage B result)
  const stageC = applyBatchProcessing(workload, stageB.segments, costAfterB);
  const costAfterC = clampNonNegative(stageC.outcome.costAfter ?? costAfterB);

  // Stage D: Smart routing (applied incrementally to Stage C result)
  const stageD = applySmartRouting(
    workload,
    stageC.segments,
    stageA.selectedModel,
    costAfterC,
    easyRequestPercent,
    catalog,
    { includeUnverifiedAndPreviewModels },
  );
  const costAfterD = clampNonNegative(stageD.outcome.costAfter ?? costAfterC);

  // Stage E: Meterline committed capacity (flat 20% assignment assumption, final stage only)
  const stageE = applyCommittedCapacity(costAfterD, applyCommittedCapacityFlag);
  const finalCost = clampNonNegative(stageE.costAfter);

  const monthlySavings = clampNonNegative(subDecimal(currentCost, finalCost));
  const annualSavings = clampNonNegative(mulDecimal(monthlySavings, 12));
  const savingsPercent = computePercent(monthlySavings, currentCost);

  // Determine worst availability & source-verification across all active models.
  const activeModels: ModelPricing[] = [currentModel, stageA.selectedModel];
  if (stageD.routingSplit) {
    const easyModel = findModelById(stageD.routingSplit.easyModelId, catalog);
    if (easyModel) {
      activeModels.push(easyModel);
    }
  }
  const pricingAvailability = combinePricingAvailability(
    activeModels.map((m) => m.pricingAvailability),
  );
  const sourceVerificationStatus = combineSourceVerificationStatus(
    activeModels.map((m) => m.sourceVerificationStatus),
  );
  const hasPreview = activeModels.some((m) => m.lifecycleStatus === "preview");
  const estimateOnly =
    sourceVerificationStatus !== "officially_verified" ||
    pricingAvailability !== "available" ||
    hasPreview ||
    stageE.outcome.applied;

  const savingsClassification: SavingsClassification = estimateOnly
    ? "estimate"
    : "officially_verified";

  for (const outcome of [
    stageA.outcome,
    stageB.outcome,
    stageC.outcome,
    stageD.outcome,
    stageE.outcome,
  ]) {
    workloadWarnings.push(...outcome.warnings);
  }

  const isRouted = stageD.routingSplit !== null;
  const recommendedModels = isRouted
    ? {
        mode: "routed" as const,
        primaryModelId: null,
        easyModelId: stageD.routingSplit!.easyModelId,
        hardModelId: stageD.routingSplit!.hardModelId,
      }
    : {
        mode: "single" as const,
        primaryModelId: stageA.selectedModel.id,
        easyModelId: null,
        hardModelId: stageA.selectedModel.id,
      };

  return {
    workloadId: workload.workloadId,
    currentModelId: currentModel.id,
    pricingStatus: "available",
    pricingAvailability,
    sourceVerificationStatus,
    estimateOnly,
    savingsClassification,
    recommendedModelId: isRouted ? null : stageA.selectedModel.id,
    recommendedModels,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    monthlyRequests: workload.monthlyRequests,
    baseInputCost: base.inputCost,
    baseOutputCost: base.outputCost,
    currentMonthlyCost: currentCost,
    costsAfterStage: {
      downgrade: costAfterA,
      caching: costAfterB,
      batch: costAfterC,
      routing: costAfterD,
      capacity: finalCost,
    },
    savingsByStage: {
      downgrade: stageA.outcome.savings ?? 0,
      caching: stageB.outcome.savings ?? 0,
      batch: stageC.outcome.savings ?? 0,
      routing: stageD.outcome.savings ?? 0,
      capacity: stageE.outcome.savings ?? 0,
    },
    finalMonthlyCost: finalCost,
    monthlySavings,
    annualSavings,
    savingsPercent,
    stages: {
      downgrade: stageA.outcome,
      caching: stageB.outcome,
      batch: stageC.outcome,
      routing: stageD.outcome,
      capacity: stageE.outcome,
    },
    routingSplit: stageD.routingSplit,
    warnings: Array.from(new Set(workloadWarnings)),
  };
}

/**
 * Pure, deterministic LLM cost calculation engine.
 *
 * Validates workloads and pricing options with Zod, evaluates each workload through
 * the 5 sequential optimization stages without double counting, and separates
 * `pricingAvailability` (data completeness) from `sourceVerificationStatus`
 * (official-source confirmation). Unknown pricing is NEVER reported as `$0.00`.
 */
export function calculateCosts(
  workloads: readonly Workload[],
  options?: CostEngineOptions,
): CostEngineResult {
  const resolved = validateOptions(options);
  const validatedWorkloads = validateWorkloads(workloads, resolved.models);

  const breakdowns = validatedWorkloads.map((workload) =>
    calculateWorkload(
      workload,
      resolved.models,
      resolved.easyRequestPercent,
      resolved.applyCommittedCapacity,
      resolved.includeUnverifiedAndPreviewModels,
    ),
  );

  const pricedBreakdowns = breakdowns.filter(
    (b) => b.pricingStatus === "available",
  );
  const unpricedWorkloadIds = breakdowns
    .filter((b) => b.pricingStatus === "missing_base_pricing")
    .map((b) => b.workloadId);
  const isComplete = unpricedWorkloadIds.length === 0;

  const portfolioPricingAvailability = combinePricingAvailability(
    breakdowns.map((b) => b.pricingAvailability),
  );
  const portfolioSourceVerification = combineSourceVerificationStatus(
    breakdowns.map((b) => b.sourceVerificationStatus),
  );
  const portfolioEstimateOnly =
    !isComplete || breakdowns.some((b) => b.estimateOnly);
  const portfolioSavingsClassification: SavingsClassification = !isComplete
    ? "unavailable"
    : portfolioEstimateOnly
      ? "estimate"
      : "officially_verified";

  const pricedCurrent = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.currentMonthlyCost ?? 0)),
  );
  const pricedAfterDowngrade = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.costsAfterStage.downgrade ?? 0)),
  );
  const pricedAfterCaching = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.costsAfterStage.caching ?? 0)),
  );
  const pricedAfterBatch = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.costsAfterStage.batch ?? 0)),
  );
  const pricedAfterRouting = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.costsAfterStage.routing ?? 0)),
  );
  const pricedFinal = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.finalMonthlyCost ?? 0)),
  );

  const pricedSavingsDowngrade = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.savingsByStage.downgrade ?? 0)),
  );
  const pricedSavingsCaching = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.savingsByStage.caching ?? 0)),
  );
  const pricedSavingsBatch = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.savingsByStage.batch ?? 0)),
  );
  const pricedSavingsRouting = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.savingsByStage.routing ?? 0)),
  );
  const pricedSavingsCapacity = clampNonNegative(
    sumDecimal(pricedBreakdowns.map((b) => b.savingsByStage.capacity ?? 0)),
  );

  const pricedMonthlySavings = clampNonNegative(
    subDecimal(pricedCurrent, pricedFinal),
  );
  const pricedAnnualSavings = clampNonNegative(mulDecimal(pricedMonthlySavings, 12));
  const pricedSavingsPercent = computePercent(pricedMonthlySavings, pricedCurrent);

  const pricedOnlyTotals: VerifiedPortfolioTotals = {
    workloadCount: pricedBreakdowns.length,
    currentMonthlyCost: pricedCurrent,
    costsAfterStage: {
      downgrade: pricedAfterDowngrade,
      caching: pricedAfterCaching,
      batch: pricedAfterBatch,
      routing: pricedAfterRouting,
      capacity: pricedFinal,
    },
    savingsByStage: {
      downgrade: pricedSavingsDowngrade,
      caching: pricedSavingsCaching,
      batch: pricedSavingsBatch,
      routing: pricedSavingsRouting,
      capacity: pricedSavingsCapacity,
    },
    finalMonthlyCost: pricedFinal,
    monthlySavings: pricedMonthlySavings,
    annualSavings: pricedAnnualSavings,
    savingsPercent: pricedSavingsPercent,
  };

  const pricedDisplay = toDisplayValues(pricedOnlyTotals);

  const allWarnings = breakdowns.flatMap((b) => b.warnings);
  if (!isComplete) {
    allWarnings.push(
      `Portfolio pricing is incomplete: ${unpricedWorkloadIds.length} workload(s) lack base pricing data (${unpricedWorkloadIds.join(", ")}). Complete portfolio totals and savings percentage are null; see pricedOnlyTotals for the calculable subset.`,
    );
  }
  if (isComplete && portfolioEstimateOnly) {
    allWarnings.push(
      `Savings are classified as "estimate" (not officially verified) because one or more active models lack direct official-page verification, have partial/conflicting/preview status, or include the 20% committed-capacity assumption.`,
    );
  }

  return {
    currency: "USD",
    pricingStatus: isComplete ? "complete" : "incomplete",
    pricingAvailability: portfolioPricingAvailability,
    sourceVerificationStatus: portfolioSourceVerification,
    estimateOnly: portfolioEstimateOnly,
    savingsClassification: portfolioSavingsClassification,
    unpricedWorkloadIds,
    currentMonthlyCost: isComplete ? pricedCurrent : null,
    costsAfterStage: isComplete
      ? {
          downgrade: pricedAfterDowngrade,
          caching: pricedAfterCaching,
          batch: pricedAfterBatch,
          routing: pricedAfterRouting,
          capacity: pricedFinal,
        }
      : {
          downgrade: null,
          caching: null,
          batch: null,
          routing: null,
          capacity: null,
        },
    savingsByStage: isComplete
      ? {
          downgrade: pricedSavingsDowngrade,
          caching: pricedSavingsCaching,
          batch: pricedSavingsBatch,
          routing: pricedSavingsRouting,
          capacity: pricedSavingsCapacity,
        }
      : {
          downgrade: null,
          caching: null,
          batch: null,
          routing: null,
          capacity: null,
        },
    finalMonthlyCost: isComplete ? pricedFinal : null,
    monthlySavings: isComplete ? pricedMonthlySavings : null,
    annualSavings: isComplete ? pricedAnnualSavings : null,
    savingsPercent: isComplete ? pricedSavingsPercent : null,
    pricedOnlyTotals,
    display: isComplete
      ? {
          ...pricedDisplay,
          pricedOnly: pricedDisplay,
        }
      : {
          currentMonthlyCost: null,
          costAfterDowngrade: null,
          costAfterCaching: null,
          costAfterBatch: null,
          costAfterRouting: null,
          finalMonthlyCost: null,
          savingsDowngrade: null,
          savingsCaching: null,
          savingsBatch: null,
          savingsRouting: null,
          savingsCapacity: null,
          monthlySavings: null,
          annualSavings: null,
          savingsPercent: null,
          pricedOnly: pricedDisplay,
        },
    config: {
      easyRequestPercent: resolved.easyRequestPercent,
      committedCapacityDiscountPercent: COMMITTED_CAPACITY_DISCOUNT_PERCENT,
      applyCommittedCapacity: resolved.applyCommittedCapacity,
      includeUnverifiedAndPreviewModels: resolved.includeUnverifiedAndPreviewModels,
    },
    workloads: breakdowns,
    warnings: Array.from(new Set(allWarnings)),
  };
}
