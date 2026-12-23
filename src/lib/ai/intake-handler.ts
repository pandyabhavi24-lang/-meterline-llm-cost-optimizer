import { NextResponse } from "next/server";
import {
  buildIntakeUserPrompt,
  extractWorkloadWithGemini,
  WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
  type GeminiClientLike,
} from "@/lib/ai/gemini-intake";
import {
  calculateActualCostUsd,
  checkRateLimit,
  estimateMaxRequestCostUsd,
  getClientRateLimitKey,
  reconcileDailyBudget,
  reserveDailyBudget,
  resolveIntakeLimiterConfig,
} from "@/lib/ai/intake-limits";
import {
  GEMINI_INTAKE_MODEL,
  GEMINI_INTAKE_PRICING,
  intakeRequestSchema,
  type IntakeApiErrorResponse,
  type IntakeApiSuccessResponse,
  type IntakeBudgetMetadata,
  type IntakeErrorCode,
} from "@/lib/ai/intake-schema";
import {
  checkAndIncrementRateLimitRpc,
  getSupabaseServerClient,
  reconcileAiBudgetRpc,
  reserveAiBudgetRpc,
  resolveSupabaseServerConfig,
  type SupabaseRpcClientLike,
} from "@/lib/db/supabase-server";
import {
  buildHashedRateLimitBucket,
  isProductionEnv,
  readJsonWithSizeLimit,
} from "@/lib/security/request-security";

const MAX_INTAKE_BODY_BYTES = 16 * 1024;

function errorResponse(
  status: number,
  code: IntakeErrorCode,
  error: string,
  extra?: { retryAfterSeconds?: number },
): NextResponse<IntakeApiErrorResponse> {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (extra?.retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(extra.retryAfterSeconds));
  }
  return NextResponse.json(
    {
      error,
      code,
      fallbackToManual: true,
      ...(extra?.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: extra.retryAfterSeconds }
        : {}),
    },
    { status, headers },
  );
}

export interface HandleIntakeOptions {
  env?: Record<string, string | undefined>;
  clientFactory?: (apiKey: string) => GeminiClientLike;
  supabaseClient?: SupabaseRpcClientLike;
  timeoutMs?: number;
  nowMs?: number;
}

/**
 * Testable server-side handler for `POST /api/workload-intake`.
 *
 * Security & durability guarantees:
 * - Reads `LLM_API_KEY` server-side only (never exposed to client or logs).
 * - Enforces a bounded raw body size (16 KB) before `JSON.parse`.
 * - In production (or whenever Supabase is configured), uses atomic PostgreSQL
 *   RPCs (`check_and_increment_rate_limit`, `reserve_ai_budget`, `reconcile_ai_budget`)
 *   and FAILS CLOSED if Supabase or `IP_HASH_SALT` is unavailable.
 * - Never falls back to an independent in-memory ledger in production.
 * - Retains reservations when provider usage metadata is missing/uncertain.
 */
export async function handleWorkloadIntakeRequest(
  request: Request,
  options: HandleIntakeOptions = {},
): Promise<NextResponse<IntakeApiSuccessResponse | IntakeApiErrorResponse>> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const isProd = isProductionEnv(env);

  const bodyResult = await readJsonWithSizeLimit(request, MAX_INTAKE_BODY_BYTES);
  if (!bodyResult.ok) {
    return errorResponse(
      bodyResult.status,
      bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_REQUEST",
      bodyResult.error,
    );
  }

  const parsedRequest = intakeRequestSchema.safeParse(bodyResult.data);
  if (!parsedRequest.success) {
    const firstMessage =
      parsedRequest.error.issues[0]?.message ??
      "Invalid workload intake request.";
    return errorResponse(400, "INVALID_REQUEST", firstMessage);
  }

  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      503,
      "AI_NOT_CONFIGURED",
      "Plain-English AI intake is not configured on this server (missing LLM_API_KEY). Please use the manual workload form below.",
    );
  }

  const configResult = resolveIntakeLimiterConfig(env);
  if (!configResult.ok) {
    return errorResponse(503, "INVALID_BUDGET_CONFIG", configResult.error);
  }
  const limiterConfig = configResult.config;

  // Decide whether to use shared atomic Supabase accounting.
  // In production we ALWAYS require Supabase and fail closed if unavailable.
  let sharedClient: SupabaseRpcClientLike | null = options.supabaseClient ?? null;
  if (!sharedClient) {
    const supabaseConfig = resolveSupabaseServerConfig(env);
    if (supabaseConfig.ok) {
      try {
        sharedClient = getSupabaseServerClient(env);
      } catch {
        return errorResponse(
          503,
          "BUDGET_BACKEND_UNAVAILABLE",
          "Shared AI budget database is temporarily unavailable. Please use the manual workload form.",
        );
      }
    } else if (isProd) {
      return errorResponse(
        503,
        "BUDGET_BACKEND_UNAVAILABLE",
        "Production AI budget enforcement requires Supabase configuration. Please use the manual workload form.",
      );
    }
  }

  const { description, existingWorkloadIds = [] } = parsedRequest.data;
  const userPrompt = buildIntakeUserPrompt(description, existingWorkloadIds);
  const costEstimate = estimateMaxRequestCostUsd({
    systemPrompt: WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
    userPrompt,
  });

  if (!costEstimate.ok) {
    return errorResponse(400, "INVALID_REQUEST", costEstimate.error);
  }

  const useSharedAccounting = sharedClient !== null;
  let budgetAfter: IntakeBudgetMetadata;

  if (useSharedAccounting && sharedClient) {
    const bucket = buildHashedRateLimitBucket("intake", request.headers, env);
    if (!bucket.ok) {
      return errorResponse(
        503,
        "BUDGET_BACKEND_UNAVAILABLE",
        "AI rate-limit identity hashing is not configured safely. Please use the manual workload form.",
      );
    }

    const windowSeconds = Math.max(
      1,
      Math.min(86_400, Math.round(limiterConfig.rateLimitWindowMs / 1000)),
    );

    const rateDecision = await checkAndIncrementRateLimitRpc(sharedClient, {
      bucketKey: bucket.bucketKey,
      maxRequests: limiterConfig.rateLimitMaxRequests,
      windowSeconds,
      nowUtcIso: new Date(nowMs).toISOString(),
    });

    if (!rateDecision.ok) {
      return errorResponse(
        503,
        "BUDGET_BACKEND_UNAVAILABLE",
        "Shared AI rate limiter is unavailable. Please use the manual workload form.",
      );
    }

    if (!rateDecision.data.allowed) {
      return errorResponse(
        429,
        "RATE_LIMITED",
        `Too many AI intake requests. Please wait ${rateDecision.data.retryAfterSeconds}s or use the manual workload form.`,
        { retryAfterSeconds: rateDecision.data.retryAfterSeconds },
      );
    }

    const dayUtc = new Date(nowMs).toISOString().slice(0, 10);
    const reservation = await reserveAiBudgetRpc(sharedClient, {
      maxCostUsd: costEstimate.maxCostUsd,
      dailyLimitUsd: limiterConfig.dailyBudgetUsd,
      dayUtc,
      providerModel: GEMINI_INTAKE_MODEL,
    });

    if (!reservation.ok) {
      return errorResponse(
        503,
        "BUDGET_BACKEND_UNAVAILABLE",
        "Shared AI budget ledger is unavailable. Request blocked for safety — please use the manual workload form.",
      );
    }

    if (!reservation.data.allowed || !reservation.data.reservationId) {
      return errorResponse(
        429,
        "BUDGET_EXCEEDED",
        reservation.data.reason ??
          "Daily AI intake spending limit has been reached. Please use the manual workload form.",
      );
    }

    const extraction = await extractWorkloadWithGemini({
      apiKey,
      description,
      existingWorkloadIds,
      timeoutMs: options.timeoutMs,
      clientFactory: options.clientFactory,
    });

    const actualCostUsd = extraction.usageMetadata
      ? calculateActualCostUsd(extraction.usageMetadata)
      : null;

    const reconciled = await reconcileAiBudgetRpc(sharedClient, {
      reservationId: reservation.data.reservationId,
      actualCostUsd,
    });

    if (
      reconciled.ok &&
      reconciled.data.ok &&
      reconciled.data.status === "reconciled" &&
      reconciled.data.dailyLimitUsd !== null &&
      Number.isFinite(reconciled.data.dailyLimitUsd) &&
      reconciled.data.dailyLimitUsd > 0
    ) {
      budgetAfter = {
        dailyLimitUsd: reconciled.data.dailyLimitUsd,
        reservedOrSpentUsd:
          reconciled.data.reservedOrSpentUsd ??
          reservation.data.reservedOrSpentUsd,
        remainingUsd:
          reconciled.data.remainingUsd ?? reservation.data.remainingUsd,
        accountingMode: "supabase_atomic",
        isGloballyEnforced: true,
      };
    } else {
      // Keep the conservative reservation snapshot if reconciliation fails,
      // is retained without usage metadata, or reports not_found.
      budgetAfter = {
        dailyLimitUsd: reservation.data.dailyLimitUsd,
        reservedOrSpentUsd: reservation.data.reservedOrSpentUsd,
        remainingUsd: reservation.data.remainingUsd,
        accountingMode: "supabase_atomic",
        isGloballyEnforced: false,
      };
    }

    if (!extraction.ok) {
      const statusMap: Record<IntakeErrorCode, number> = {
        INVALID_REQUEST: 400,
        PAYLOAD_TOO_LARGE: 413,
        AI_NOT_CONFIGURED: 503,
        INVALID_BUDGET_CONFIG: 503,
        BUDGET_BACKEND_UNAVAILABLE: 503,
        RATE_LIMITED: 429,
        BUDGET_EXCEEDED: 429,
        PROVIDER_TIMEOUT: 504,
        PROVIDER_ERROR: 502,
        MALFORMED_OUTPUT: 502,
        VALIDATION_FAILED: 502,
      };
      return errorResponse(
        statusMap[extraction.code],
        extraction.code,
        extraction.error,
      );
    }

    const responsePayload: IntakeApiSuccessResponse = {
      status: extraction.result.status,
      workload: extraction.result.workload,
      fieldProvenance: extraction.result.fieldProvenance,
      missingFields: extraction.result.missingFields,
      clarificationMessage: extraction.result.clarificationMessage,
      assumptions: extraction.result.assumptions,
      metadata: {
        model: GEMINI_INTAKE_MODEL,
        pricingVerificationStatus: GEMINI_INTAKE_PRICING.verificationStatus,
        pricingSourceUrl: GEMINI_INTAKE_PRICING.sourceUrl,
        estimatedRequestCostUsd: Number(costEstimate.maxCostUsd.toFixed(6)),
        budget: budgetAfter,
      },
    };

    return NextResponse.json(responsePayload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Non-production local-dev / mocked-unit-test fallback (never reached when NODE_ENV === "production").
  const clientKey = getClientRateLimitKey(request.headers);
  const rateDecision = checkRateLimit(clientKey, limiterConfig, nowMs);
  if (!rateDecision.allowed) {
    return errorResponse(
      429,
      "RATE_LIMITED",
      `Too many AI intake requests. Please wait ${rateDecision.retryAfterSeconds}s or use the manual workload form.`,
      { retryAfterSeconds: rateDecision.retryAfterSeconds },
    );
  }

  const reservationResult = reserveDailyBudget(
    costEstimate.maxCostUsd,
    limiterConfig.dailyBudgetUsd,
    nowMs,
  );
  if (!reservationResult.allowed) {
    return errorResponse(429, "BUDGET_EXCEEDED", reservationResult.reason);
  }

  const extraction = await extractWorkloadWithGemini({
    apiKey,
    description,
    existingWorkloadIds,
    timeoutMs: options.timeoutMs,
    clientFactory: options.clientFactory,
  });

  budgetAfter = reconcileDailyBudget(
    reservationResult.reservation,
    limiterConfig.dailyBudgetUsd,
    extraction.usageMetadata,
  );

  if (!extraction.ok) {
    const statusMap: Record<IntakeErrorCode, number> = {
      INVALID_REQUEST: 400,
      PAYLOAD_TOO_LARGE: 413,
      AI_NOT_CONFIGURED: 503,
      INVALID_BUDGET_CONFIG: 503,
      BUDGET_BACKEND_UNAVAILABLE: 503,
      RATE_LIMITED: 429,
      BUDGET_EXCEEDED: 429,
      PROVIDER_TIMEOUT: 504,
      PROVIDER_ERROR: 502,
      MALFORMED_OUTPUT: 502,
      VALIDATION_FAILED: 502,
    };
    return errorResponse(
      statusMap[extraction.code],
      extraction.code,
      extraction.error,
    );
  }

  const responsePayload: IntakeApiSuccessResponse = {
    status: extraction.result.status,
    workload: extraction.result.workload,
    fieldProvenance: extraction.result.fieldProvenance,
    missingFields: extraction.result.missingFields,
    clarificationMessage: extraction.result.clarificationMessage,
    assumptions: extraction.result.assumptions,
    metadata: {
      model: GEMINI_INTAKE_MODEL,
      pricingVerificationStatus: GEMINI_INTAKE_PRICING.verificationStatus,
      pricingSourceUrl: GEMINI_INTAKE_PRICING.sourceUrl,
      estimatedRequestCostUsd: Number(costEstimate.maxCostUsd.toFixed(6)),
      budget: budgetAfter,
    },
  };

  return NextResponse.json(responsePayload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
