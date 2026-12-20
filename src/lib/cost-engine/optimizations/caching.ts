import type {
  ExecutionSegment,
  StageOutcome,
  Workload,
} from "@/lib/cost-engine/types";
import {
  calculateSegmentCostScaled,
  calculateSegmentsTotalCost,
  clampNonNegative,
  resolveModelRates,
  subDecimal,
} from "@/lib/pricing/models";

export interface CachingStageOutput {
  segments: ExecutionSegment[];
  outcome: StageOutcome;
}

/**
 * Stage B — Prompt Caching.
 *
 * Applies verified cached input read rates strictly to the repeated input prefix portion.
 * Evaluated per segment so one unhelpful model cannot block savings on another.
 * Never discounts output tokens and never assumes an unverified cache rate.
 * Documents cache write / storage fee limitations when present.
 */
export function applyPromptCaching(
  workload: Workload,
  segments: readonly ExecutionSegment[],
  costBefore: number,
): CachingStageOutput {
  const warnings: string[] = [];

  if (workload.repeatedInputPercent <= 0) {
    return {
      segments: segments.map((s) => ({ ...s })),
      outcome: {
        stage: "caching",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped prompt caching because repeated input percentage is 0%.",
        warnings,
      },
    };
  }

  const repeatedShare = workload.repeatedInputPercent / 100;
  let anyApplied = false;
  const skippedReasons: string[] = [];

  const candidateSegments: ExecutionSegment[] = segments.map((segment) => {
    const rates = resolveModelRates(segment.model, workload.averageInputTokens);
    const hasVerifiedCacheRead =
      segment.model.capabilities.promptCaching &&
      rates !== null &&
      rates.cachedInputPricePer1M !== null;

    if (!hasVerifiedCacheRead) {
      skippedReasons.push(`${segment.model.id} (caching unavailable or unverified)`);
      warnings.push(
        `Prompt caching unavailable or unverified for "${segment.model.id}"; caching was skipped for this model.`,
      );
      return { ...segment };
    }

    const currentSegCost = calculateSegmentCostScaled(
      segment,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    );
    const proposedSegment: ExecutionSegment = {
      ...segment,
      cachedInputShare: repeatedShare,
    };
    const proposedSegCost = calculateSegmentCostScaled(
      proposedSegment,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    );

    if (proposedSegCost >= currentSegCost) {
      skippedReasons.push(`${segment.model.id} (cached input rate does not reduce cost)`);
      return { ...segment };
    }

    anyApplied = true;
    if (segment.model.hasSeparateCacheWriteFee) {
      warnings.push(
        `Cache write limitation for "${segment.model.id}": ${segment.model.cacheWriteNote ?? "Explicit cache write fees apply and are not modeled from repeated input percentage alone."}`,
      );
    }

    return proposedSegment;
  });

  if (!anyApplied) {
    return {
      segments: segments.map((s) => ({ ...s })),
      outcome: {
        stage: "caching",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Skipped prompt caching: ${skippedReasons.join("; ")}.`,
        warnings,
      },
    };
  }

  const costAfter = calculateSegmentsTotalCost(
    candidateSegments,
    workload.averageInputTokens,
    workload.averageOutputTokens,
  );

  if (costAfter >= costBefore) {
    return {
      segments: segments.map((s) => ({ ...s })),
      outcome: {
        stage: "caching",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped prompt caching because catalogued cached input pricing does not reduce total cost.",
        warnings,
      },
    };
  }

  const savings = clampNonNegative(subDecimal(costBefore, costAfter));
  const appliedModels = candidateSegments
    .filter((s) => s.cachedInputShare > 0)
    .map((s) => s.model.id);

  return {
    segments: candidateSegments,
    outcome: {
      stage: "caching",
      applied: true,
      costBefore,
      costAfter,
      savings,
      reason: `Applied catalogued cached input read rates to ${workload.repeatedInputPercent}% repeated input tokens on: ${appliedModels.join(", ")}. Output tokens were not discounted.`,
      warnings,
    },
  };
}
