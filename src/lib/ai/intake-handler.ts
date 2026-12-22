import { NextResponse } from "next/server";
import {
  buildIntakeUserPrompt,
  extractWorkloadWithGemini,
  WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
  type GeminiClientLike,
} from "@/lib/ai/gemini-intake";
import {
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
  type IntakeErrorCode,
} from "@/lib/ai/intake-schema";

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
  timeoutMs?: number;
  nowMs?: number;
}

/**
 * Testable server-side handler for `POST /api/workload-intake`.
 *
 * Security & architectural boundary:
 * - Reads `LLM_API_KEY` server-side only (never exposed to client or logs).
 * - Enforces input validation, per-client rate limiting, worst-case pre-request
 *   cost estimation, and a configurable daily spending cap strictly below $5.00.
 * - Uses Gemini ONLY for structured workload extraction — NEVER for cost math.
 */
export async function handleWorkloadIntakeRequest(
  request: Request,
  options: HandleIntakeOptions = {},
): Promise<NextResponse<IntakeApiSuccessResponse | IntakeApiErrorResponse>> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Request body must be valid JSON containing a plain-English description.",
    );
  }

  const parsedRequest = intakeRequestSchema.safeParse(rawBody);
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

  const { description, existingWorkloadIds = [] } = parsedRequest.data;
  const userPrompt = buildIntakeUserPrompt(description, existingWorkloadIds);
  const costEstimate = estimateMaxRequestCostUsd({
    systemPrompt: WORKLOAD_EXTRACTION_SYSTEM_PROMPT,
    userPrompt,
  });

  if (!costEstimate.ok) {
    return errorResponse(400, "INVALID_REQUEST", costEstimate.error);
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

  const budgetAfter = reconcileDailyBudget(
    reservationResult.reservation,
    limiterConfig.dailyBudgetUsd,
    extraction.usageMetadata,
  );

  if (!extraction.ok) {
    const statusMap: Record<IntakeErrorCode, number> = {
      INVALID_REQUEST: 400,
      AI_NOT_CONFIGURED: 503,
      INVALID_BUDGET_CONFIG: 503,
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
