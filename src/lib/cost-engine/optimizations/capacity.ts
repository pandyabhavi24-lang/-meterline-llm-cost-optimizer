import type { StageOutcome } from "@/lib/cost-engine/types";
import { clampNonNegative, mulDecimal, subDecimal } from "@/lib/pricing/models";

/** Assignment assumption: flat 20% Meterline committed-capacity discount. */
export const COMMITTED_CAPACITY_DISCOUNT_PERCENT = 20;

export interface CapacityStageOutput {
  costAfter: number;
  outcome: StageOutcome;
}

/**
 * Stage E — Meterline Committed Capacity (20% Assignment Assumption).
 *
 * Applies the flat 20% discount exactly once to the remaining optimized spend after
 * Stages A–D. Never applied to the original spend and never labeled as a verified provider rate.
 */
export function applyCommittedCapacity(
  costBefore: number,
  enabled: boolean,
): CapacityStageOutput {
  if (!enabled) {
    return {
      costAfter: costBefore,
      outcome: {
        stage: "capacity",
        applied: false,
        costBefore,
        costAfter: costBefore,
        savings: 0,
        reason: "Meterline 20% committed-capacity assumption was disabled for this calculation.",
        warnings: [],
        isAssumption: true,
      },
    };
  }

  if (costBefore <= 0) {
    return {
      costAfter: 0,
      outcome: {
        stage: "capacity",
        applied: false,
        costBefore: 0,
        costAfter: 0,
        savings: 0,
        reason: "Skipped committed-capacity discount because remaining spend is $0.00.",
        warnings: [],
        isAssumption: true,
      },
    };
  }

  const savings = clampNonNegative(
    mulDecimal(costBefore, COMMITTED_CAPACITY_DISCOUNT_PERCENT / 100),
  );
  const costAfter = clampNonNegative(subDecimal(costBefore, savings));

  return {
    costAfter,
    outcome: {
      stage: "capacity",
      applied: true,
      costBefore,
      costAfter,
      savings,
      reason: `Applied flat ${COMMITTED_CAPACITY_DISCOUNT_PERCENT}% Meterline committed-capacity discount to remaining optimized spend. Assignment assumption — not a verified provider discount.`,
      warnings: [
        "Committed-capacity discount (20%) is a Meterline assignment assumption, not a verified public provider discount.",
      ],
      isAssumption: true,
    },
  };
}
