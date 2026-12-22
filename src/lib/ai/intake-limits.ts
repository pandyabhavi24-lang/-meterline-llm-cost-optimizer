import {
  GEMINI_INTAKE_PRICING,
  MAX_INTAKE_INPUT_TOKENS_UPPER_BOUND,
  MAX_INTAKE_OUTPUT_TOKENS,
  type IntakeBudgetMetadata,
} from "@/lib/ai/intake-schema";

/** Default daily spending cap in USD (strictly below $5.00). */
export const DEFAULT_DAILY_BUDGET_USD = 1.0;

/** Strict hard ceiling — configured budgets must be strictly below $5.00. */
export const HARD_DAILY_BUDGET_CEILING_USD = 5.0;

/** Default per-client rate limit: 10 requests per 60 seconds. */
export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 10;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;

/** Conservative overhead tokens reserved for JSON schema and API framing. */
const SCHEMA_FRAMING_TOKEN_OVERHEAD = 1024;

/** Maximum tracked client IP buckets in the process-local limiter. */
const MAX_RATE_LIMIT_KEYS = 2000;

export interface IntakeLimiterConfig {
  dailyBudgetUsd: number;
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
}

export type ConfigResolution =
  | { ok: true; config: IntakeLimiterConfig }
  | { ok: false; error: string };

/**
 * Resolves and validates rate-limit and daily-budget configuration.
 * Fails closed if any explicitly configured value is invalid or >= $5.00.
 */
export function resolveIntakeLimiterConfig(
  env: Record<string, string | undefined> = process.env,
): ConfigResolution {
  const rawBudget = env.AI_DAILY_BUDGET_USD?.trim();
  let dailyBudgetUsd = DEFAULT_DAILY_BUDGET_USD;
  if (rawBudget !== undefined && rawBudget !== "") {
    const parsed = Number(rawBudget);
    if (
      !Number.isFinite(parsed) ||
      parsed <= 0 ||
      parsed >= HARD_DAILY_BUDGET_CEILING_USD
    ) {
      return {
        ok: false,
        error:
          "AI daily budget configuration is invalid. AI_DAILY_BUDGET_USD must be greater than 0 and strictly below 5.00.",
      };
    }
    dailyBudgetUsd = parsed;
  }

  const rawMaxReq = env.AI_RATE_LIMIT_MAX_REQUESTS?.trim();
  let rateLimitMaxRequests = DEFAULT_RATE_LIMIT_MAX_REQUESTS;
  if (rawMaxReq !== undefined && rawMaxReq !== "") {
    const parsed = Number(rawMaxReq);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return {
        ok: false,
        error:
          "AI rate-limit configuration is invalid. AI_RATE_LIMIT_MAX_REQUESTS must be a positive integer.",
      };
    }
    rateLimitMaxRequests = parsed;
  }

  const rawWindowMs = env.AI_RATE_LIMIT_WINDOW_MS?.trim();
  let rateLimitWindowMs = DEFAULT_RATE_LIMIT_WINDOW_MS;
  if (rawWindowMs !== undefined && rawWindowMs !== "") {
    const parsed = Number(rawWindowMs);
    if (!Number.isInteger(parsed) || parsed < 1000) {
      return {
        ok: false,
        error:
          "AI rate-limit configuration is invalid. AI_RATE_LIMIT_WINDOW_MS must be an integer >= 1000.",
      };
    }
    rateLimitWindowMs = parsed;
  }

  return {
    ok: true,
    config: {
      dailyBudgetUsd,
      rateLimitMaxRequests,
      rateLimitWindowMs,
    },
  };
}

/**
 * Computes a conservative upper-bound token cost estimate for one intake call
 * BEFORE dispatching to Gemini. Uses UTF-8 byte length (1 byte = 1 token upper bound)
 * plus fixed schema framing overhead and full `MAX_INTAKE_OUTPUT_TOKENS`.
 */
export function estimateMaxRequestCostUsd(params: {
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens?: number;
}): {
  ok: true;
  estimatedInputTokens: number;
  maxOutputTokens: number;
  maxCostUsd: number;
} | {
  ok: false;
  error: string;
} {
  const maxOutputTokens = params.maxOutputTokens ?? MAX_INTAKE_OUTPUT_TOKENS;
  const encoder = new TextEncoder();
  const promptBytes =
    encoder.encode(params.systemPrompt).byteLength +
    encoder.encode(params.userPrompt).byteLength;
  const estimatedInputTokens = promptBytes + SCHEMA_FRAMING_TOKEN_OVERHEAD;

  if (estimatedInputTokens > MAX_INTAKE_INPUT_TOKENS_UPPER_BOUND) {
    return {
      ok: false,
      error: "Prepared prompt exceeds the maximum allowed token limit.",
    };
  }

  const inputCost =
    (estimatedInputTokens * GEMINI_INTAKE_PRICING.inputPricePer1M) / 1_000_000;
  const outputCost =
    (maxOutputTokens * GEMINI_INTAKE_PRICING.outputPricePer1M) / 1_000_000;
  const maxCostUsd = inputCost + outputCost;

  if (!Number.isFinite(maxCostUsd) || maxCostUsd < 0) {
    return {
      ok: false,
      error: "Could not compute a valid request cost estimate.",
    };
  }

  return {
    ok: true,
    estimatedInputTokens,
    maxOutputTokens,
    maxCostUsd,
  };
}

export function calculateActualCostUsd(usage: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}): number | null {
  const promptTokens = usage.promptTokenCount;
  const outputTokens =
    (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);

  if (
    typeof promptTokens !== "number" ||
    !Number.isFinite(promptTokens) ||
    promptTokens < 0 ||
    !Number.isFinite(outputTokens) ||
    outputTokens < 0
  ) {
    return null;
  }

  return (
    (promptTokens * GEMINI_INTAKE_PRICING.inputPricePer1M +
      outputTokens * GEMINI_INTAKE_PRICING.outputPricePer1M) /
    1_000_000
  );
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

interface DailyLedgerState {
  dayKey: string;
  reservedOrSpentUsd: number;
  reservations: Map<number, number>;
  nextReservationId: number;
}

const rateLimitBuckets = new Map<string, number[]>();
const ledgerState: DailyLedgerState = {
  dayKey: getUtcDayKey(Date.now()),
  reservedOrSpentUsd: 0,
  reservations: new Map(),
  nextReservationId: 1,
};

function rotateLedgerIfNeeded(nowMs: number): void {
  const currentDay = getUtcDayKey(nowMs);
  if (ledgerState.dayKey !== currentDay) {
    ledgerState.dayKey = currentDay;
    ledgerState.reservedOrSpentUsd = 0;
    ledgerState.reservations.clear();
  }
}

export type RateLimitDecision =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number; remaining: 0 };

/**
 * Process-local sliding-window rate limiter keyed by client identifier.
 *
 * LIMITATION: Enforced only within a single running Node.js process — not shared
 * across restarts, multiple workers, or serverless instances.
 */
export function checkRateLimit(
  clientKey: string,
  config: Pick<IntakeLimiterConfig, "rateLimitMaxRequests" | "rateLimitWindowMs">,
  nowMs: number = Date.now(),
): RateLimitDecision {
  const windowStart = nowMs - config.rateLimitWindowMs;

  if (
    !rateLimitBuckets.has(clientKey) &&
    rateLimitBuckets.size >= MAX_RATE_LIMIT_KEYS
  ) {
    for (const [key, timestamps] of rateLimitBuckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, fresh);
      }
    }
    if (rateLimitBuckets.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = rateLimitBuckets.keys().next().value;
      if (oldestKey !== undefined) {
        rateLimitBuckets.delete(oldestKey);
      }
    }
  }

  const existing = (rateLimitBuckets.get(clientKey) ?? []).filter(
    (ts) => ts > windowStart,
  );

  if (existing.length >= config.rateLimitMaxRequests) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldest + config.rateLimitWindowMs - nowMs);
    rateLimitBuckets.set(clientKey, existing);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      remaining: 0,
    };
  }

  existing.push(nowMs);
  rateLimitBuckets.set(clientKey, existing);
  return {
    allowed: true,
    remaining: Math.max(0, config.rateLimitMaxRequests - existing.length),
  };
}

export interface BudgetReservation {
  reservationId: number;
  dayKey: string;
  reservedUsd: number;
  snapshot: IntakeBudgetMetadata;
}

export type BudgetCheckResult =
  | { allowed: true; reservation: BudgetReservation }
  | { allowed: false; reason: string; snapshot: IntakeBudgetMetadata };

function buildBudgetMetadata(dailyLimitUsd: number): IntakeBudgetMetadata {
  const spent = Number(ledgerState.reservedOrSpentUsd.toFixed(6));
  const remaining = Math.max(
    0,
    Number((dailyLimitUsd - ledgerState.reservedOrSpentUsd).toFixed(6)),
  );
  return {
    dailyLimitUsd,
    reservedOrSpentUsd: spent,
    remainingUsd: remaining,
    accountingMode: "process_local",
    isGloballyEnforced: false,
  };
}

/**
 * Atomically reserves `maxCostUsd` against the UTC daily budget before calling Gemini.
 *
 * LIMITATION: This ledger is process-local memory only because no durable shared
 * database/KV store is configured in this repository. It enforces the daily cap
 * within a single running Node.js process, NOT globally across restarts, workers,
 * or serverless instances.
 */
export function reserveDailyBudget(
  maxCostUsd: number,
  dailyLimitUsd: number,
  nowMs: number = Date.now(),
): BudgetCheckResult {
  try {
    rotateLedgerIfNeeded(nowMs);

    if (
      !Number.isFinite(maxCostUsd) ||
      maxCostUsd < 0 ||
      !Number.isFinite(dailyLimitUsd) ||
      dailyLimitUsd <= 0 ||
      dailyLimitUsd >= HARD_DAILY_BUDGET_CEILING_USD
    ) {
      return {
        allowed: false,
        reason: "Unable to verify daily AI budget safely.",
        snapshot: buildBudgetMetadata(
          Number.isFinite(dailyLimitUsd) && dailyLimitUsd > 0
            ? Math.min(dailyLimitUsd, DEFAULT_DAILY_BUDGET_USD)
            : 0,
        ),
      };
    }

    if (ledgerState.reservedOrSpentUsd + maxCostUsd > dailyLimitUsd) {
      return {
        allowed: false,
        reason:
          "Daily AI intake spending limit has been reached. Please use the manual workload form.",
        snapshot: buildBudgetMetadata(dailyLimitUsd),
      };
    }

    const reservationId = ledgerState.nextReservationId;
    ledgerState.nextReservationId += 1;
    ledgerState.reservedOrSpentUsd += maxCostUsd;
    ledgerState.reservations.set(reservationId, maxCostUsd);

    return {
      allowed: true,
      reservation: {
        reservationId,
        dayKey: ledgerState.dayKey,
        reservedUsd: maxCostUsd,
        snapshot: buildBudgetMetadata(dailyLimitUsd),
      },
    };
  } catch {
    return {
      allowed: false,
      reason: "Daily AI budget ledger check failed; request blocked.",
      snapshot: {
        dailyLimitUsd: 0,
        reservedOrSpentUsd: 0,
        remainingUsd: 0,
        accountingMode: "process_local",
        isGloballyEnforced: false,
      },
    };
  }
}

/**
 * Reconciles a prior budget reservation with actual provider token usage.
 * If usage metadata is missing (e.g., timeout after dispatch), the full
 * conservative reservation stays counted so spend is never under-reported.
 */
export function reconcileDailyBudget(
  reservation: BudgetReservation,
  dailyLimitUsd: number,
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  } | null,
): IntakeBudgetMetadata {
  if (ledgerState.dayKey === reservation.dayKey) {
    const reserved = ledgerState.reservations.get(reservation.reservationId);
    if (reserved !== undefined && usageMetadata) {
      const actualCost = calculateActualCostUsd(usageMetadata);
      if (actualCost !== null) {
        const delta = actualCost - reserved;
        ledgerState.reservedOrSpentUsd = Math.max(
          0,
          ledgerState.reservedOrSpentUsd + delta,
        );
        ledgerState.reservations.delete(reservation.reservationId);
      }
    }
  }
  return buildBudgetMetadata(dailyLimitUsd);
}

/** Test-only helper to clear in-memory rate-limit and budget state. */
export function resetIntakeLimitersForTests(): void {
  rateLimitBuckets.clear();
  ledgerState.dayKey = getUtcDayKey(Date.now());
  ledgerState.reservedOrSpentUsd = 0;
  ledgerState.reservations.clear();
  ledgerState.nextReservationId = 1;
}

/** Derives a best-effort client identifier from request headers. */
export function getClientRateLimitKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) {
      return firstHop.slice(0, 128);
    }
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 128);
  }
  return "local";
}
