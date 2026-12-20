import type {
  ExecutionSegment,
  ModelPricing,
  QualityRequirement,
  QualityTier,
  StageOutcome,
  Workload,
} from "@/lib/cost-engine/types";
import {
  calculateBaseCost,
  clampNonNegative,
  compareCandidateModels,
  isModelEligibleForWorkload,
  subDecimal,
} from "@/lib/pricing/models";

const ALLOWED_TIERS: Record<Exclude<QualityRequirement, "must_stay_frontier">, readonly QualityTier[]> = {
  good_enough: ["frontier", "mid"],
  cheapest_that_works: ["frontier", "mid", "economical"],
};

export interface DowngradeStageOutput {
  segments: ExecutionSegment[];
  selectedModel: ModelPricing;
  outcome: StageOutcome;
}

/**
 * Stage A — Model Downgrade.
 *
 * Selects the cheapest eligible model supporting the workload's task, context window,
 * and quality requirement using a deterministic tie-break rule (never catalog order).
 * Excludes `preview` and `conflicting_sources` models unless explicitly opted in.
 * Never downgrades workloads marked `must_stay_frontier`.
 */
export function applyModelDowngrade(
  workload: Workload,
  currentModel: ModelPricing,
  costBefore: number,
  costBeforeScaled: bigint,
  catalog: readonly ModelPricing[],
  options?: { includeUnverifiedAndPreviewModels?: boolean },
): DowngradeStageOutput {
  const warnings: string[] = [];

  const initialSegment: ExecutionSegment = {
    label: "primary",
    model: currentModel,
    requestShare: 1,
    requestCount: workload.monthlyRequests,
    cachedInputShare: 0,
    batchShare: 0,
    stackCacheOnBatch: false,
  };

  if (workload.qualityRequirement === "must_stay_frontier") {
    return {
      segments: [initialSegment],
      selectedModel: currentModel,
      outcome: {
        stage: "downgrade",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Retained "${currentModel.id}" because quality requirement is "must_stay_frontier".`,
        warnings,
      },
    };
  }

  const includeUnverifiedAndPreviewModels =
    options?.includeUnverifiedAndPreviewModels ?? false;
  const allowedTiers = ALLOWED_TIERS[workload.qualityRequirement];
  const candidates = catalog.filter(
    (model) =>
      model.id !== currentModel.id &&
      allowedTiers.includes(model.qualityTier) &&
      isModelEligibleForWorkload(model, workload.taskType, workload.averageInputTokens, {
        includeUnverifiedAndPreviewModels,
      }),
  );

  let bestModel = currentModel;
  let bestCost = costBefore;
  let bestCostScaled = costBeforeScaled;

  for (const candidate of candidates) {
    const candidateCost = calculateBaseCost(candidate, workload);
    if (!candidateCost) {
      continue;
    }
    if (
      compareCandidateModels(
        candidate,
        candidateCost.totalCostScaled,
        bestModel,
        bestCostScaled,
        workload,
      ) < 0
    ) {
      bestCost = candidateCost.totalCost;
      bestCostScaled = candidateCost.totalCostScaled;
      bestModel = candidate;
    }
  }

  if (bestModel.id === currentModel.id || bestCost >= costBefore) {
    // Emit a tie-break note only if an alternative model had the exact same cost.
    const samePricePeer = candidates.find((candidate) => {
      const candidateCost = calculateBaseCost(candidate, workload);
      return candidateCost !== null && candidateCost.totalCostScaled === costBeforeScaled;
    });
    const reason = samePricePeer
      ? `Retained "${currentModel.id}" because no strictly cheaper eligible catalogued model exists (tied on base cost with "${samePricePeer.id}"; deterministic tie-breaker kept "${currentModel.id}").`
      : `Retained "${currentModel.id}" because no cheaper eligible catalogued model satisfies task "${workload.taskType}" and quality "${workload.qualityRequirement}".`;

    return {
      segments: [initialSegment],
      selectedModel: currentModel,
      outcome: {
        stage: "downgrade",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason,
        warnings,
      },
    };
  }

  if (bestModel.sourceVerificationStatus !== "officially_verified") {
    warnings.push(
      `Recommended model "${bestModel.id}" has sourceVerificationStatus="${bestModel.sourceVerificationStatus}" — treat projected savings as an estimate pending direct official-page verification.`,
    );
  }
  if (bestModel.evidenceStatus === "provisional") {
    warnings.push(
      `Recommended model "${bestModel.id}" has Provisional benchmark status per MODEL_TIERS.md; validate on workload-specific evals before production rollout.`,
    );
  }
  if (bestModel.lifecycleStatus === "preview") {
    warnings.push(
      `Recommended model "${bestModel.id}" is in Preview status (not GA production).`,
    );
  }
  if (bestModel.hostedByThirdParty) {
    warnings.push(
      `Recommended model "${bestModel.id}" is a third-party open-weight model developed by ${bestModel.developer} and hosted on ${bestModel.provider}.`,
    );
  }
  if (bestModel.provider === "deepseek") {
    warnings.push(
      `Model "${bestModel.id}" uses conservative Peak rates; Off-Peak UTC windows are 50% lower.`,
    );
  }
  if (bestModel.effectiveUntil) {
    warnings.push(
      `Pricing for "${bestModel.id}" is scheduled to change after ${bestModel.effectiveUntil}; future rates are not applied prematurely.`,
    );
  }

  const savings = clampNonNegative(subDecimal(costBefore, bestCost));

  return {
    segments: [
      {
        label: "primary",
        model: bestModel,
        requestShare: 1,
        requestCount: workload.monthlyRequests,
        cachedInputShare: 0,
        batchShare: 0,
        stackCacheOnBatch: false,
      },
    ],
    selectedModel: bestModel,
    outcome: {
      stage: "downgrade",
      applied: true,
      costBefore,
      costAfter: bestCost,
      savings,
      reason: `Downgraded from "${currentModel.id}" to "${bestModel.id}" (${bestModel.qualityTier} tier), the cheapest eligible model supporting "${workload.taskType}" under "${workload.qualityRequirement}"${bestModel.sourceVerificationStatus === "officially_verified" ? "" : " (estimate only — rates not directly confirmed on official source page)"} (ties broken by source verification, lifecycle, benchmark evidence, preserved optimizations, first-party hosting, then model ID).`,
      warnings,
    },
  };
}
