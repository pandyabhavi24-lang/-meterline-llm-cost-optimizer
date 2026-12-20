import type {
  ExecutionSegment,
  ModelPricing,
  RoutingSplitSummary,
  StageOutcome,
  Workload,
} from "@/lib/cost-engine/types";
import {
  allocateIntegerRequests,
  calculateSegmentCostScaled,
  clampNonNegative,
  compareCandidateModels,
  computePercent,
  fromScaled,
  isModelEligibleForWorkload,
  resolveModelRates,
  subDecimal,
} from "@/lib/pricing/models";

export interface RoutingStageOutput {
  segments: ExecutionSegment[];
  routingSplit: RoutingSplitSummary | null;
  outcome: StageOutcome;
}

/**
 * Builds an execution segment for a candidate routing model using its OWN verified
 * caching/batch capabilities (never blindly copying discounts from the hard model).
 * Automatically picks the cheaper of (cached sync) vs (batch) if stacking is disallowed.
 */
function buildRoutedSegment(
  label: "easy" | "hard",
  model: ModelPricing,
  requestShare: number,
  requestCount: number,
  workload: Workload,
): { segment: ExecutionSegment; longContextBatchUnavailable: boolean } {
  const rates = resolveModelRates(model, workload.averageInputTokens);
  const canCache =
    workload.repeatedInputPercent > 0 &&
    model.capabilities.promptCaching &&
    rates !== null &&
    rates.cachedInputPricePer1M !== null;
  const canBatch =
    workload.batchablePercent > 0 &&
    model.capabilities.batchProcessing &&
    rates !== null &&
    rates.batchInputPricePer1M !== null &&
    rates.batchOutputPricePer1M !== null;

  const baseSeg: ExecutionSegment = {
    label,
    model,
    requestShare,
    requestCount,
    cachedInputShare: canCache ? workload.repeatedInputPercent / 100 : 0,
    batchShare: 0,
    stackCacheOnBatch: false,
  };

  if (!canBatch) {
    return {
      segment: baseSeg,
      longContextBatchUnavailable: Boolean(
        workload.batchablePercent > 0 && rates?.longContextBatchUnavailable,
      ),
    };
  }

  const withBatch: ExecutionSegment = {
    ...baseSeg,
    batchShare: workload.batchablePercent / 100,
    stackCacheOnBatch: model.batchStacksWithCaching && model.batchAppliesToCachedReads,
  };

  const baseCost = calculateSegmentCostScaled(
    baseSeg,
    workload.averageInputTokens,
    workload.averageOutputTokens,
  );
  const batchCost = calculateSegmentCostScaled(
    withBatch,
    workload.averageInputTokens,
    workload.averageOutputTokens,
  );

  return {
    segment: batchCost < baseCost ? withBatch : baseSeg,
    longContextBatchUnavailable: false,
  };
}

/**
 * Formats a concise signed USD amount for stage attribution notes.
 */
function formatSignedUsd(amount: number): string {
  const abs = Math.abs(amount).toFixed(4).replace(/\.?0+$/, "");
  if (amount > 0) return `$${abs}`;
  if (amount < 0) return `-$${abs}`;
  return "$0";
}

/**
 * Stage D — Smart Routing.
 *
 * Splits requests into easy (`easyRequestPercent`) and hard (`100 - easyRequestPercent`)
 * subsets using deterministic integer allocation (`allocateIntegerRequests`), strictly
 * preserving `easyRequests + hardRequests === workload.monthlyRequests`.
 *
 * - Never routes `must_stay_frontier` workloads.
 * - Preserves the hard segment's exact Stage C caching/batch state.
 * - Computes savings strictly against Stage C (`costBefore`) to avoid double counting.
 * - Decomposes Stage D savings into pure `modelSwitchSavings` vs. `easyOptimizationDelta`
 *   (any newly enabled or lost cache/batch savings on the easy model).
 */
export function applySmartRouting(
  workload: Workload,
  segmentsAfterBatch: readonly ExecutionSegment[],
  hardModel: ModelPricing,
  costBefore: number,
  easyRequestPercent: number,
  catalog: readonly ModelPricing[],
  options?: { includeUnverifiedAndPreviewModels?: boolean },
): RoutingStageOutput {
  const warnings: string[] = [];

  if (workload.qualityRequirement === "must_stay_frontier") {
    return {
      segments: segmentsAfterBatch.map((s) => ({ ...s })),
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Skipped smart routing because quality requirement is "must_stay_frontier"; frontier-only workloads are never routed to cheaper models.`,
        warnings,
      },
    };
  }

  if (easyRequestPercent <= 0 || easyRequestPercent >= 100 || workload.monthlyRequests <= 0) {
    return {
      segments: segmentsAfterBatch.map((s) => ({ ...s })),
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason:
          workload.monthlyRequests <= 0
            ? "Skipped smart routing because monthly request count is 0."
            : `Skipped smart routing because configured easy request split (${easyRequestPercent}%) does not divide traffic between two models.`,
        warnings,
      },
    };
  }

  // Deterministic integer request allocation: easyRequests + hardRequests === monthlyRequests.
  const { easyRequests, hardRequests } = allocateIntegerRequests(
    workload.monthlyRequests,
    easyRequestPercent,
  );
  if (easyRequests <= 0) {
    return {
      segments: segmentsAfterBatch.map((s) => ({ ...s })),
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Skipped smart routing because ${easyRequestPercent}% of ${workload.monthlyRequests} request(s) allocates 0 easy requests under integer allocation.`,
        warnings,
      },
    };
  }

  const actualEasyShare = easyRequests / workload.monthlyRequests;
  const actualHardShare = hardRequests / workload.monthlyRequests;

  // Hard portion keeps the existing Stage C configuration scaled to `actualHardShare`.
  const currentPrimary = segmentsAfterBatch[0];
  if (!currentPrimary) {
    return {
      segments: [],
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped smart routing because no active execution segment exists.",
        warnings,
      },
    };
  }

  const hardSegment: ExecutionSegment = {
    ...currentPrimary,
    label: "hard",
    model: hardModel,
    requestShare: actualHardShare,
    requestCount: hardRequests,
  };
  const hardCostScaled = calculateSegmentCostScaled(
    hardSegment,
    workload.averageInputTokens,
    workload.averageOutputTokens,
  );

  // Find the cheapest eligible model for the easy portion using its own capabilities
  // and deterministic tie-breaking (never catalog order).
  // Excludes `preview` and `conflicting_sources` models unless explicitly opted in.
  const includeUnverifiedAndPreviewModels =
    options?.includeUnverifiedAndPreviewModels ?? false;
  const candidates = catalog.filter(
    (model) =>
      model.id !== hardModel.id &&
      isModelEligibleForWorkload(model, workload.taskType, workload.averageInputTokens, {
        includeUnverifiedAndPreviewModels,
      }),
  );

  const baselineEasySegment: ExecutionSegment = {
    ...currentPrimary,
    label: "easy",
    model: hardModel,
    requestShare: actualEasyShare,
    requestCount: easyRequests,
  };
  const baselineEasyCostScaled = calculateSegmentCostScaled(
    baselineEasySegment,
    workload.averageInputTokens,
    workload.averageOutputTokens,
  );

  let bestEasyCostScaled = baselineEasyCostScaled;
  let bestEasySegment = baselineEasySegment;
  let bestEasyLongCtxBatchUnavailable = false;

  for (const candidate of candidates) {
    const built = buildRoutedSegment(
      "easy",
      candidate,
      actualEasyShare,
      easyRequests,
      workload,
    );
    const candidateCostScaled = calculateSegmentCostScaled(
      built.segment,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    );

    if (
      compareCandidateModels(
        built.segment.model,
        candidateCostScaled,
        bestEasySegment.model,
        bestEasyCostScaled,
        workload,
      ) < 0
    ) {
      bestEasyCostScaled = candidateCostScaled;
      bestEasySegment = built.segment;
      bestEasyLongCtxBatchUnavailable = built.longContextBatchUnavailable;
    }
  }

  if (bestEasySegment.model.id === hardModel.id) {
    return {
      segments: segmentsAfterBatch.map((s) => ({ ...s })),
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Skipped smart routing because "${hardModel.id}" is already the cheapest eligible catalogued model for task "${workload.taskType}".`,
        warnings,
      },
    };
  }

  const easyCost = fromScaled(bestEasyCostScaled);
  const hardCost = fromScaled(hardCostScaled);
  const costAfter = fromScaled(bestEasyCostScaled + hardCostScaled);

  if (costAfter >= costBefore) {
    return {
      segments: segmentsAfterBatch.map((s) => ({ ...s })),
      routingSplit: null,
      outcome: {
        stage: "routing",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped smart routing because routing did not lower cost relative to the previous stage.",
        warnings,
      },
    };
  }

  // Attribution decomposition (no double counting — both parts sum to `savings`).
  // 1. Pure base-rate model-switch savings on the easy subset (unoptimized rates on both models).
  const hardBaseEasySeg: ExecutionSegment = {
    label: "easy",
    model: hardModel,
    requestShare: actualEasyShare,
    requestCount: easyRequests,
    cachedInputShare: 0,
    batchShare: 0,
    stackCacheOnBatch: false,
  };
  const easyBaseEasySeg: ExecutionSegment = {
    label: "easy",
    model: bestEasySegment.model,
    requestShare: actualEasyShare,
    requestCount: easyRequests,
    cachedInputShare: 0,
    batchShare: 0,
    stackCacheOnBatch: false,
  };
  const hardBaseEasyCost = fromScaled(
    calculateSegmentCostScaled(
      hardBaseEasySeg,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    ),
  );
  const easyBaseEasyCost = fromScaled(
    calculateSegmentCostScaled(
      easyBaseEasySeg,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    ),
  );

  // `baselineEasyCost - easyCost === (hardBaseEasy - easyBaseEasy) + ((easyBaseEasy - easyCost) - (hardBaseEasy - baselineEasyCost))`
  // Actually simpler and exact:
  //   modelSwitchSavings = (hard base cost on easy slice) - (easy base cost on easy slice)
  //   Wait: if hardModel already got cache/batch discounts in Stage B/C, those discounts
  //   must NOT be double-counted! Measure `modelSwitchSavings` using the hard model's Stage C
  //   effective unit ratio vs. the easy model's cost, OR even cleaner:
  //   - `hardModelBaseEasyCost = unoptimized hardModel cost on easyRequests`
  //   - `baselineEasyCost = Stage C hardModel cost on easyRequests`
  //   - `hardDiscountsOnEasy = hardBaseEasyCost - baselineEasyCost` (already counted in B/C!)
  //   - `easyDiscountsOnEasy = easyBaseEasyCost - easyCost` (easy model's own cache/batch discounts)
  //   - `easyOptimizationDelta = easyDiscountsOnEasy - hardDiscountsOnEasy` (net gained/lost!)
  //   - `modelSwitchSavings = hardBaseEasyCost - easyBaseEasyCost`
  //   Check sum:
  //     modelSwitchSavings + easyOptimizationDelta
  //     = (hardBase - easyBase) + (easyBase - easyCost) - (hardBase - baselineEasy)
  //     = baselineEasy - easyCost === Stage D incremental savings!
  const savings = clampNonNegative(subDecimal(costBefore, costAfter));
  const hardDiscountsOnEasy = subDecimal(hardBaseEasyCost, fromScaled(baselineEasyCostScaled));
  const easyDiscountsOnEasy = subDecimal(easyBaseEasyCost, easyCost);
  const modelSwitchSavings = subDecimal(hardBaseEasyCost, easyBaseEasyCost);
  const easyOptimizationDelta = subDecimal(easyDiscountsOnEasy, hardDiscountsOnEasy);

  const attributionNote =
    easyOptimizationDelta === 0
      ? `All ${formatSignedUsd(savings)} saved came from switching ${easyRequests.toLocaleString("en-US")} easy requests to "${bestEasySegment.model.id}" (no net change in cache/batch discounts vs. "${hardModel.id}").`
      : easyOptimizationDelta > 0
        ? `Base-rate model switch contributed ${formatSignedUsd(modelSwitchSavings)} and net extra cache/batch savings on "${bestEasySegment.model.id}" contributed ${formatSignedUsd(easyOptimizationDelta)} (measured incrementally against Stage C so earlier discounts are never double-counted).`
        : `Base-rate model switch contributed ${formatSignedUsd(modelSwitchSavings)}, offset by ${formatSignedUsd(easyOptimizationDelta)} from lower/unavailable cache or batch discounts on "${bestEasySegment.model.id}" compared to "${hardModel.id}" at Stage C.`;

  if (bestEasySegment.model.sourceVerificationStatus !== "officially_verified") {
    warnings.push(
      `Smart routing easy-tier model "${bestEasySegment.model.id}" has sourceVerificationStatus="${bestEasySegment.model.sourceVerificationStatus}" — treat routing savings as an estimate pending direct official-page verification.`,
    );
  }
  if (bestEasySegment.model.evidenceStatus === "provisional") {
    warnings.push(
      `Smart routing easy-tier model "${bestEasySegment.model.id}" has Provisional benchmark status per MODEL_TIERS.md; validate routing accuracy before production use.`,
    );
  }
  if (bestEasySegment.model.lifecycleStatus === "preview") {
    warnings.push(
      `Smart routing easy-tier model "${bestEasySegment.model.id}" is in Preview status (not GA production).`,
    );
  }
  if (bestEasySegment.model.hostedByThirdParty) {
    warnings.push(
      `Smart routing easy-tier model "${bestEasySegment.model.id}" is developed by ${bestEasySegment.model.developer} and hosted on ${bestEasySegment.model.provider}.`,
    );
  }
  if (bestEasySegment.cachedInputShare > 0 && bestEasySegment.model.hasSeparateCacheWriteFee) {
    warnings.push(
      `Cache write limitation for routed model "${bestEasySegment.model.id}": ${bestEasySegment.model.cacheWriteNote ?? "Explicit cache write fees apply."}`,
    );
  }
  if (bestEasySegment.model.effectiveUntil) {
    warnings.push(
      `Pricing for routed model "${bestEasySegment.model.id}" is scheduled to change after ${bestEasySegment.model.effectiveUntil}; future rates are not applied prematurely.`,
    );
  }
  if (bestEasyLongCtxBatchUnavailable) {
    warnings.push(
      `Long-context batch pricing is unavailable for routed easy-tier model "${bestEasySegment.model.id}"; batch discounts were not assumed at this prompt length.`,
    );
  }

  const actualEasyPercent = computePercent(easyRequests, workload.monthlyRequests);
  const actualHardPercent = subDecimal(100, actualEasyPercent);

  return {
    segments: [bestEasySegment, hardSegment],
    routingSplit: {
      easyModelId: bestEasySegment.model.id,
      hardModelId: hardModel.id,
      easyRequestPercent: actualEasyPercent,
      hardRequestPercent: actualHardPercent,
      easyRequests,
      hardRequests,
      easyCost,
      hardCost,
      modelSwitchSavings,
      easyOptimizationDelta,
      attributionNote,
    },
    outcome: {
      stage: "routing",
      applied: true,
      costBefore,
      costAfter,
      savings,
      reason: `Routed ${easyRequests.toLocaleString("en-US")} easy requests (${easyRequestPercent}% configured split) to "${bestEasySegment.model.id}" and kept ${hardRequests.toLocaleString("en-US")} hard requests on "${hardModel.id}". Total requests preserved (${easyRequests + hardRequests}). ${attributionNote}`,
      warnings,
    },
  };
}
