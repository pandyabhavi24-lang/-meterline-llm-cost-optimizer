import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checkAndIncrementRateLimitRpc,
  getSupabaseServerClient,
  insertLeadIfNotRecentDuplicateRpc,
  resolveSupabaseServerConfig,
  type SupabaseRpcClientLike,
} from "@/lib/db/supabase-server";
import {
  sendLeadEmail,
  type EmailClientLike,
  type EmailSendOutcome,
} from "@/lib/email/resend";
import { leadSubmissionSchema } from "@/lib/leads/lead-schema";
import {
  isReportUnavailable,
  type PublicReportRecord,
} from "@/lib/reports/report-service";
import {
  buildHashedRateLimitBucket,
  readJsonWithSizeLimit,
  resolveCanonicalAppUrl,
} from "@/lib/security/request-security";

const MAX_LEAD_BODY_BYTES = 8 * 1024;
const LEAD_RATE_LIMIT_MAX_REQUESTS = 10;
const LEAD_RATE_LIMIT_WINDOW_SECONDS = 600; // 10 minutes
const LEAD_DEDUP_WINDOW_SECONDS = 24 * 60 * 60; // 24 hours

export interface LeadsDbClientLike extends SupabaseRpcClientLike {
  findActiveReportBySlug(
    slug: string,
  ): Promise<{
    data: Pick<
      PublicReportRecord,
      "id" | "public_slug" | "summary_json" | "expires_at" | "revoked_at"
    > | null;
    error: { message: string } | null;
  }>;
  updateLeadEmailStatus(
    leadId: string,
    emailStatus: "sent" | "failed" | "skipped",
  ): Promise<void>;
}

function wrapSupabaseLeadsClient(client: SupabaseClient): LeadsDbClientLike {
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
    findActiveReportBySlug: async (slug) => {
      const result = await client
        .from("public_reports")
        .select("id, public_slug, summary_json, expires_at, revoked_at")
        .eq("public_slug", slug)
        .maybeSingle();
      return {
        data: result.data as Pick<
          PublicReportRecord,
          "id" | "public_slug" | "summary_json" | "expires_at" | "revoked_at"
        > | null,
        error: result.error ? { message: result.error.message } : null,
      };
    },
    updateLeadEmailStatus: async (leadId, emailStatus) => {
      await client
        .from("leads")
        .update({ email_status: emailStatus })
        .eq("id", leadId);
    },
  };
}

export interface HandleLeadOptions {
  env?: Record<string, string | undefined>;
  dbClient?: LeadsDbClientLike;
  emailClientFactory?: (apiKey: string) => EmailClientLike;
  nowMs?: number;
}

/**
 * Testable server-side handler for `POST /api/leads`.
 * - Validates input strictly with Zod (`leadSubmissionSchema`).
 * - Silently rejects honeypot spam submissions without touching DB or Resend.
 * - Enforces shared Supabase rate limiting using salted IP hash (never raw IP).
 * - Derives `monthly_savings_estimate` strictly from a server-stored report (never trusts client savings).
 * - Atomically deduplicates (24h rolling window) and persists the lead via
 *   `insert_lead_if_not_recent_duplicate` BEFORE attempting Resend email delivery.
 * - Catches all thrown database exceptions and returns controlled 503 responses.
 */
export async function handleLeadSubmissionRequest(
  request: Request,
  options: HandleLeadOptions = {},
): Promise<NextResponse> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const headers = { "Cache-Control": "no-store" };

  const bodyResult = await readJsonWithSizeLimit(request, MAX_LEAD_BODY_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers },
    );
  }

  const parsed = leadSubmissionSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Invalid lead submission payload.",
      },
      { status: 400, headers },
    );
  }

  // Honeypot trap: bots that fill hidden `website` receive a benign 202 with zero side effects.
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json(
      {
        ok: true,
        status: "received",
        emailStatus: "skipped",
      },
      { status: 202, headers },
    );
  }

  let db: LeadsDbClientLike | null = options.dbClient ?? null;
  if (!db) {
    const config = resolveSupabaseServerConfig(env);
    if (!config.ok) {
      return NextResponse.json(
        {
          error:
            "Lead capture storage is not configured on this server (missing Supabase credentials).",
        },
        { status: 503, headers },
      );
    }
    try {
      db = wrapSupabaseLeadsClient(getSupabaseServerClient(env));
    } catch {
      return NextResponse.json(
        { error: "Lead capture storage is temporarily unavailable." },
        { status: 503, headers },
      );
    }
  }

  const bucket = buildHashedRateLimitBucket("leads", request.headers, env);
  if (!bucket.ok) {
    return NextResponse.json(
      { error: "Server rate-limit identity hashing is not configured safely." },
      { status: 503, headers },
    );
  }

  const rateDecision = await checkAndIncrementRateLimitRpc(db, {
    bucketKey: bucket.bucketKey,
    maxRequests: LEAD_RATE_LIMIT_MAX_REQUESTS,
    windowSeconds: LEAD_RATE_LIMIT_WINDOW_SECONDS,
    nowUtcIso: new Date(nowMs).toISOString(),
  });

  if (!rateDecision.ok) {
    return NextResponse.json(
      { error: "Lead capture rate limiter is temporarily unavailable." },
      { status: 503, headers },
    );
  }

  if (!rateDecision.data.allowed) {
    return NextResponse.json(
      {
        error: `Too many submissions. Please wait ${rateDecision.data.retryAfterSeconds}s before trying again.`,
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

  // Never trust client-submitted savings. Look up the optional server-stored report.
  let reportId: string | null = null;
  let reportUrl: string | null = null;
  let monthlySavingsEstimate: number | null = null;

  if (parsed.data.reportSlug) {
    let reportLookup: Awaited<ReturnType<LeadsDbClientLike["findActiveReportBySlug"]>>;
    try {
      reportLookup = await db.findActiveReportBySlug(parsed.data.reportSlug);
    } catch {
      return NextResponse.json(
        { error: "Lead capture storage is temporarily unavailable." },
        { status: 503, headers },
      );
    }

    if (reportLookup.error) {
      return NextResponse.json(
        { error: "Lead capture storage is temporarily unavailable." },
        { status: 503, headers },
      );
    }

    if (
      !reportLookup.data ||
      isReportUnavailable(reportLookup.data, nowMs)
    ) {
      return NextResponse.json(
        { error: "Referenced report was not found or has expired." },
        { status: 404, headers },
      );
    }

    reportId = reportLookup.data.id;
    const rawSavings = reportLookup.data.summary_json.monthlySavings;
    monthlySavingsEstimate =
      typeof rawSavings === "number" && Number.isFinite(rawSavings) && rawSavings >= 0
        ? rawSavings
        : null;

    const requestOrigin = (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return undefined;
      }
    })();
    const baseUrl = resolveCanonicalAppUrl(env, requestOrigin);
    if (baseUrl) {
      reportUrl = `${baseUrl}/reports/${reportLookup.data.public_slug}`;
    }
  } else if (parsed.data.intent === "report_email") {
    return NextResponse.json(
      { error: "Create a shareable report link first before emailing it." },
      { status: 400, headers },
    );
  }

  // Atomic 24-hour deduplication + lead insertion inside PostgreSQL BEFORE sending email.
  const insertResult = await insertLeadIfNotRecentDuplicateRpc(db, {
    email: parsed.data.email,
    name: parsed.data.name,
    company: parsed.data.company,
    intent: parsed.data.intent,
    monthlySavingsEstimate,
    reportId,
    ipHash: bucket.ipHash,
    consentGiven: true,
    dedupWindowSeconds: LEAD_DEDUP_WINDOW_SECONDS,
    nowUtcIso: new Date(nowMs).toISOString(),
  });

  if (!insertResult.ok) {
    return NextResponse.json(
      { error: "Could not save your request right now. Please try again." },
      { status: 503, headers },
    );
  }

  if (insertResult.data.duplicate) {
    return NextResponse.json(
      {
        error:
          "You already submitted this request recently. We have it saved on file.",
      },
      { status: 409, headers },
    );
  }

  if (!insertResult.data.inserted || !insertResult.data.leadId) {
    return NextResponse.json(
      { error: "Could not confirm your request was saved. Please try again." },
      { status: 503, headers },
    );
  }

  const savedLeadId = insertResult.data.leadId;

  const emailOutcome: EmailSendOutcome = await sendLeadEmail({
    to: parsed.data.email,
    intent: parsed.data.intent,
    name: parsed.data.name,
    company: parsed.data.company,
    reportUrl,
    monthlySavingsEstimate,
    env,
    clientFactory: options.emailClientFactory,
  });

  const dbEmailStatus: "sent" | "failed" | "skipped" =
    emailOutcome.status === "accepted"
      ? "sent"
      : emailOutcome.status === "skipped"
        ? "skipped"
        : "failed";

  try {
    await db.updateLeadEmailStatus(savedLeadId, dbEmailStatus);
  } catch {
    // Preserve the saved lead even if email status bookkeeping throws.
  }

  return NextResponse.json(
    {
      ok: true,
      leadId: savedLeadId,
      emailStatus: emailOutcome.status,
      message:
        emailOutcome.status === "accepted"
          ? "Request saved. Our email provider accepted a confirmation message for processing."
          : emailOutcome.status === "skipped"
            ? "Request saved. Email delivery is not yet configured on this server."
            : "Request saved, though we could not send the confirmation email right now.",
    },
    { status: 201, headers },
  );
}
