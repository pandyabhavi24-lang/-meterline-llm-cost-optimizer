// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleWorkloadIntakeRequest } from "@/lib/ai/intake-handler";
import type { GeminiClientLike } from "@/lib/ai/gemini-intake";
import type { SupabaseRpcClientLike } from "@/lib/db/supabase-server";
import { escapeHtml, sendLeadEmail, type EmailClientLike } from "@/lib/email/resend";
import {
  handleLeadSubmissionRequest,
  type LeadsDbClientLike,
} from "@/lib/leads/leads-handler";
import {
  computeSanitizedReportFromWorkloads,
  generatePublicReportSlug,
  isReportUnavailable,
  isValidPublicReportSlug,
} from "@/lib/reports/report-service";
import {
  handleCreateReportRequest,
  type ReportsDbClientLike,
} from "@/lib/reports/reports-handler";
import {
  getTrustedClientIp,
  readJsonWithSizeLimit,
} from "@/lib/security/request-security";
import type { Workload } from "@/lib/cost-engine/types";

const SAMPLE_WORKLOAD: Workload = {
  workloadId: "private-customer-support-bot",
  currentModelId: "gpt-6.3-astra",
  monthlyRequests: 250_000,
  averageInputTokens: 1_500,
  averageOutputTokens: 400,
  taskType: "chat",
  qualityRequirement: "good_enough",
  repeatedInputPercent: 50,
  batchablePercent: 20,
};

const VALID_GEMINI_JSON = JSON.stringify({
  workload: {
    workloadId: "support-bot",
    currentModelId: "gpt-6.3-astra",
    monthlyRequests: 100000,
    averageInputTokens: 1200,
    averageOutputTokens: 300,
    taskType: "chat",
    qualityRequirement: "good_enough",
    repeatedInputPercent: 40,
    batchablePercent: 0,
  },
  fieldProvenance: {
    workloadId: "inferred",
    currentModelId: "explicit",
    monthlyRequests: "explicit",
    averageInputTokens: "explicit",
    averageOutputTokens: "explicit",
    taskType: "inferred",
    qualityRequirement: "explicit",
    repeatedInputPercent: "explicit",
    batchablePercent: "defaulted",
  },
  missingFields: [],
  clarificationNeeded: false,
  clarificationMessage: null,
  assumptions: ["Defaulted batchablePercent to 0%."],
});

const PROD_ENV = {
  NODE_ENV: "production",
  LLM_API_KEY: "test-gemini-secret-key",
  AI_DAILY_BUDGET_USD: "1.00",
  AI_RATE_LIMIT_MAX_REQUESTS: "2",
  AI_RATE_LIMIT_WINDOW_MS: "60000",
  SUPABASE_URL: "https://mock.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "mock-service-role-key",
  IP_HASH_SALT: "test-salt-at-least-16-chars-long",
  RESEND_API_KEY: "re_test_secret_key",
  RESEND_FROM_EMAIL: "Meterline <noreply@example.com>",
  APP_URL: "https://meterline.example.com",
};

function makeJsonRequest(url: string, body: unknown, ip = "198.51.100.7"): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-vercel-forwarded-for": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function createSharedIntakeRpcMock(overrides?: {
  rateAllowed?: boolean;
  budgetAllowed?: boolean;
  rpcError?: string;
}): SupabaseRpcClientLike & {
  reconcileCalls: Array<{ id: string; actual: number | null }>;
  reserveCalls: number;
} {
  const state = {
    reconcileCalls: [] as Array<{ id: string; actual: number | null }>,
    reserveCalls: 0,
  };
  return {
    get reconcileCalls() {
      return state.reconcileCalls;
    },
    get reserveCalls() {
      return state.reserveCalls;
    },
    async rpc(fn, args = {}) {
      if (overrides?.rpcError) {
        return { data: null, error: { message: overrides.rpcError } };
      }
      if (fn === "check_and_increment_rate_limit") {
        if (overrides?.rateAllowed === false) {
          return {
            data: {
              allowed: false,
              current_count: 2,
              remaining: 0,
              retry_after_seconds: 42,
              window_start: "2026-12-23T10:00:00.000Z",
            },
            error: null,
          };
        }
        return {
          data: {
            allowed: true,
            current_count: 1,
            remaining: 1,
            retry_after_seconds: 0,
            window_start: "2026-12-23T10:00:00.000Z",
          },
          error: null,
        };
      }
      if (fn === "reserve_ai_budget") {
        state.reserveCalls += 1;
        if (overrides?.budgetAllowed === false) {
          return {
            data: {
              allowed: false,
              reservation_id: null,
              day_utc: "2026-12-23",
              daily_limit_usd: 1.0,
              reserved_or_spent_usd: 1.0,
              remaining_usd: 0,
              reason: "Daily AI intake spending limit has been reached.",
            },
            error: null,
          };
        }
        return {
          data: {
            allowed: true,
            reservation_id: "00000000-0000-4000-8000-000000000111",
            day_utc: "2026-12-23",
            daily_limit_usd: 1.0,
            reserved_or_spent_usd: 0.01,
            remaining_usd: 0.99,
            reason: null,
          },
          error: null,
        };
      }
      if (fn === "reconcile_ai_budget") {
        const actualRaw = args.p_actual_cost_usd;
        const actual =
          actualRaw === null || actualRaw === undefined
            ? null
            : Number(actualRaw);
        state.reconcileCalls.push({
          id: String(args.p_reservation_id),
          actual,
        });
        return {
          data: {
            ok: true,
            status: actual === null ? "retained" : "reconciled",
            already_processed: false,
            reservation_id: String(args.p_reservation_id),
            day_utc: "2026-12-23",
            daily_limit_usd: 1.0,
            reserved_or_spent_usd: actual === null ? 0.01 : actual,
            remaining_usd: actual === null ? 0.99 : 1.0 - actual,
          },
          error: null,
        };
      }
      return { data: null, error: { message: `Unexpected RPC: ${fn}` } };
    },
  };
}

describe("Day 5 — Gemini intake with shared Supabase RPCs (mocked)", () => {
  it("fails closed in production when Supabase is not configured", async () => {
    const res = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      {
        env: {
          NODE_ENV: "production",
          LLM_API_KEY: "test-gemini-secret-key",
        },
      },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("BUDGET_BACKEND_UNAVAILABLE");
    expect(body.fallbackToManual).toBe(true);
  });

  it("fails closed in production when IP_HASH_SALT is missing", async () => {
    const rpcClient = createSharedIntakeRpcMock();
    const res = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      {
        env: { ...PROD_ENV, IP_HASH_SALT: "" },
        supabaseClient: rpcClient,
      },
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("BUDGET_BACKEND_UNAVAILABLE");
  });

  it("rejects oversized request bodies with 413 before calling Gemini or RPCs", async () => {
    const rpcClient = createSharedIntakeRpcMock();
    const oversized = JSON.stringify({ description: "a".repeat(20_000) });
    const res = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", oversized),
      { env: PROD_ENV, supabaseClient: rpcClient },
    );
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.code).toBe("PAYLOAD_TOO_LARGE");
    expect(rpcClient.reserveCalls).toBe(0);
  });

  it("uses shared atomic RPCs and reports supabase_atomic / isGloballyEnforced: true", async () => {
    const rpcClient = createSharedIntakeRpcMock();
    const mockGemini = (): GeminiClientLike => ({
      models: {
        async generateContent() {
          return {
            text: VALID_GEMINI_JSON,
            usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 150 },
          };
        },
      },
    });

    const res = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      { env: PROD_ENV, supabaseClient: rpcClient, clientFactory: mockGemini },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.metadata.budget.accountingMode).toBe("supabase_atomic");
    expect(body.metadata.budget.isGloballyEnforced).toBe(true);
    expect(rpcClient.reserveCalls).toBe(1);
    expect(rpcClient.reconcileCalls).toHaveLength(1);
    expect(rpcClient.reconcileCalls[0]?.actual).toBeGreaterThan(0);
  });

  it("retains the reservation (actualCostUsd: null) when Gemini times out or omits usage metadata", async () => {
    const rpcClient = createSharedIntakeRpcMock();
    const timeoutGemini = (): GeminiClientLike => ({
      models: {
        async generateContent() {
          const err = new Error("Request aborted");
          err.name = "AbortError";
          throw err;
        },
      },
    });

    const res = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      { env: PROD_ENV, supabaseClient: rpcClient, clientFactory: timeoutGemini },
    );

    expect(res.status).toBe(504);
    expect(rpcClient.reconcileCalls).toEqual([
      { id: "00000000-0000-4000-8000-000000000111", actual: null },
    ]);
  });

  it("returns 429 on shared rate-limit exhaustion and budget exhaustion, 503 when RPC fails", async () => {
    const rateLimited = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      {
        env: PROD_ENV,
        supabaseClient: createSharedIntakeRpcMock({ rateAllowed: false }),
      },
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get("Retry-After")).toBe("42");

    const budgetExceeded = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      {
        env: PROD_ENV,
        supabaseClient: createSharedIntakeRpcMock({ budgetAllowed: false }),
      },
    );
    expect(budgetExceeded.status).toBe(429);

    const dbDown = await handleWorkloadIntakeRequest(
      makeJsonRequest("http://localhost/api/workload-intake", {
        description: "100k gpt-6.3-astra chat calls per month",
      }),
      {
        env: PROD_ENV,
        supabaseClient: createSharedIntakeRpcMock({ rpcError: "connection refused" }),
      },
    );
    expect(dbDown.status).toBe(503);
  });

  it("keeps conservative reservation and sets isGloballyEnforced: false when reconciliation is retained, not_found, or throws", async () => {
    const validGemini = (): GeminiClientLike => ({
      models: {
        async generateContent() {
          return {
            text: VALID_GEMINI_JSON,
            usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 150 },
          };
        },
      },
    });

    const makeReconcileClient = (
      mode: "retained" | "not_found" | "throw",
    ): SupabaseRpcClientLike => ({
      async rpc(fn) {
        if (fn === "check_and_increment_rate_limit") {
          return {
            data: {
              allowed: true,
              current_count: 1,
              remaining: 1,
              retry_after_seconds: 0,
              window_start: "2026-12-23T10:00:00.000Z",
            },
            error: null,
          };
        }
        if (fn === "reserve_ai_budget") {
          return {
            data: {
              allowed: true,
              reservation_id: "00000000-0000-4000-8000-000000000222",
              day_utc: "2026-12-23",
              daily_limit_usd: 1.0,
              reserved_or_spent_usd: 0.02,
              remaining_usd: 0.98,
              reason: null,
            },
            error: null,
          };
        }
        if (mode === "throw") {
          throw new Error("reconcile connection dropped");
        }
        if (mode === "retained") {
          return {
            data: {
              ok: true,
              status: "retained",
              already_processed: false,
              reservation_id: "00000000-0000-4000-8000-000000000222",
              day_utc: "2026-12-23",
              daily_limit_usd: 1.0,
              reserved_or_spent_usd: 0.02,
              remaining_usd: 0.98,
            },
            error: null,
          };
        }
        return {
          data: {
            ok: false,
            status: "not_found",
            already_processed: false,
            reservation_id: "00000000-0000-4000-8000-000000000222",
            day_utc: null,
            daily_limit_usd: null,
            reserved_or_spent_usd: null,
            remaining_usd: null,
          },
          error: null,
        };
      },
    });

    for (const mode of ["retained", "not_found", "throw"] as const) {
      const res = await handleWorkloadIntakeRequest(
        makeJsonRequest("http://localhost/api/workload-intake", {
          description: "100k gpt-6.3-astra chat calls per month",
        }),
        {
          env: PROD_ENV,
          supabaseClient: makeReconcileClient(mode),
          clientFactory: validGemini,
        },
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.metadata.budget).toEqual({
        dailyLimitUsd: 1.0,
        reservedOrSpentUsd: 0.02,
        remainingUsd: 0.98,
        accountingMode: "supabase_atomic",
        isGloballyEnforced: false,
      });
    }
  });
});

describe("Day 5 — Public shareable reports (mocked)", () => {
  it("generates CSPRNG slugs, recomputes totals server-side, and strips workload IDs/PII", async () => {
    const slugA = generatePublicReportSlug();
    const slugB = generatePublicReportSlug();
    expect(isValidPublicReportSlug(slugA)).toBe(true);
    expect(slugA).not.toBe(slugB);
    expect(isValidPublicReportSlug("short")).toBe(false);
    expect(isValidPublicReportSlug("bad/slug?with=chars")).toBe(false);

    const computed = computeSanitizedReportFromWorkloads([SAMPLE_WORKLOAD]);
    expect(computed.ok).toBe(true);

    let insertedRow: Record<string, unknown> | null = null;
    const mockDb: ReportsDbClientLike = {
      async rpc() {
        return {
          data: {
            allowed: true,
            current_count: 1,
            remaining: 19,
            retry_after_seconds: 0,
            window_start: "2026-12-23T10:00:00.000Z",
          },
          error: null,
        };
      },
      async insertPublicReport(row) {
        insertedRow = row as unknown as Record<string, unknown>;
        return {
          data: {
            id: "rep-1",
            public_slug: row.public_slug,
            expires_at: row.expires_at,
          },
          error: null,
        };
      },
    };

    const res = await handleCreateReportRequest(
      makeJsonRequest("http://localhost/api/reports", {
        workloads: [SAMPLE_WORKLOAD],
        // Malicious client totals must be ignored completely.
        monthlySavings: 9999999,
      }),
      { env: PROD_ENV, dbClient: mockDb, nowMs: Date.parse("2026-12-23T10:00:00Z") },
    );

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(isValidPublicReportSlug(body.slug)).toBe(true);
    expect(body.summary.monthlySavings).not.toBe(9999999);
    expect(JSON.stringify(body)).not.toContain("private-customer-support-bot");
    expect(insertedRow).not.toBeNull();
  });

  it("treats expired and revoked reports as unavailable", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    expect(
      isReportUnavailable(
        { expires_at: "2026-12-22T12:00:00Z", revoked_at: null },
        now,
      ),
    ).toBe(true);
    expect(
      isReportUnavailable(
        { expires_at: "2026-12-30T12:00:00Z", revoked_at: "2026-12-23T01:00:00Z" },
        now,
      ),
    ).toBe(true);
    expect(
      isReportUnavailable(
        { expires_at: "2026-12-30T12:00:00Z", revoked_at: null },
        now,
      ),
    ).toBe(false);
  });

  it("returns 503 when Supabase insert fails", async () => {
    const mockDb: ReportsDbClientLike = {
      async rpc() {
        return {
          data: {
            allowed: true,
            current_count: 1,
            remaining: 19,
            retry_after_seconds: 0,
            window_start: "2026-12-23T10:00:00.000Z",
          },
          error: null,
        };
      },
      async insertPublicReport() {
        return { data: null, error: { message: "db error" } };
      },
    };

    const res = await handleCreateReportRequest(
      makeJsonRequest("http://localhost/api/reports", {
        workloads: [SAMPLE_WORKLOAD],
      }),
      { env: PROD_ENV, dbClient: mockDb },
    );
    expect(res.status).toBe(503);
  });
});

describe("Day 5 — Lead capture & Resend email service (mocked)", () => {
  const validSlug = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6";

  function makeLeadsDbMock(options?: {
    rateAllowed?: boolean;
    duplicate?: boolean;
    insertError?: { message: string; code?: string };
    reportSavings?: number;
    throwOnReportLookup?: boolean;
    throwOnInsertRpc?: boolean;
    throwOnUpdateEmailStatus?: boolean;
  }): LeadsDbClientLike & {
    insertedLead: Record<string, unknown> | null;
    insertedCount: number;
    emailStatuses: string[];
  } {
    const state = {
      insertedLead: null as Record<string, unknown> | null,
      insertedCount: 0,
      emailStatuses: [] as string[],
      seenLeads: new Map<string, number>(),
      nextId: 1,
    };
    return {
      get insertedLead() {
        return state.insertedLead;
      },
      get insertedCount() {
        return state.insertedCount;
      },
      get emailStatuses() {
        return state.emailStatuses;
      },
      async rpc(fn, args = {}) {
        if (fn === "check_and_increment_rate_limit") {
          return {
            data: {
              allowed: options?.rateAllowed ?? true,
              current_count: 1,
              remaining: 9,
              retry_after_seconds: options?.rateAllowed === false ? 300 : 0,
              window_start: "2026-12-23T10:00:00.000Z",
            },
            error: null,
          };
        }
        if (fn === "insert_lead_if_not_recent_duplicate") {
          if (options?.throwOnInsertRpc) {
            throw new Error("insert rpc connection dropped");
          }
          if (options?.insertError) {
            return { data: null, error: options.insertError };
          }
          if (options?.duplicate) {
            return {
              data: { inserted: false, duplicate: true, lead_id: "dup-1" },
              error: null,
            };
          }
          const email = String(args.p_email ?? "");
          const intent = String(args.p_intent ?? "");
          const reportId = args.p_report_id ? String(args.p_report_id) : "null";
          const windowSec = Number(args.p_dedup_window_seconds ?? 86400);
          const nowMs = args.p_now_utc
            ? Date.parse(String(args.p_now_utc))
            : Date.now();
          const key = `${email}|${intent}|${reportId}`;
          const prevMs = state.seenLeads.get(key);
          if (prevMs !== undefined && nowMs - prevMs < windowSec * 1000) {
            return {
              data: { inserted: false, duplicate: true, lead_id: "dup-existing" },
              error: null,
            };
          }
          const id = `lead-uuid-${state.nextId}`;
          state.nextId += 1;
          state.seenLeads.set(key, nowMs);
          state.insertedCount += 1;
          state.insertedLead = {
            email: args.p_email,
            name: args.p_name,
            company: args.p_company,
            intent: args.p_intent,
            monthly_savings_estimate: args.p_monthly_savings_estimate,
            report_id: args.p_report_id,
            ip_hash: args.p_ip_hash,
            consent_given: args.p_consent_given,
          };
          return {
            data: { inserted: true, duplicate: false, lead_id: id },
            error: null,
          };
        }
        return { data: null, error: { message: `Unknown RPC: ${fn}` } };
      },
      async findActiveReportBySlug(slug) {
        if (options?.throwOnReportLookup) {
          throw new Error("report lookup failed");
        }
        if (slug !== validSlug) return { data: null, error: null };
        return {
          data: {
            id: "rep-uuid-1",
            public_slug: validSlug,
            summary_json: {
              workloadCount: 1,
              currency: "USD",
              pricingStatus: "complete",
              savingsClassification: "estimate",
              sourceVerificationStatus: "search_summary_only",
              estimateOnly: true,
              currentMonthlyCost: 5000,
              optimizedMonthlyCost: 1500,
              monthlySavings: options?.reportSavings ?? 3500,
              annualSavings: 42000,
              savingsPercent: 70,
              stageSavings: {
                downgrade: 2000,
                caching: 500,
                batch: 200,
                routing: 300,
                capacity: 500,
              },
              committedCapacityAssumptionPercent: 20,
            },
            expires_at: "2027-01-23T10:00:00.000Z",
            revoked_at: null,
          },
          error: null,
        };
      },
      async updateLeadEmailStatus(_id, status) {
        if (options?.throwOnUpdateEmailStatus) {
          throw new Error("status update failed");
        }
        state.emailStatuses.push(status);
      },
    };
  }

  it("saves a valid sales lead with hashed IP, server-verified savings, and sends via Resend", async () => {
    const db = makeLeadsDbMock({ reportSavings: 2400 });
    const sendSpy = vi.fn().mockResolvedValue({ data: { id: "msg_123" }, error: null });
    const emailFactory = (): EmailClientLike => ({ emails: { send: sendSpy } });

    const res = await handleLeadSubmissionRequest(
      makeJsonRequest("http://localhost/api/leads", {
        email: "  Alice@Example.COM ",
        name: "Alice <script>",
        company: "Acme Corp",
        intent: "sales",
        reportSlug: validSlug,
        monthlySavingsEstimate: 999999, // ignored — server uses report savings
        consent: true,
        website: "",
      }, "203.0.113.55"),
      { env: PROD_ENV, dbClient: db, emailClientFactory: emailFactory },
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.emailStatus).toBe("accepted");
    expect(db.insertedLead?.email).toBe("alice@example.com");
    expect(db.insertedLead?.monthly_savings_estimate).toBe(2400);
    expect(db.insertedLead?.ip_hash).toHaveLength(64);
    expect(String(db.insertedLead?.ip_hash)).not.toContain("203.0.113.55");
    expect(db.emailStatuses).toEqual(["sent"]);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(String(sendSpy.mock.calls[0]?.[0]?.html)).toContain("Alice &lt;script&gt;");
  });

  it("preserves the saved lead when Resend fails and never leaks provider secrets", async () => {
    const db = makeLeadsDbMock();
    const failEmail = (): EmailClientLike => ({
      emails: {
        async send() {
          return { data: null, error: { message: "secret provider error re_test_secret_key" } };
        },
      },
    });

    const res = await handleLeadSubmissionRequest(
      makeJsonRequest("http://localhost/api/leads", {
        email: "bob@example.com",
        intent: "notify",
        consent: true,
      }),
      { env: PROD_ENV, dbClient: db, emailClientFactory: failEmail },
    );

    expect(res.status).toBe(201);
    const text = await res.text();
    expect(text).not.toContain("re_test_secret_key");
    expect(db.insertedLead).not.toBeNull();
    expect(db.emailStatuses).toEqual(["failed"]);
  });

  it("rejects invalid email, missing consent, honeypot spam, duplicates, rate limits, and DB errors", async () => {
    const db = makeLeadsDbMock();
    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "not-an-email",
            intent: "notify",
            consent: true,
          }),
          { env: PROD_ENV, dbClient: db },
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "valid@example.com",
            intent: "notify",
            consent: false,
          }),
          { env: PROD_ENV, dbClient: db },
        )
      ).status,
    ).toBe(400);

    // Honeypot: returns benign 202 without inserting anything
    const hpDb = makeLeadsDbMock();
    const hpRes = await handleLeadSubmissionRequest(
      makeJsonRequest("http://localhost/api/leads", {
        email: "bot@example.com",
        intent: "notify",
        consent: true,
        website: "https://spam.example",
      }),
      { env: PROD_ENV, dbClient: hpDb },
    );
    expect(hpRes.status).toBe(202);
    expect(hpDb.insertedLead).toBeNull();

    // Duplicate lead
    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "dup@example.com",
            intent: "notify",
            consent: true,
          }),
          { env: PROD_ENV, dbClient: makeLeadsDbMock({ duplicate: true }) },
        )
      ).status,
    ).toBe(409);

    // Rate limited
    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "rate@example.com",
            intent: "notify",
            consent: true,
          }),
          { env: PROD_ENV, dbClient: makeLeadsDbMock({ rateAllowed: false }) },
        )
      ).status,
    ).toBe(429);

    // Database insert error
    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "err@example.com",
            intent: "notify",
            consent: true,
          }),
          {
            env: PROD_ENV,
            dbClient: makeLeadsDbMock({ insertError: { message: "boom" } }),
          },
        )
      ).status,
    ).toBe(503);
  });

  it("escapes HTML and returns skipped when Resend credentials are missing", async () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      "&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;",
    );
    const outcome = await sendLeadEmail({
      to: "user@example.com",
      intent: "notify",
      env: {},
    });
    expect(outcome.status).toBe("skipped");
  });

  it("handles concurrent duplicate submissions (with and without report_id) and allows resubmission after 24h", async () => {
    const t0 = Date.parse("2026-12-23T10:00:00.000Z");
    const db = makeLeadsDbMock();

    // Without report_id: concurrent calls yield one 201 and one 409
    const [a1, a2] = await Promise.all([
      handleLeadSubmissionRequest(
        makeJsonRequest("http://localhost/api/leads", {
          email: "same@example.com",
          intent: "notify",
          consent: true,
        }),
        { env: PROD_ENV, dbClient: db, nowMs: t0 },
      ),
      handleLeadSubmissionRequest(
        makeJsonRequest("http://localhost/api/leads", {
          email: "same@example.com",
          intent: "notify",
          consent: true,
        }),
        { env: PROD_ENV, dbClient: db, nowMs: t0 },
      ),
    ]);
    expect([a1.status, a2.status].sort()).toEqual([201, 409]);

    // After 24h + 1s: allowed again
    const after24h = await handleLeadSubmissionRequest(
      makeJsonRequest("http://localhost/api/leads", {
        email: "same@example.com",
        intent: "notify",
        consent: true,
      }),
      { env: PROD_ENV, dbClient: db, nowMs: t0 + 24 * 60 * 60 * 1000 + 1000 },
    );
    expect(after24h.status).toBe(201);

    // With report_id: concurrent calls yield one 201 and one 409
    const [b1, b2] = await Promise.all([
      handleLeadSubmissionRequest(
        makeJsonRequest("http://localhost/api/leads", {
          email: "same@example.com",
          intent: "sales",
          reportSlug: validSlug,
          consent: true,
        }),
        { env: PROD_ENV, dbClient: db, nowMs: t0 },
      ),
      handleLeadSubmissionRequest(
        makeJsonRequest("http://localhost/api/leads", {
          email: "same@example.com",
          intent: "sales",
          reportSlug: validSlug,
          consent: true,
        }),
        { env: PROD_ENV, dbClient: db, nowMs: t0 },
      ),
    ]);
    expect([b1.status, b2.status].sort()).toEqual([201, 409]);
  });

  it("returns controlled 503 on thrown DB exceptions and preserves saved leads if email status update throws", async () => {
    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "user@example.com",
            intent: "sales",
            reportSlug: validSlug,
            consent: true,
          }),
          { env: PROD_ENV, dbClient: makeLeadsDbMock({ throwOnReportLookup: true }) },
        )
      ).status,
    ).toBe(503);

    expect(
      (
        await handleLeadSubmissionRequest(
          makeJsonRequest("http://localhost/api/leads", {
            email: "user@example.com",
            intent: "notify",
            consent: true,
          }),
          { env: PROD_ENV, dbClient: makeLeadsDbMock({ throwOnInsertRpc: true }) },
        )
      ).status,
    ).toBe(503);

    const statusThrowDb = makeLeadsDbMock({ throwOnUpdateEmailStatus: true });
    const saved = await handleLeadSubmissionRequest(
      makeJsonRequest("http://localhost/api/leads", {
        email: "keep@example.com",
        intent: "notify",
        consent: true,
      }),
      { env: PROD_ENV, dbClient: statusThrowDb },
    );
    expect(saved.status).toBe(201);
    expect(statusThrowDb.insertedCount).toBe(1);
  });
});

describe("Day 5 — Streaming bounded JSON reader & IP trust", () => {
  it("cancels oversized streamed body immediately even with missing or misleading Content-Length", async () => {
    let cancelled = false;
    let chunksPulled = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(64).fill(97)); // 64 bytes of 'a'
      },
      cancel() {
        cancelled = true;
      },
    });

    const req = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "Content-Length": "10" }, // misleadingly small
      body: stream,
      // @ts-expect-error Node fetch supports duplex for streamed bodies
      duplex: "half",
    });

    const result = await readJsonWithSizeLimit(req, 100);
    expect(result).toMatchObject({ ok: false, status: 413 });
    expect(cancelled).toBe(true);
    expect(chunksPulled).toBeLessThanOrEqual(2);
  });

  it("parses valid bounded JSON and rejects malformed UTF-8", async () => {
    const validReq = new Request("http://localhost/api/test", {
      method: "POST",
      body: JSON.stringify({ hello: "world" }),
    });
    expect(await readJsonWithSizeLimit(validReq, 100)).toEqual({
      ok: true,
      data: { hello: "world" },
    });

    const badUtf8Req = new Request("http://localhost/api/test", {
      method: "POST",
      body: new Uint8Array([0xff, 0xfe, 0xfd]),
    });
    expect(await readJsonWithSizeLimit(badUtf8Req, 100)).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("ignores client-supplied x-forwarded-for in production/Vercel and trusts platform headers", () => {
    const spoofed = new Headers({ "x-forwarded-for": "1.2.3.4" });
    expect(getTrustedClientIp(spoofed, { NODE_ENV: "production" })).toBe("local");
    expect(getTrustedClientIp(spoofed, { VERCEL: "1" })).toBe("local");
    expect(getTrustedClientIp(spoofed, { NODE_ENV: "development" })).toBe("1.2.3.4");

    const vercelHeaders = new Headers({
      "x-vercel-forwarded-for": "198.51.100.9, 10.0.0.1",
      "x-forwarded-for": "1.2.3.4",
    });
    expect(getTrustedClientIp(vercelHeaders, { VERCEL: "1" })).toBe("198.51.100.9");
  });
});
