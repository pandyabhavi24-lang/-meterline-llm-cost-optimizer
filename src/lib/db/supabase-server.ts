import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

/** Hard ceiling for AI daily budget matching the SQL CHECK constraint (`< $5.00`). */
export const DB_HARD_DAILY_BUDGET_CEILING_USD = 5.0;

export interface SupabaseServerConfig {
  url: string;
  serviceRoleKey: string;
}

export interface SupabaseRpcResult<TData = unknown> {
  data: TData | null;
  error: { message: string; code?: string } | null;
}

export interface SupabaseRpcClientLike {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<SupabaseRpcResult>;
}

/**
 * Throws if invoked from a browser context to guarantee service-role credentials
 * are never accidentally used client-side.
 */
function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Supabase server helper cannot be used in browser/client components.",
    );
  }
}

/**
 * Reads and validates server-only Supabase environment variables.
 * Never returns placeholder or fake credentials.
 */
export function resolveSupabaseServerConfig(
  env: Record<string, string | undefined> = process.env,
): { ok: true; config: SupabaseServerConfig } | { ok: false; error: string } {
  const url = env.SUPABASE_URL?.trim();
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url) {
    return {
      ok: false,
      error: "Missing SUPABASE_URL environment variable.",
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return {
      ok: false,
      error: "SUPABASE_URL must be a valid URL.",
    };
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return {
      ok: false,
      error: "SUPABASE_URL must use http or https protocol.",
    };
  }

  if (!serviceRoleKey) {
    return {
      ok: false,
      error: "Missing SUPABASE_SERVICE_ROLE_KEY environment variable.",
    };
  }

  return {
    ok: true,
    config: { url, serviceRoleKey },
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey: string | null = null;

/**
 * Returns a server-only Supabase client authenticated with `SUPABASE_SERVICE_ROLE_KEY`.
 * Session persistence and token refresh are disabled for stateless serverless usage.
 */
export function getSupabaseServerClient(
  env: Record<string, string | undefined> = process.env,
): SupabaseClient {
  assertServerOnly();

  const resolved = resolveSupabaseServerConfig(env);
  if (!resolved.ok) {
    throw new Error(resolved.error);
  }

  const key = `${resolved.config.url}::${resolved.config.serviceRoleKey}`;
  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }

  cachedClient = createClient(
    resolved.config.url,
    resolved.config.serviceRoleKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  cachedConfigKey = key;
  return cachedClient;
}

/**
 * Produces a deterministic, non-reversible SHA-256 hex digest of a client IP
 * combined with a server-side salt. Raw IP addresses are never stored.
 */
export function hashClientIp(rawIp: string, salt: string): string {
  const cleanIp = rawIp.trim();
  const cleanSalt = salt.trim();
  if (!cleanIp) {
    throw new Error("Client IP cannot be empty.");
  }
  if (!cleanSalt) {
    throw new Error("IP hash salt cannot be empty.");
  }
  return createHash("sha256")
    .update(`${cleanSalt}:${cleanIp}`, "utf8")
    .digest("hex");
}

export interface ReserveAiBudgetResult {
  allowed: boolean;
  reservationId: string | null;
  dayUtc: string;
  dailyLimitUsd: number;
  reservedOrSpentUsd: number;
  remainingUsd: number;
  reason: string | null;
}

export interface ReconcileAiBudgetResult {
  ok: boolean;
  status: "reconciled" | "retained" | "not_found";
  alreadyProcessed: boolean;
  reservationId: string;
  dayUtc: string | null;
  dailyLimitUsd: number | null;
  reservedOrSpentUsd: number | null;
  remainingUsd: number | null;
}

export interface RateLimitRpcResult {
  allowed: boolean;
  currentCount: number;
  remaining: number;
  retryAfterSeconds: number;
  windowStart: string;
}

/**
 * Parses a required numeric value from an RPC JSON payload without silently
 * coercing null, undefined, empty strings, or booleans to zero.
 */
function parseFiniteNonNegativeNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

/**
 * Calls the atomic `reserve_ai_budget` PostgreSQL RPC function.
 * Validates inputs before dispatch and fails closed on invalid values,
 * thrown exceptions, or malformed database responses.
 */
export async function reserveAiBudgetRpc(
  client: SupabaseRpcClientLike,
  params: {
    maxCostUsd: number;
    dailyLimitUsd: number;
    dayUtc?: string;
    providerModel?: string | null;
  },
): Promise<{ ok: true; data: ReserveAiBudgetResult } | { ok: false; error: string }> {
  if (
    !Number.isFinite(params.maxCostUsd) ||
    params.maxCostUsd < 0 ||
    params.maxCostUsd >= DB_HARD_DAILY_BUDGET_CEILING_USD
  ) {
    return {
      ok: false,
      error: "maxCostUsd must be finite, >= 0, and strictly below 5.00.",
    };
  }

  if (
    !Number.isFinite(params.dailyLimitUsd) ||
    params.dailyLimitUsd <= 0 ||
    params.dailyLimitUsd >= DB_HARD_DAILY_BUDGET_CEILING_USD
  ) {
    return {
      ok: false,
      error: "dailyLimitUsd must be finite, > 0, and strictly below 5.00.",
    };
  }

  if (params.providerModel && params.providerModel.length > 120) {
    return {
      ok: false,
      error: "providerModel must be 120 characters or fewer.",
    };
  }

  const rpcArgs: Record<string, unknown> = {
    p_max_cost_usd: Number(params.maxCostUsd.toFixed(6)),
    p_daily_limit_usd: Number(params.dailyLimitUsd.toFixed(6)),
    p_provider_model: params.providerModel ?? null,
  };
  if (params.dayUtc !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.dayUtc)) {
      return { ok: false, error: "dayUtc must be formatted as YYYY-MM-DD." };
    }
    rpcArgs.p_day_utc = params.dayUtc;
  }

  let data: unknown;
  let error: { message: string } | null;

  try {
    const result = await client.rpc("reserve_ai_budget", rpcArgs);
    data = result.data;
    error = result.error;
  } catch {
    return {
      ok: false,
      error: "Unable to reach reserve_ai_budget RPC.",
    };
  }

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return {
      ok: false,
      error: error?.message ?? "Invalid response from reserve_ai_budget RPC.",
    };
  }

  const row = data as Record<string, unknown>;
  if (typeof row.allowed !== "boolean") {
    return {
      ok: false,
      error: "Malformed reserve_ai_budget response: allowed must be a boolean.",
    };
  }

  const dailyLimitUsd = parseFiniteNonNegativeNumber(row.daily_limit_usd);
  const reservedOrSpentUsd = parseFiniteNonNegativeNumber(
    row.reserved_or_spent_usd,
  );
  const remainingUsd = parseFiniteNonNegativeNumber(row.remaining_usd);

  if (
    dailyLimitUsd === null ||
    reservedOrSpentUsd === null ||
    remainingUsd === null
  ) {
    return {
      ok: false,
      error:
        "Malformed reserve_ai_budget response: numeric budget fields are missing or invalid.",
    };
  }

  const dayUtc =
    typeof row.day_utc === "string" ? row.day_utc.trim() : "";
  const reservationId =
    typeof row.reservation_id === "string" && row.reservation_id.trim().length > 0
      ? row.reservation_id.trim()
      : null;

  if (row.allowed) {
    if (!reservationId) {
      return {
        ok: false,
        error:
          "Malformed reserve_ai_budget response: allowed reservation must include a reservation_id.",
      };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayUtc)) {
      return {
        ok: false,
        error:
          "Malformed reserve_ai_budget response: allowed reservation must include a valid day_utc.",
      };
    }
  }

  return {
    ok: true,
    data: {
      allowed: row.allowed,
      reservationId,
      dayUtc,
      dailyLimitUsd,
      reservedOrSpentUsd,
      remainingUsd,
      reason: typeof row.reason === "string" ? row.reason : null,
    },
  };
}

/**
 * Calls the idempotent `reconcile_ai_budget` PostgreSQL RPC function.
 * Passing `actualCostUsd: null` retains the full reservation safely.
 */
export async function reconcileAiBudgetRpc(
  client: SupabaseRpcClientLike,
  params: {
    reservationId: string;
    actualCostUsd: number | null;
  },
): Promise<{ ok: true; data: ReconcileAiBudgetResult } | { ok: false; error: string }> {
  const cleanId = params.reservationId.trim();
  if (!cleanId) {
    return { ok: false, error: "reservationId is required." };
  }

  if (
    params.actualCostUsd !== null &&
    (!Number.isFinite(params.actualCostUsd) || params.actualCostUsd < 0)
  ) {
    return {
      ok: false,
      error: "actualCostUsd must be null or a finite number >= 0.",
    };
  }

  let data: unknown;
  let error: { message: string } | null;

  try {
    const result = await client.rpc("reconcile_ai_budget", {
      p_reservation_id: cleanId,
      p_actual_cost_usd:
        params.actualCostUsd === null
          ? null
          : Number(params.actualCostUsd.toFixed(6)),
    });

    data = result.data;
    error = result.error;
  } catch {
    return {
      ok: false,
      error: "Unable to reach reconcile_ai_budget RPC.",
    };
  }

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return {
      ok: false,
      error: error?.message ?? "Invalid response from reconcile_ai_budget RPC.",
    };
  }

  const row = data as Record<string, unknown>;
  if (typeof row.ok !== "boolean") {
    return {
      ok: false,
      error: "Malformed reconcile_ai_budget response: ok must be a boolean.",
    };
  }

  const status = row.status;
  if (status !== "reconciled" && status !== "retained" && status !== "not_found") {
    return {
      ok: false,
      error: "Unexpected status returned by reconcile_ai_budget RPC.",
    };
  }

  const dailyLimitUsd =
    row.daily_limit_usd === null || row.daily_limit_usd === undefined
      ? null
      : parseFiniteNonNegativeNumber(row.daily_limit_usd);
  if (
    row.daily_limit_usd !== null &&
    row.daily_limit_usd !== undefined &&
    dailyLimitUsd === null
  ) {
    return {
      ok: false,
      error:
        "Malformed reconcile_ai_budget response: daily_limit_usd must be a finite non-negative number.",
    };
  }

  const reservedOrSpentUsd =
    row.reserved_or_spent_usd === null ||
    row.reserved_or_spent_usd === undefined
      ? null
      : parseFiniteNonNegativeNumber(row.reserved_or_spent_usd);
  if (
    row.reserved_or_spent_usd !== null &&
    row.reserved_or_spent_usd !== undefined &&
    reservedOrSpentUsd === null
  ) {
    return {
      ok: false,
      error:
        "Malformed reconcile_ai_budget response: reserved_or_spent_usd must be a finite non-negative number.",
    };
  }

  const remainingUsd =
    row.remaining_usd === null || row.remaining_usd === undefined
      ? null
      : parseFiniteNonNegativeNumber(row.remaining_usd);
  if (
    row.remaining_usd !== null &&
    row.remaining_usd !== undefined &&
    remainingUsd === null
  ) {
    return {
      ok: false,
      error:
        "Malformed reconcile_ai_budget response: remaining_usd must be a finite non-negative number.",
    };
  }

  return {
    ok: true,
    data: {
      ok: row.ok,
      status,
      alreadyProcessed: Boolean(row.already_processed),
      reservationId: String(row.reservation_id ?? cleanId),
      dayUtc: typeof row.day_utc === "string" ? row.day_utc : null,
      dailyLimitUsd,
      reservedOrSpentUsd,
      remainingUsd,
    },
  };
}

/**
 * Calls the atomic `check_and_increment_rate_limit` PostgreSQL RPC function.
 */
export async function checkAndIncrementRateLimitRpc(
  client: SupabaseRpcClientLike,
  params: {
    bucketKey: string;
    maxRequests: number;
    windowSeconds: number;
    nowUtcIso?: string;
  },
): Promise<{ ok: true; data: RateLimitRpcResult } | { ok: false; error: string }> {
  const cleanKey = params.bucketKey.trim();
  if (!cleanKey || cleanKey.length > 200) {
    return {
      ok: false,
      error: "bucketKey must be between 1 and 200 characters.",
    };
  }

  if (
    !Number.isInteger(params.maxRequests) ||
    params.maxRequests < 1 ||
    params.maxRequests > 10000
  ) {
    return {
      ok: false,
      error: "maxRequests must be an integer between 1 and 10000.",
    };
  }

  if (
    !Number.isInteger(params.windowSeconds) ||
    params.windowSeconds < 1 ||
    params.windowSeconds > 86400
  ) {
    return {
      ok: false,
      error: "windowSeconds must be an integer between 1 and 86400.",
    };
  }

  const rpcArgs: Record<string, unknown> = {
    p_bucket_key: cleanKey,
    p_max_requests: params.maxRequests,
    p_window_seconds: params.windowSeconds,
  };
  if (params.nowUtcIso !== undefined) {
    rpcArgs.p_now_utc = params.nowUtcIso;
  }

  let data: unknown;
  let error: { message: string } | null;

  try {
    const result = await client.rpc(
      "check_and_increment_rate_limit",
      rpcArgs,
    );
    data = result.data;
    error = result.error;
  } catch {
    return {
      ok: false,
      error: "Unable to reach check_and_increment_rate_limit RPC.",
    };
  }

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return {
      ok: false,
      error:
        error?.message ??
        "Invalid response from check_and_increment_rate_limit RPC.",
    };
  }

  const row = data as Record<string, unknown>;
  if (typeof row.allowed !== "boolean") {
    return {
      ok: false,
      error:
        "Malformed check_and_increment_rate_limit response: allowed must be a boolean.",
    };
  }

  const currentCount = parseFiniteNonNegativeNumber(row.current_count);
  const remaining = parseFiniteNonNegativeNumber(row.remaining);
  const retryAfterSeconds = parseFiniteNonNegativeNumber(
    row.retry_after_seconds,
  );
  const windowStart =
    typeof row.window_start === "string" ? row.window_start.trim() : "";

  if (
    currentCount === null ||
    remaining === null ||
    retryAfterSeconds === null
  ) {
    return {
      ok: false,
      error:
        "Malformed check_and_increment_rate_limit response: numeric fields are missing or invalid.",
    };
  }

  if (!windowStart) {
    return {
      ok: false,
      error:
        "Malformed check_and_increment_rate_limit response: window_start is required.",
    };
  }

  return {
    ok: true,
    data: {
      allowed: row.allowed,
      currentCount,
      remaining,
      retryAfterSeconds,
      windowStart,
    },
  };
}

export interface InsertLeadDedupResult {
  inserted: boolean;
  duplicate: boolean;
  leadId: string | null;
}

/**
 * Calls the atomic `insert_lead_if_not_recent_duplicate` PostgreSQL RPC function.
 * Serializes concurrent submissions for the same (email, intent, report_id) via
 * transaction-scoped advisory lock inside PostgreSQL.
 */
export async function insertLeadIfNotRecentDuplicateRpc(
  client: SupabaseRpcClientLike,
  params: {
    email: string;
    name?: string | null;
    company?: string | null;
    intent: "sales" | "notify" | "report_email";
    monthlySavingsEstimate?: number | null;
    reportId?: string | null;
    ipHash?: string | null;
    consentGiven: true;
    dedupWindowSeconds?: number;
    nowUtcIso?: string;
  },
): Promise<{ ok: true; data: InsertLeadDedupResult } | { ok: false; error: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length < 3 || cleanEmail.length > 320 || !cleanEmail.includes("@")) {
    return { ok: false, error: "Invalid email for lead insertion." };
  }

  if (
    params.monthlySavingsEstimate !== undefined &&
    params.monthlySavingsEstimate !== null &&
    (!Number.isFinite(params.monthlySavingsEstimate) || params.monthlySavingsEstimate < 0)
  ) {
    return { ok: false, error: "monthlySavingsEstimate must be null or a finite number >= 0." };
  }

  const dedupWindowSeconds = params.dedupWindowSeconds ?? 86_400;
  if (!Number.isInteger(dedupWindowSeconds) || dedupWindowSeconds < 1 || dedupWindowSeconds > 604_800) {
    return { ok: false, error: "dedupWindowSeconds must be an integer between 1 and 604800." };
  }

  const rpcArgs: Record<string, unknown> = {
    p_email: cleanEmail,
    p_name: params.name ?? null,
    p_company: params.company ?? null,
    p_intent: params.intent,
    p_monthly_savings_estimate:
      params.monthlySavingsEstimate === undefined || params.monthlySavingsEstimate === null
        ? null
        : Number(params.monthlySavingsEstimate.toFixed(2)),
    p_report_id: params.reportId ?? null,
    p_ip_hash: params.ipHash ?? null,
    p_consent_given: params.consentGiven,
    p_dedup_window_seconds: dedupWindowSeconds,
  };
  if (params.nowUtcIso !== undefined) {
    rpcArgs.p_now_utc = params.nowUtcIso;
  }

  let data: unknown;
  let error: { message: string } | null;

  try {
    const result = await client.rpc("insert_lead_if_not_recent_duplicate", rpcArgs);
    data = result.data;
    error = result.error;
  } catch {
    return {
      ok: false,
      error: "Unable to reach insert_lead_if_not_recent_duplicate RPC.",
    };
  }

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return {
      ok: false,
      error: error?.message ?? "Invalid response from insert_lead_if_not_recent_duplicate RPC.",
    };
  }

  const row = data as Record<string, unknown>;
  if (typeof row.inserted !== "boolean" || typeof row.duplicate !== "boolean") {
    return {
      ok: false,
      error:
        "Malformed insert_lead_if_not_recent_duplicate response: inserted and duplicate must be booleans.",
    };
  }

  const leadId =
    typeof row.lead_id === "string" && row.lead_id.trim().length > 0
      ? row.lead_id.trim()
      : null;

  if (row.inserted && !leadId) {
    return {
      ok: false,
      error:
        "Malformed insert_lead_if_not_recent_duplicate response: inserted lead must include lead_id.",
    };
  }

  return {
    ok: true,
    data: {
      inserted: row.inserted,
      duplicate: row.duplicate,
      leadId,
    },
  };
}

/** Test-only helper to clear the cached client instance. */
export function resetSupabaseServerClientForTests(): void {
  cachedClient = null;
  cachedConfigKey = null;
}
