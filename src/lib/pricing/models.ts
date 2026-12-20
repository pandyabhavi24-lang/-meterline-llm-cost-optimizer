import type {
  ExecutionSegment,
  ModelPricing,
  PricingAvailability,
  ResolvedModelRates,
  SourceVerificationStatus,
  TaskType,
  Workload,
} from "@/lib/cost-engine/types";
import { MODEL_CATALOG } from "@/lib/pricing/pricing-data";

/** Fixed-point decimal scale (10^-12 USD = 1 picodollar) to prevent float drift. */
const DECIMAL_PLACES = 12;
const SCALE = BigInt(10 ** DECIMAL_PLACES);
const TOKENS_PER_MILLION = BigInt(1_000_000);
const CENT_DIVISOR = BigInt(10 ** (DECIMAL_PLACES - 2));
const HUNDRED = BigInt(100);
/**
 * Tolerance (10^-9 requests) used only when flooring repeating decimal allocations
 * such as `3 * (100 / 3) / 100 = 0.999999999999` so exact integer splits stay accurate
 * without turning `0.7` into `1`.
 */
const FLOOR_SNAP_EPSILON = BigInt(1_000);

/**
 * Converts a finite JavaScript number to a BigInt scaled by 10^12 without binary float drift.
 * Handles standard decimal strings and scientific notation (e.g., `1e-7`).
 */
export function toScaled(value: number): bigint {
  if (!Number.isFinite(value)) {
    throw new Error(`Expected finite number for decimal calculation, got: ${value}`);
  }
  const normalized = value.toFixed(DECIMAL_PLACES);
  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole = "0", frac = ""] = unsigned.split(".");
  const paddedFrac = frac.padEnd(DECIMAL_PLACES, "0").slice(0, DECIMAL_PLACES);
  const result = BigInt(whole) * SCALE + BigInt(paddedFrac);
  return negative ? -result : result;
}

/** Converts a 10^12-scaled BigInt back to a JavaScript number with exact decimal digits. */
export function fromScaled(value: bigint): number {
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(DECIMAL_PLACES, "0");
  const num = Number(`${negative ? "-" : ""}${whole}.${frac}`);
  return Object.is(num, -0) ? 0 : num;
}

/** Divides two BigInts with round-half-away-from-zero semantics. */
function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < BigInt(0) !== denominator < BigInt(0);
  const absNum = numerator < BigInt(0) ? -numerator : numerator;
  const absDen = denominator < BigInt(0) ? -denominator : denominator;
  const half = absDen / BigInt(2);
  const quotient = (absNum + half) / absDen;
  return negative ? -quotient : quotient;
}

/** Multiplies two scaled values and returns a scaled result (`(a * b) / SCALE`). */
export function mulScaled(a: bigint, b: bigint): bigint {
  return divRoundHalfUp(a * b, SCALE);
}

/**
 * Exact decimal-safe token cost calculation from already-scaled BigInt operands:
 * `(reqS * tokS * priceS) / (1,000,000 * SCALE^2)`.
 * Keeps intermediate splits in pure BigInt without float round-tripping.
 */
function calculateTokenCostFromScaled(
  reqS: bigint,
  tokS: bigint,
  priceS: bigint,
): bigint {
  if (reqS === BigInt(0) || tokS === BigInt(0) || priceS === BigInt(0)) {
    return BigInt(0);
  }
  return divRoundHalfUp(reqS * tokS * priceS, TOKENS_PER_MILLION * SCALE * SCALE);
}

/**
 * Exact decimal-safe token cost calculation:
 * `(requests * tokensPerRequest * pricePer1M) / 1,000,000`.
 * Returns a 10^12-scaled BigInt (picodollars).
 */
export function calculateTokenCostScaled(
  requests: number,
  tokensPerRequest: number,
  pricePer1M: number,
): bigint {
  if (requests === 0 || tokensPerRequest === 0 || pricePer1M === 0) {
    return BigInt(0);
  }
  return calculateTokenCostFromScaled(
    toScaled(requests),
    toScaled(tokensPerRequest),
    toScaled(pricePer1M),
  );
}

/**
 * Deterministic integer allocation for Smart Routing easy/hard request splits.
 *
 * Rules:
 * - `easyPercent <= 0` or `totalRequests <= 0` -> `easy = 0`, `hard = totalRequests`.
 * - `easyPercent >= 100` -> `easy = totalRequests`, `hard = 0`.
 * - Otherwise allocates `floor((totalRequests * easyPercent) / 100 + 10^-9)`,
 *   clamped to `[0, totalRequests]`, and assigns the remainder to `hardRequests`.
 *   The `10^-9` snap resolves repeating decimal truncation (e.g., `3 * (100/3) / 100`
 *   yields `easy = 1, hard = 2`) without rounding non-integers like `0.7` up to `1`.
 * - Always satisfies `easyRequests + hardRequests === totalRequests` with non-negative integers.
 */
export function allocateIntegerRequests(
  totalRequests: number,
  easyPercent: number,
): { easyRequests: number; hardRequests: number } {
  if (totalRequests <= 0 || easyPercent <= 0) {
    return { easyRequests: 0, hardRequests: Math.max(0, totalRequests) };
  }
  if (easyPercent >= 100) {
    return { easyRequests: totalRequests, hardRequests: 0 };
  }

  const totalBig = BigInt(totalRequests);
  const percentS = toScaled(easyPercent);
  const rawEasyScaled = divRoundHalfUp(totalBig * percentS, HUNDRED);
  const floored = Number((rawEasyScaled + FLOOR_SNAP_EPSILON) / SCALE);
  const easyRequests = Math.min(totalRequests, Math.max(0, floored));

  return {
    easyRequests,
    hardRequests: totalRequests - easyRequests,
  };
}

/** Rounds a monetary amount to 2 decimal places strictly for display (half-up). */
export function roundUsd(amount: number): number {
  const scaled = toScaled(amount);
  const cents = divRoundHalfUp(scaled, CENT_DIVISOR);
  return Number(cents) / 100;
}

/** Computes a percentage safely (returns 0 when denominator is 0). */
export function computePercent(part: number, whole: number): number {
  if (whole <= 0) {
    return 0;
  }
  const partS = toScaled(part);
  const wholeS = toScaled(whole);
  const ratioScaled = divRoundHalfUp(partS * HUNDRED * SCALE, wholeS);
  return fromScaled(ratioScaled);
}

/** Ensures monetary results are never negative (clamps `-0` and tiny negatives to `0`). */
export function clampNonNegative(amount: number): number {
  return amount <= 0 ? 0 : amount;
}

/** Subtracts two numbers using decimal-safe BigInt arithmetic. */
export function subDecimal(a: number, b: number): number {
  return fromScaled(toScaled(a) - toScaled(b));
}

/** Adds an array of numbers using decimal-safe BigInt arithmetic. */
export function sumDecimal(values: readonly number[]): number {
  let total = BigInt(0);
  for (const value of values) {
    total += toScaled(value);
  }
  return fromScaled(total);
}

/** Multiplies two numbers using decimal-safe BigInt arithmetic. */
export function mulDecimal(a: number, b: number): number {
  return fromScaled(mulScaled(toScaled(a), toScaled(b)));
}

/** Looks up a model by exact ID in the provided catalog (defaults to `MODEL_CATALOG`). */
export function findModelById(
  modelId: string,
  catalog: readonly ModelPricing[] = MODEL_CATALOG,
): ModelPricing | undefined {
  return catalog.find((model) => model.id === modelId);
}

/**
 * Checks whether a model has enough numeric base input/output rate data to calculate a cost.
 * Independent of whether those rates are `officially_verified`.
 */
export function hasCalculableBasePricing(
  model: ModelPricing,
): model is ModelPricing & { inputPricePer1M: number; outputPricePer1M: number } {
  return (
    model.pricingAvailability !== "missing" &&
    model.inputPricePer1M !== null &&
    model.outputPricePer1M !== null
  );
}

/**
 * Checks whether a model is eligible for automatic downgrade/routing recommendations.
 * Excludes `preview` and `conflicting_sources` models by default unless
 * `includeUnverifiedAndPreviewModels` is explicitly enabled for estimate-only runs.
 */
export function isModelEligibleForWorkload(
  model: ModelPricing,
  taskType: TaskType,
  averageInputTokens: number,
  options?: { includeUnverifiedAndPreviewModels?: boolean },
): boolean {
  const allowPreviewOrConflicting =
    options?.includeUnverifiedAndPreviewModels ?? false;

  if (!allowPreviewOrConflicting) {
    if (model.lifecycleStatus === "preview") {
      return false;
    }
    if (model.sourceVerificationStatus === "conflicting_sources") {
      return false;
    }
  }

  return (
    hasCalculableBasePricing(model) &&
    model.supportedTasks.includes(taskType) &&
    averageInputTokens <= model.contextWindowTokens
  );
}

const VERIFICATION_SEVERITY: Record<SourceVerificationStatus, number> = {
  officially_verified: 0,
  search_summary_only: 1,
  unverified: 2,
  conflicting_sources: 3,
};

/** Returns the worst (least verified) source-verification status from a list. */
export function combineSourceVerificationStatus(
  statuses: readonly SourceVerificationStatus[],
): SourceVerificationStatus {
  if (statuses.length === 0) {
    return "unverified";
  }
  let worst: SourceVerificationStatus = "officially_verified";
  for (const status of statuses) {
    if (VERIFICATION_SEVERITY[status] > VERIFICATION_SEVERITY[worst]) {
      worst = status;
    }
  }
  return worst;
}

const AVAILABILITY_SEVERITY: Record<PricingAvailability, number> = {
  available: 0,
  partial: 1,
  missing: 2,
};

/** Returns the least complete pricing availability from a list. */
export function combinePricingAvailability(
  availabilities: readonly PricingAvailability[],
): PricingAvailability {
  if (availabilities.length === 0) {
    return "missing";
  }
  let worst: PricingAvailability = "available";
  for (const availability of availabilities) {
    if (AVAILABILITY_SEVERITY[availability] > AVAILABILITY_SEVERITY[worst]) {
      worst = availability;
    }
  }
  return worst;
}

/**
 * Resolves effective per-1M rates for a model given prompt length.
 * Automatically applies documented long-context cliff rates when exceeded.
 *
 * Long-context batch rates are used ONLY when explicitly verified in
 * `longContextBatchInputPricePer1M` and `longContextBatchOutputPricePer1M`;
 * they are never silently derived from `batchDiscountPercent`.
 */
export function resolveModelRates(
  model: ModelPricing,
  averageInputTokens: number,
): ResolvedModelRates | null {
  if (!hasCalculableBasePricing(model)) {
    return null;
  }

  const exceedsThreshold =
    model.longContextThresholdTokens !== undefined &&
    averageInputTokens > model.longContextThresholdTokens;

  if (
    exceedsThreshold &&
    model.longContextInputPricePer1M !== undefined &&
    model.longContextOutputPricePer1M !== undefined
  ) {
    const longCached =
      model.capabilities.promptCaching && model.cachedInputPricePer1M !== null
        ? (model.longContextCachedInputPricePer1M ?? null)
        : null;

    const explicitLongBatchIn = model.longContextBatchInputPricePer1M ?? null;
    const explicitLongBatchOut = model.longContextBatchOutputPricePer1M ?? null;
    const hasExplicitLongBatch =
      model.capabilities.batchProcessing &&
      explicitLongBatchIn !== null &&
      explicitLongBatchOut !== null;

    return {
      inputPricePer1M: model.longContextInputPricePer1M,
      outputPricePer1M: model.longContextOutputPricePer1M,
      cachedInputPricePer1M: longCached,
      batchInputPricePer1M: hasExplicitLongBatch ? explicitLongBatchIn : null,
      batchOutputPricePer1M: hasExplicitLongBatch ? explicitLongBatchOut : null,
      longContextApplied: true,
      longContextBatchUnavailable: model.capabilities.batchProcessing && !hasExplicitLongBatch,
    };
  }

  return {
    inputPricePer1M: model.inputPricePer1M,
    outputPricePer1M: model.outputPricePer1M,
    cachedInputPricePer1M:
      model.capabilities.promptCaching ? model.cachedInputPricePer1M : null,
    batchInputPricePer1M:
      model.capabilities.batchProcessing ? model.batchInputPricePer1M : null,
    batchOutputPricePer1M:
      model.capabilities.batchProcessing ? model.batchOutputPricePer1M : null,
    longContextApplied: false,
    longContextBatchUnavailable: false,
  };
}

/**
 * Computes a deterministic preference score for breaking exact price ties.
 * Higher score wins:
 * 1. Officially verified source over search-summary/unverified/conflicting.
 * 2. Production lifecycle over preview.
 * 3. Evidence-backed benchmark status over provisional.
 * 4. Preserves optimizations requested by the workload (caching, batch, stacking).
 * 5. First-party endpoint over third-party hosted open-weight endpoint.
 */
function modelTieBreakScore(model: ModelPricing, workload: Workload): number {
  let score = 0;
  if (model.sourceVerificationStatus === "officially_verified") score += 32;
  if (model.lifecycleStatus === "production") score += 16;
  if (model.evidenceStatus === "evidence_backed") score += 8;
  if (
    workload.repeatedInputPercent > 0 &&
    workload.batchablePercent > 0 &&
    model.batchStacksWithCaching &&
    model.batchAppliesToCachedReads
  ) {
    score += 4;
  }
  if (workload.repeatedInputPercent > 0 && model.capabilities.promptCaching) score += 2;
  if (workload.batchablePercent > 0 && model.capabilities.batchProcessing) score += 2;
  if (!model.hostedByThirdParty) score += 1;
  return score;
}

/**
 * Deterministic model comparator independent of catalog array order.
 * Returns `< 0` if `candidate` should be preferred over `currentBest`.
 */
export function compareCandidateModels(
  candidate: ModelPricing,
  candidateCostScaled: bigint,
  currentBest: ModelPricing,
  currentBestCostScaled: bigint,
  workload: Workload,
): number {
  if (candidateCostScaled !== currentBestCostScaled) {
    return candidateCostScaled < currentBestCostScaled ? -1 : 1;
  }
  const candScore = modelTieBreakScore(candidate, workload);
  const bestScore = modelTieBreakScore(currentBest, workload);
  if (candScore !== bestScore) {
    return bestScore - candScore;
  }
  return candidate.id.localeCompare(currentBest.id);
}

/**
 * Calculates unoptimized base input and output monthly cost for a model and workload.
 * Returns `null` if base pricing is unavailable.
 */
export function calculateBaseCost(
  model: ModelPricing,
  workload: Pick<Workload, "monthlyRequests" | "averageInputTokens" | "averageOutputTokens">,
): {
  inputCost: number;
  outputCost: number;
  totalCost: number;
  totalCostScaled: bigint;
  longContextApplied: boolean;
} | null {
  const rates = resolveModelRates(model, workload.averageInputTokens);
  if (!rates) {
    return null;
  }

  const inputScaled = calculateTokenCostScaled(
    workload.monthlyRequests,
    workload.averageInputTokens,
    rates.inputPricePer1M,
  );
  const outputScaled = calculateTokenCostScaled(
    workload.monthlyRequests,
    workload.averageOutputTokens,
    rates.outputPricePer1M,
  );
  const totalScaled = inputScaled + outputScaled;

  return {
    inputCost: fromScaled(inputScaled),
    outputCost: fromScaled(outputScaled),
    totalCost: fromScaled(totalScaled),
    totalCostScaled: totalScaled,
    longContextApplied: rates.longContextApplied,
  };
}

/**
 * Calculates the exact monthly cost of a single execution segment using pure
 * decimal-safe BigInt arithmetic (no float round-tripping for intermediate splits),
 * honoring caching, batch, and non-stacking rules.
 */
export function calculateSegmentCostScaled(
  segment: ExecutionSegment,
  averageInputTokens: number,
  averageOutputTokens: number,
): bigint {
  const rates = resolveModelRates(segment.model, averageInputTokens);
  if (!rates) {
    throw new Error(`Cannot calculate cost for model "${segment.model.id}" without verified base pricing.`);
  }

  const reqS = toScaled(segment.requestCount);
  const inTokS = toScaled(averageInputTokens);
  const outTokS = toScaled(averageOutputTokens);
  const inPriceS = toScaled(rates.inputPricePer1M);
  const outPriceS = toScaled(rates.outputPricePer1M);

  const batchShareS = toScaled(segment.batchShare);
  const syncShareS = SCALE - batchShareS;
  const syncReqS = mulScaled(reqS, syncShareS);
  const batchReqS = mulScaled(reqS, batchShareS);

  // Clamp cached share to 0 unless the model has a verified cached input rate.
  const effectiveCachedShare =
    rates.cachedInputPricePer1M !== null ? segment.cachedInputShare : 0;
  const cachedShareS = toScaled(effectiveCachedShare);
  const uncachedShareS = SCALE - cachedShareS;
  const cachedPriceS =
    rates.cachedInputPricePer1M !== null ? toScaled(rates.cachedInputPricePer1M) : BigInt(0);

  // --- Synchronous portion ---
  let syncCost = BigInt(0);
  if (syncReqS > BigInt(0)) {
    const syncUncachedInput = calculateTokenCostFromScaled(
      mulScaled(syncReqS, uncachedShareS),
      inTokS,
      inPriceS,
    );
    const syncCachedInput =
      rates.cachedInputPricePer1M !== null && cachedShareS > BigInt(0)
        ? calculateTokenCostFromScaled(
            mulScaled(syncReqS, cachedShareS),
            inTokS,
            cachedPriceS,
          )
        : BigInt(0);
    const syncOutput = calculateTokenCostFromScaled(syncReqS, outTokS, outPriceS);
    syncCost = syncUncachedInput + syncCachedInput + syncOutput;
  }

  // --- Batch portion ---
  let batchCost = BigInt(0);
  if (batchReqS > BigInt(0)) {
    const batchInRate = rates.batchInputPricePer1M;
    const batchOutRate = rates.batchOutputPricePer1M;

    if (batchInRate === null || batchOutRate === null) {
      // Fallback safely to synchronous rates if batch pricing is unavailable.
      const fallbackUncached = calculateTokenCostFromScaled(
        mulScaled(batchReqS, uncachedShareS),
        inTokS,
        inPriceS,
      );
      const fallbackCached =
        rates.cachedInputPricePer1M !== null && cachedShareS > BigInt(0)
          ? calculateTokenCostFromScaled(
              mulScaled(batchReqS, cachedShareS),
              inTokS,
              cachedPriceS,
            )
          : BigInt(0);
      const fallbackOutput = calculateTokenCostFromScaled(batchReqS, outTokS, outPriceS);
      batchCost = fallbackUncached + fallbackCached + fallbackOutput;
    } else if (
      segment.stackCacheOnBatch &&
      segment.model.batchAppliesToCachedReads &&
      segment.model.batchDiscountPercent !== null &&
      rates.cachedInputPricePer1M !== null &&
      cachedShareS > BigInt(0)
    ) {
      // Explicitly verified stacking (e.g., Anthropic Message Batches 50% off cached reads).
      const batchFactorS =
        SCALE - divRoundHalfUp(toScaled(segment.model.batchDiscountPercent), HUNDRED);
      const batchCachedPriceS = mulScaled(cachedPriceS, batchFactorS);
      const batchUncachedInput = calculateTokenCostFromScaled(
        mulScaled(batchReqS, uncachedShareS),
        inTokS,
        toScaled(batchInRate),
      );
      const batchCachedInput = calculateTokenCostFromScaled(
        mulScaled(batchReqS, cachedShareS),
        inTokS,
        batchCachedPriceS,
      );
      const batchOutput = calculateTokenCostFromScaled(
        batchReqS,
        outTokS,
        toScaled(batchOutRate),
      );
      batchCost = batchUncachedInput + batchCachedInput + batchOutput;
    } else {
      // Conservative non-stacking batch calculation: batch input/output rates apply to batch requests
      // without assuming an unverified stacked discount on cached reads.
      const batchInput = calculateTokenCostFromScaled(
        batchReqS,
        inTokS,
        toScaled(batchInRate),
      );
      const batchOutput = calculateTokenCostFromScaled(
        batchReqS,
        outTokS,
        toScaled(batchOutRate),
      );
      batchCost = batchInput + batchOutput;
    }
  }

  return syncCost + batchCost;
}

/** Sums exact monthly costs across all execution segments of a workload. */
export function calculateSegmentsTotalCost(
  segments: readonly ExecutionSegment[],
  averageInputTokens: number,
  averageOutputTokens: number,
): number {
  let total = BigInt(0);
  for (const segment of segments) {
    total += calculateSegmentCostScaled(
      segment,
      averageInputTokens,
      averageOutputTokens,
    );
  }
  return fromScaled(total);
}

/** Returns the exact `MODEL_CATALOG`. */
export function getAllCatalogModels(): readonly ModelPricing[] {
  return MODEL_CATALOG;
}
