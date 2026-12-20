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

export interface BatchStageOutput {
  segments: ExecutionSegment[];
  outcome: StageOutcome;
}

/**
 * Stage C — Batch Processing.
 *
 * Applies verified 24-hour batch input/output rates strictly to the batch-eligible request
 * portion. Uses only explicitly verified long-context batch rates (never derived from a
 * standard-context discount percentage). Honors provider non-stacking rules.
 */
export function applyBatchProcessing(
  workload: Workload,
  segments: readonly ExecutionSegment[],
  costBefore: number,
): BatchStageOutput {
  const warnings: string[] = [];

  if (workload.batchablePercent <= 0) {
    return {
      segments: segments.map((s) => ({ ...s })),
      outcome: {
        stage: "batch",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped batch processing because 0% of requests can wait 24 hours.",
        warnings,
      },
    };
  }

  const batchShare = workload.batchablePercent / 100;
  let anyApplied = false;
  let replacedCachedReadsOnBatch = false;
  const skippedReasons: string[] = [];

  const candidateSegments: ExecutionSegment[] = segments.map((segment) => {
    const rates = resolveModelRates(segment.model, workload.averageInputTokens);
    const hasVerifiedBatch =
      segment.model.capabilities.batchProcessing &&
      rates !== null &&
      rates.batchInputPricePer1M !== null &&
      rates.batchOutputPricePer1M !== null;

    if (!hasVerifiedBatch) {
      if (rates?.longContextBatchUnavailable) {
        skippedReasons.push(`${segment.model.id} (long-context batch pricing unavailable)`);
        warnings.push(
          `Long-context batch pricing is unavailable for "${segment.model.id}" above its ${segment.model.longContextThresholdTokens?.toLocaleString("en-US") ?? "context"} token threshold; batch optimization was skipped rather than assuming the standard-context discount applies.`,
        );
      } else {
        skippedReasons.push(`${segment.model.id} (batch unavailable or unverified)`);
        warnings.push(
          `Batch processing unavailable or unverified for "${segment.model.id}"; batch optimization was skipped for this model.`,
        );
      }
      return { ...segment };
    }

    const canStackOnCached =
      segment.model.batchStacksWithCaching && segment.model.batchAppliesToCachedReads;

    if (segment.cachedInputShare > 0 && !canStackOnCached) {
      warnings.push(
        segment.model.batchStacksWithCaching
          ? `Conservative batch modeling for "${segment.model.id}": batch discount was not stacked on top of cached read rates because cache+batch stacking is not explicitly confirmed in PRICING_SOURCES.md.`
          : `Provider rule for "${segment.model.id}": batch API cannot be stacked with prompt caching; batch rates are applied only when cheaper than the cached synchronous rate.`,
      );
    }

    const currentSegCost = calculateSegmentCostScaled(
      segment,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    );

    const proposedSegment: ExecutionSegment = {
      ...segment,
      batchShare,
      stackCacheOnBatch: canStackOnCached,
    };

    const proposedSegCost = calculateSegmentCostScaled(
      proposedSegment,
      workload.averageInputTokens,
      workload.averageOutputTokens,
    );

    // Prevent cost regressions when caching already beats non-stackable batch input rates.
    if (proposedSegCost >= currentSegCost) {
      skippedReasons.push(`${segment.model.id} (batch would not beat current cached rate)`);
      return { ...segment };
    }

    if (segment.cachedInputShare > 0 && !canStackOnCached) {
      replacedCachedReadsOnBatch = true;
    }

    anyApplied = true;
    return proposedSegment;
  });

  if (!anyApplied) {
    return {
      segments: segments.map((s) => ({ ...s })),
      outcome: {
        stage: "batch",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: `Skipped batch processing: ${skippedReasons.join("; ")}.`,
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
        stage: "batch",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Skipped batch processing because it did not reduce total cost relative to the previous stage.",
        warnings,
      },
    };
  }

  const savings = clampNonNegative(subDecimal(costBefore, costAfter));
  const appliedModels = candidateSegments
    .filter((s) => s.batchShare > 0)
    .map((s) => s.model.id);

  const stackingNote = replacedCachedReadsOnBatch
    ? " On the batch portion, flat catalogued batch rates replaced cached read pricing conservatively (cache+batch stacking not assumed)."
    : "";

  return {
    segments: candidateSegments,
    outcome: {
      stage: "batch",
      applied: true,
      costBefore,
      costAfter,
      savings,
      reason: `Applied catalogued batch pricing to ${workload.batchablePercent}% of requests on: ${appliedModels.join(", ")}. Remaining synchronous requests stayed at their existing rates.${stackingNote}`,
      warnings,
    },
  };
}
