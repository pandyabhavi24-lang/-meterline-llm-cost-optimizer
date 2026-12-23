import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checkAndIncrementRateLimitRpc,
  getSupabaseServerClient,
  resolveSupabaseServerConfig,
  type SupabaseRpcClientLike,
} from "@/lib/db/supabase-server";
import {
  computeSanitizedReportFromWorkloads,
  generatePublicReportSlug,
  type PublicReportRecord,
} from "@/lib/reports/report-service";
import {
  buildHashedRateLimitBucket,
  readJsonWithSizeLimit,
  resolveCanonicalAppUrl,
  resolveReportTtlDays,
} from "@/lib/security/request-security";

const MAX_REPORT_BODY_BYTES = 64 * 1024;
const REPORT_RATE_LIMIT_MAX_REQUESTS = 20;
const REPORT_RATE_LIMIT_WINDOW_SECONDS = 300; // 5 minutes

export interface ReportsDbClientLike extends SupabaseRpcClientLike {
  insertPublicReport(row: {
    public_slug: string;
    summary_json: PublicReportRecord["summary_json"];
    schema_version: number;
    expires_at: string;
  }): Promise<{
    data: Pick<PublicReportRecord, "id" | "public_slug" | "expires_at"> | null;
    error: { message: string } | null;
  }>;
}

function wrapSupabaseReportsClient(client: SupabaseClient): ReportsDbClientLike {
  return {
    rpc: async (fn, args) => {
      const result = await client.rpc(fn, args);
      return {
        data: result.data as unknown,
        error: result.error
          ? { message: result.error.message, code: result.error.code }
          : null,
      };
    },
    insertPublicReport: async (row) => {
      const result = await client
        .from("public_reports")
        .insert(row)
        .select("id, public_slug, expires_at")
        .single();
      return {
        data: result.data as Pick<
          PublicReportRecord,
          "id" | "public_slug" | "expires_at"
        > | null,
        error: result.error ? { message: result.error.message } : null,
      };
    },
  };
}

export interface HandleCreateReportOptions {
  env?: Record<string, string | undefined>;
  dbClient?: ReportsDbClientLike;
  nowMs?: number;
}

/**
 * Testable server-side handler for `POST /api/reports`.
 * Validates raw workloads, recomputes costs strictly on the server, sanitizes
 * all PII/workload IDs, generates a CSPRNG slug, and persists in `public_reports`.
 */
export async function handleCreateReportRequest(
  request: Request,
  options: HandleCreateReportOptions = {},
): Promise<NextResponse> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const headers = { "Cache-Control": "no-store" };

  const bodyResult = await readJsonWithSizeLimit(request, MAX_REPORT_BODY_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers },
    );
  }

  const rawBody = bodyResult.data as { workloads?: unknown } | null;
  const computed = computeSanitizedReportFromWorkloads(rawBody?.workloads);
  if (!computed.ok) {
    return NextResponse.json(
      { error: computed.error },
      { status: 400, headers },
    );
  }

  let db: ReportsDbClientLike | null = options.dbClient ?? null;
  if (!db) {
    const config = resolveSupabaseServerConfig(env);
    if (!config.ok) {
      return NextResponse.json(
        {
          error:
            "Public report storage is not configured on this server (missing Supabase credentials).",
        },
        { status: 503, headers },
      );
    }
    db = wrapSupabaseReportsClient(getSupabaseServerClient(env));
  }

  const bucket = buildHashedRateLimitBucket("reports", request.headers, env);
  if (!bucket.ok) {
    return NextResponse.json(
      { error: "Server rate-limit identity hashing is not configured safely." },
      { status: 503, headers },
    );
  }

  const rateDecision = await checkAndIncrementRateLimitRpc(db, {
    bucketKey: bucket.bucketKey,
    maxRequests: REPORT_RATE_LIMIT_MAX_REQUESTS,
    windowSeconds: REPORT_RATE_LIMIT_WINDOW_SECONDS,
    nowUtcIso: new Date(nowMs).toISOString(),
  });

  if (!rateDecision.ok) {
    return NextResponse.json(
      { error: "Report service rate limiter is temporarily unavailable." },
      { status: 503, headers },
    );
  }

  if (!rateDecision.data.allowed) {
    return NextResponse.json(
      {
        error: `Too many report creation requests. Please wait ${rateDecision.data.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: {
          ...headers,
          "Retry-After": String(rateDecision.data.retryAfterSeconds),
        },
      },
    );
  }

  const publicSlug = generatePublicReportSlug();
  const ttlDays = resolveReportTtlDays(env);
  const expiresAt = new Date(nowMs + ttlDays * 86_400_000).toISOString();

  const saved = await db.insertPublicReport({
    public_slug: publicSlug,
    summary_json: computed.summary,
    schema_version: 1,
    expires_at: expiresAt,
  });

  if (saved.error || !saved.data) {
    return NextResponse.json(
      { error: "Could not save public report right now. Please try again." },
      { status: 503, headers },
    );
  }

  const requestOrigin = (() => {
    try {
      return new URL(request.url).origin;
    } catch {
      return undefined;
    }
  })();
  const baseUrl = resolveCanonicalAppUrl(env, requestOrigin);
  const path = `/reports/${saved.data.public_slug}`;
  const url = baseUrl ? `${baseUrl}${path}` : path;

  return NextResponse.json(
    {
      slug: saved.data.public_slug,
      path,
      url,
      expiresAt: saved.data.expires_at,
      summary: computed.summary,
    },
    { status: 201, headers },
  );
}
