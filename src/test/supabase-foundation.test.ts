// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkAndIncrementRateLimitRpc,
  getSupabaseServerClient,
  hashClientIp,
  reconcileAiBudgetRpc,
  reserveAiBudgetRpc,
  resetSupabaseServerClientForTests,
  resolveSupabaseServerConfig,
  type SupabaseRpcClientLike,
} from "@/lib/db/supabase-server";

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/20261223154600_day5_foundation.sql",
);

const migrationSql = readFileSync(MIGRATION_PATH, "utf8");

/**
 * In-memory simulator mirroring the PostgreSQL RPC semantics from
 * `20261223154600_day5_foundation.sql` for deterministic unit testing.
 *
 * NOTE: These are MOCKED unit tests — NOT live Supabase integration tests.
 */
function createMockLedgerRpcClient(): SupabaseRpcClientLike & {
  getBudget(dayUtc: string): { limit: number; spent: number } | undefined;
  getReservation(id: string): {
    dayUtc: string;
    reserved: number;
    actual: number | null;
    status: "reserved" | "reconciled" | "retained";
  } | undefined;
} {
  const budgets = new Map<string, { limit: number; spent: number }>();
  const reservations = new Map<
    string,
    {
      dayUtc: string;
      reserved: number;
      actual: number | null;
      status: "reserved" | "reconciled" | "retained";
    }
  >();
  const rateLimits = new Map<string, number>();
  let nextId = 1;

  return {
    getBudget: (dayUtc) => budgets.get(dayUtc),
    getReservation: (id) => reservations.get(id),
    async rpc(fn, args = {}) {
      if (fn === "reserve_ai_budget") {
        const maxCost = Number(args.p_max_cost_usd);
        const dailyLimit = Number(args.p_daily_limit_usd);
        const dayUtc = String(args.p_day_utc ?? "2026-12-23");

        if (!Number.isFinite(maxCost) || maxCost < 0 || maxCost >= 5) {
          return { data: null, error: { message: "Invalid p_max_cost_usd" } };
        }
        if (!Number.isFinite(dailyLimit) || dailyLimit <= 0 || dailyLimit >= 5) {
          return { data: null, error: { message: "Invalid p_daily_limit_usd" } };
        }

        const current = budgets.get(dayUtc) ?? { limit: dailyLimit, spent: 0 };
        const effectiveLimit = Math.min(current.limit, dailyLimit);
        const newTotal = Number((current.spent + maxCost).toFixed(6));

        if (current.spent >= effectiveLimit || newTotal > effectiveLimit) {
          budgets.set(dayUtc, current);
          return {
            data: {
              allowed: false,
              reservation_id: null,
              day_utc: dayUtc,
              daily_limit_usd: effectiveLimit,
              reserved_or_spent_usd: current.spent,
              remaining_usd: Math.max(
                0,
                Number((effectiveLimit - current.spent).toFixed(6)),
              ),
              reason: "Daily AI intake spending limit has been reached.",
            },
            error: null,
          };
        }

        const id = `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`;
        nextId += 1;
        budgets.set(dayUtc, { limit: effectiveLimit, spent: newTotal });
        reservations.set(id, {
          dayUtc,
          reserved: maxCost,
          actual: null,
          status: "reserved",
        });

        return {
          data: {
            allowed: true,
            reservation_id: id,
            day_utc: dayUtc,
            daily_limit_usd: effectiveLimit,
            reserved_or_spent_usd: newTotal,
            remaining_usd: Math.max(
              0,
              Number((effectiveLimit - newTotal).toFixed(6)),
            ),
            reason: null,
          },
          error: null,
        };
      }

      if (fn === "reconcile_ai_budget") {
        const reservationId = String(args.p_reservation_id ?? "");
        const actualRaw = args.p_actual_cost_usd;
        const actual =
          actualRaw === null || actualRaw === undefined
            ? null
            : Number(actualRaw);

        const res = reservations.get(reservationId);
        if (!res) {
          return {
            data: {
              ok: false,
              status: "not_found",
              already_processed: false,
              reservation_id: reservationId,
              day_utc: null,
              daily_limit_usd: null,
              reserved_or_spent_usd: null,
              remaining_usd: null,
            },
            error: null,
          };
        }

        const budget = budgets.get(res.dayUtc)!;
        if (res.status === "reconciled" || res.status === "retained") {
          return {
            data: {
              ok: true,
              status: res.status,
              already_processed: true,
              reservation_id: reservationId,
              day_utc: res.dayUtc,
              daily_limit_usd: budget.limit,
              reserved_or_spent_usd: budget.spent,
              remaining_usd: Math.max(
                0,
                Number((budget.limit - budget.spent).toFixed(6)),
              ),
            },
            error: null,
          };
        }

        if (actual === null) {
          res.status = "retained";
          return {
            data: {
              ok: true,
              status: "retained",
              already_processed: false,
              reservation_id: reservationId,
              day_utc: res.dayUtc,
              daily_limit_usd: budget.limit,
              reserved_or_spent_usd: budget.spent,
              remaining_usd: Math.max(
                0,
                Number((budget.limit - budget.spent).toFixed(6)),
              ),
            },
            error: null,
          };
        }

        const delta = actual - res.reserved;
        budget.spent = Math.max(0, Number((budget.spent + delta).toFixed(6)));
        res.actual = actual;
        res.status = "reconciled";

        return {
          data: {
            ok: true,
            status: "reconciled",
            already_processed: false,
            reservation_id: reservationId,
            day_utc: res.dayUtc,
            daily_limit_usd: budget.limit,
            reserved_or_spent_usd: budget.spent,
            remaining_usd: Math.max(
              0,
              Number((budget.limit - budget.spent).toFixed(6)),
            ),
          },
          error: null,
        };
      }

      if (fn === "check_and_increment_rate_limit") {
        const key = String(args.p_bucket_key ?? "");
        const maxReq = Number(args.p_max_requests);
        const windowSec = Number(args.p_window_seconds);
        const nowIso = String(args.p_now_utc ?? "2026-12-23T10:00:05.000Z");
        const nowMs = Date.parse(nowIso);
        const windowStartSec = Math.floor(nowMs / 1000 / windowSec) * windowSec;
        const windowStartIso = new Date(windowStartSec * 1000).toISOString();
        const compositeKey = `${key}|${windowStartIso}|${windowSec}`;
        const count = rateLimits.get(compositeKey) ?? 0;

        if (count >= maxReq) {
          const retryAfter = Math.max(
            1,
            Math.ceil((windowStartSec + windowSec) - nowMs / 1000),
          );
          return {
            data: {
              allowed: false,
              current_count: count,
              remaining: 0,
              retry_after_seconds: retryAfter,
              window_start: windowStartIso,
            },
            error: null,
          };
        }

        const nextCount = count + 1;
        rateLimits.set(compositeKey, nextCount);
        return {
          data: {
            allowed: true,
            current_count: nextCount,
            remaining: Math.max(0, maxReq - nextCount),
            retry_after_seconds: 0,
            window_start: windowStartIso,
          },
          error: null,
        };
      }

      return { data: null, error: { message: `Unknown RPC: ${fn}` } };
    },
  };
}

describe("Supabase SQL migration static structure (not live DB)", () => {
  it("defines all five required tables with RLS enabled and default-deny grants", () => {
    const tables = [
      "public_reports",
      "leads",
      "ai_daily_budget",
      "ai_budget_reservations",
      "api_rate_limits",
    ];

    for (const table of tables) {
      expect(migrationSql).toContain(`create table if not exists public.${table}`);
      expect(migrationSql).toContain(
        `alter table public.${table} enable row level security;`,
      );
      expect(migrationSql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated;`,
      );
      expect(migrationSql).toContain(
        `grant select, insert, update, delete on table public.${table} to service_role;`,
      );
    }
  });

  it("enforces < $5 daily budget cap, UTC accounting, foreign keys, and hashed IP-only columns", () => {
    expect(migrationSql).toContain("daily_limit_usd > 0 and daily_limit_usd < 5.000000");
    expect(migrationSql).toContain("references public.public_reports (id) on delete set null");
    expect(migrationSql).toContain("references public.ai_daily_budget (day_utc) on delete restrict");
    expect(migrationSql).toContain("ip_hash text null");
    expect(migrationSql).toContain("char_length(ip_hash) = 64");
    expect(migrationSql).toContain("timezone('utc', now())");
    expect(migrationSql).not.toMatch(/\braw_ip\b|\bip_address\b/i);
  });

  it("defines all three atomic RPC functions with SECURITY DEFINER, safe search_path, row locks, and restricted execute", () => {
    const signatures = [
      "public.reserve_ai_budget(numeric, numeric, date, text)",
      "public.reconcile_ai_budget(uuid, numeric)",
      "public.check_and_increment_rate_limit(text, integer, integer, timestamptz)",
    ];

    for (const sig of signatures) {
      expect(migrationSql).toContain(
        `revoke all on function ${sig}\n  from public, anon, authenticated;`,
      );
      expect(migrationSql).toContain(
        `grant execute on function ${sig}\n  to service_role;`,
      );
    }

    expect(migrationSql.match(/security definer/g)?.length).toBe(4);
    expect(
      migrationSql.match(/set search_path = pg_catalog, public/g)?.length,
    ).toBe(4);
    expect(migrationSql.match(/for update;/g)?.length).toBeGreaterThanOrEqual(4);
    expect(migrationSql).toContain("insert_lead_if_not_recent_duplicate");
    expect(migrationSql).toContain("pg_advisory_xact_lock");
    expect(migrationSql).toContain("v_budget.reserved_or_spent_usd >= v_effective_limit");
    expect(migrationSql).not.toContain("leads_unique_email_intent_report_idx");
  });
});

describe("Supabase server-only helper (unit tests)", () => {
  afterEach(() => {
    resetSupabaseServerClientForTests();
  });

  it("fails closed when SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing or invalid", () => {
    expect(resolveSupabaseServerConfig({})).toEqual({
      ok: false,
      error: "Missing SUPABASE_URL environment variable.",
    });
    expect(
      resolveSupabaseServerConfig({
        SUPABASE_URL: "not-a-url",
        SUPABASE_SERVICE_ROLE_KEY: "test-key",
      }),
    ).toEqual({
      ok: false,
      error: "SUPABASE_URL must be a valid URL.",
    });
    expect(
      resolveSupabaseServerConfig({
        SUPABASE_URL: "https://example.supabase.co",
      }),
    ).toEqual({
      ok: false,
      error: "Missing SUPABASE_SERVICE_ROLE_KEY environment variable.",
    });
    expect(() => getSupabaseServerClient({})).toThrow(/Missing SUPABASE_URL/);
  });

  it("refuses to run when window is defined (browser guard)", () => {
    vi.stubGlobal("window", {});
    try {
      expect(() =>
        getSupabaseServerClient({
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "test-key",
        }),
      ).toThrow(/cannot be used in browser/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hashes client IP addresses deterministically with a salt", () => {
    const h1 = hashClientIp("203.0.113.10", "salt-a");
    const h2 = hashClientIp("203.0.113.10", "salt-a");
    const h3 = hashClientIp("203.0.113.10", "salt-b");

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(() => hashClientIp("", "salt-a")).toThrow();
    expect(() => hashClientIp("203.0.113.10", "")).toThrow();
  });
});

describe("Atomic budget and rate-limit RPC wrappers (mocked unit tests)", () => {
  it("reserves budget, prevents exhaustion, and handles concurrent calls without overspending", async () => {
    const client = createMockLedgerRpcClient();
    const results = await Promise.all([
      reserveAiBudgetRpc(client, {
        maxCostUsd: 0.4,
        dailyLimitUsd: 1.0,
        dayUtc: "2026-12-23",
        providerModel: "gemini-3.1-flash-lite",
      }),
      reserveAiBudgetRpc(client, {
        maxCostUsd: 0.4,
        dailyLimitUsd: 1.0,
        dayUtc: "2026-12-23",
      }),
      reserveAiBudgetRpc(client, {
        maxCostUsd: 0.4,
        dailyLimitUsd: 1.0,
        dayUtc: "2026-12-23",
      }),
    ]);

    expect(results.every((r) => r.ok)).toBe(true);
    const allowed = results.filter((r) => r.ok && r.data.allowed);
    const blocked = results.filter((r) => r.ok && !r.data.allowed);

    expect(allowed).toHaveLength(2);
    expect(blocked).toHaveLength(1);
    expect(client.getBudget("2026-12-23")?.spent).toBe(0.8);
  });

  it("reconciles idempotently and retains reservations when actual cost is null", async () => {
    const client = createMockLedgerRpcClient();
    const r1 = await reserveAiBudgetRpc(client, {
      maxCostUsd: 0.5,
      dailyLimitUsd: 1.0,
      dayUtc: "2026-12-23",
    });
    expect(r1.ok && r1.data.allowed).toBe(true);
    const id1 = r1.ok ? r1.data.reservationId! : "";

    const rec1 = await reconcileAiBudgetRpc(client, {
      reservationId: id1,
      actualCostUsd: 0.12,
    });
    expect(rec1.ok).toBe(true);
    if (rec1.ok) {
      expect(rec1.data.status).toBe("reconciled");
      expect(rec1.data.alreadyProcessed).toBe(false);
      expect(rec1.data.reservedOrSpentUsd).toBe(0.12);
    }

    // Second reconciliation call must be idempotent and never double-adjust.
    const rec1Again = await reconcileAiBudgetRpc(client, {
      reservationId: id1,
      actualCostUsd: 0.01,
    });
    expect(rec1Again.ok).toBe(true);
    if (rec1Again.ok) {
      expect(rec1Again.data.alreadyProcessed).toBe(true);
      expect(rec1Again.data.reservedOrSpentUsd).toBe(0.12);
    }

    // Failed/timed-out request with null actual cost must retain reservation.
    const r2 = await reserveAiBudgetRpc(client, {
      maxCostUsd: 0.3,
      dailyLimitUsd: 1.0,
      dayUtc: "2026-12-23",
    });
    const id2 = r2.ok ? r2.data.reservationId! : "";
    const rec2 = await reconcileAiBudgetRpc(client, {
      reservationId: id2,
      actualCostUsd: null,
    });
    expect(rec2.ok).toBe(true);
    if (rec2.ok) {
      expect(rec2.data.status).toBe("retained");
      expect(rec2.data.reservedOrSpentUsd).toBe(0.42);
    }

    // Actual cost exceeding reservation must NOT be clamped, and future
    // reservations must be denied once spent >= effective daily limit.
    const r3 = await reserveAiBudgetRpc(client, {
      maxCostUsd: 0.1,
      dailyLimitUsd: 1.0,
      dayUtc: "2026-12-23",
    });
    const id3 = r3.ok ? r3.data.reservationId! : "";
    const rec3 = await reconcileAiBudgetRpc(client, {
      reservationId: id3,
      actualCostUsd: 0.9, // pushes total from 0.42 -> 1.32 (> $1.00 limit)
    });
    expect(rec3.ok).toBe(true);
    if (rec3.ok) {
      expect(rec3.data.status).toBe("reconciled");
      expect(rec3.data.reservedOrSpentUsd).toBe(1.32);
      expect(rec3.data.remainingUsd).toBe(0);
    }
    const denied = await reserveAiBudgetRpc(client, {
      maxCostUsd: 0,
      dailyLimitUsd: 1.0,
      dayUtc: "2026-12-23",
    });
    expect(denied.ok && !denied.data.allowed).toBe(true);
  });

  it("enforces rate-limit boundaries across requests within a UTC window", async () => {
    const client = createMockLedgerRpcClient();
    const first = await checkAndIncrementRateLimitRpc(client, {
      bucketKey: "intake:abc123",
      maxRequests: 2,
      windowSeconds: 60,
      nowUtcIso: "2026-12-23T10:00:15.000Z",
    });
    const second = await checkAndIncrementRateLimitRpc(client, {
      bucketKey: "intake:abc123",
      maxRequests: 2,
      windowSeconds: 60,
      nowUtcIso: "2026-12-23T10:00:20.000Z",
    });
    const third = await checkAndIncrementRateLimitRpc(client, {
      bucketKey: "intake:abc123",
      maxRequests: 2,
      windowSeconds: 60,
      nowUtcIso: "2026-12-23T10:00:25.000Z",
    });
    const nextWindow = await checkAndIncrementRateLimitRpc(client, {
      bucketKey: "intake:abc123",
      maxRequests: 2,
      windowSeconds: 60,
      nowUtcIso: "2026-12-23T10:01:05.000Z",
    });

    expect(first.ok && first.data.allowed && first.data.remaining === 1).toBe(true);
    expect(second.ok && second.data.allowed && second.data.remaining === 0).toBe(true);
    expect(third.ok && !third.data.allowed && third.data.retryAfterSeconds === 35).toBe(true);
    expect(nextWindow.ok && nextWindow.data.allowed).toBe(true);
  });

  it("rejects invalid inputs before calling Supabase RPC", async () => {
    const rpcSpy = vi.fn();
    const spyClient: SupabaseRpcClientLike = { rpc: rpcSpy };

    expect(
      await reserveAiBudgetRpc(spyClient, {
        maxCostUsd: -0.1,
        dailyLimitUsd: 1,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reserveAiBudgetRpc(spyClient, {
        maxCostUsd: 0.1,
        dailyLimitUsd: 5.0,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reserveAiBudgetRpc(spyClient, {
        maxCostUsd: 0.1,
        dailyLimitUsd: 0,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reconcileAiBudgetRpc(spyClient, {
        reservationId: "   ",
        actualCostUsd: 0.1,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reconcileAiBudgetRpc(spyClient, {
        reservationId: "00000000-0000-4000-8000-000000000001",
        actualCostUsd: -0.01,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(spyClient, {
        bucketKey: "",
        maxRequests: 10,
        windowSeconds: 60,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(spyClient, {
        bucketKey: "intake:abc",
        maxRequests: 0,
        windowSeconds: 60,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(spyClient, {
        bucketKey: "intake:abc",
        maxRequests: 10,
        windowSeconds: 90_000,
      }),
    ).toMatchObject({ ok: false });

    expect(rpcSpy).not.toHaveBeenCalled();
  });

  it("returns ok: false when any RPC throws an exception", async () => {
    const throwingClient: SupabaseRpcClientLike = {
      async rpc() {
        throw new Error("network timeout");
      },
    };

    expect(
      await reserveAiBudgetRpc(throwingClient, {
        maxCostUsd: 0.1,
        dailyLimitUsd: 1.0,
        dayUtc: "2026-12-23",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reconcileAiBudgetRpc(throwingClient, {
        reservationId: "00000000-0000-4000-8000-000000000001",
        actualCostUsd: 0.05,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(throwingClient, {
        bucketKey: "intake:abc123",
        maxRequests: 5,
        windowSeconds: 60,
      }),
    ).toMatchObject({ ok: false });
  });

  it("rejects malformed database responses instead of coercing missing fields", async () => {
    const makeStaticClient = (data: unknown): SupabaseRpcClientLike => ({
      async rpc() {
        return { data, error: null };
      },
    });

    // reserve_ai_budget malformed payloads
    expect(
      await reserveAiBudgetRpc(makeStaticClient({ allowed: "yes" }), {
        maxCostUsd: 0.1,
        dailyLimitUsd: 1.0,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await reserveAiBudgetRpc(
        makeStaticClient({
          allowed: true,
          reservation_id: "res-1",
          day_utc: "2026-12-23",
          daily_limit_usd: null,
          reserved_or_spent_usd: 0.1,
          remaining_usd: 0.9,
        }),
        { maxCostUsd: 0.1, dailyLimitUsd: 1.0 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await reserveAiBudgetRpc(
        makeStaticClient({
          allowed: true,
          reservation_id: "",
          day_utc: "2026-12-23",
          daily_limit_usd: 1.0,
          reserved_or_spent_usd: 0.1,
          remaining_usd: 0.9,
        }),
        { maxCostUsd: 0.1, dailyLimitUsd: 1.0 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await reserveAiBudgetRpc(
        makeStaticClient({
          allowed: true,
          reservation_id: "res-1",
          day_utc: "not-a-date",
          daily_limit_usd: 1.0,
          reserved_or_spent_usd: 0.1,
          remaining_usd: 0.9,
        }),
        { maxCostUsd: 0.1, dailyLimitUsd: 1.0 },
      ),
    ).toMatchObject({ ok: false });

    // reconcile_ai_budget malformed payloads
    expect(
      await reconcileAiBudgetRpc(
        makeStaticClient({ ok: "true", status: "reconciled" }),
        { reservationId: "res-1", actualCostUsd: 0.05 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await reconcileAiBudgetRpc(
        makeStaticClient({
          ok: true,
          status: "reconciled",
          daily_limit_usd: "invalid",
        }),
        { reservationId: "res-1", actualCostUsd: 0.05 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await reconcileAiBudgetRpc(
        makeStaticClient({
          ok: false,
          status: "not_found",
          already_processed: false,
          reservation_id: "res-missing",
          day_utc: null,
          daily_limit_usd: null,
          reserved_or_spent_usd: null,
          remaining_usd: null,
        }),
        { reservationId: "res-missing", actualCostUsd: 0.05 },
      ),
    ).toMatchObject({
      ok: true,
      data: { ok: false, status: "not_found" },
    });

    // check_and_increment_rate_limit malformed payloads
    expect(
      await checkAndIncrementRateLimitRpc(
        makeStaticClient({
          allowed: 1,
          current_count: 1,
          remaining: 4,
          retry_after_seconds: 0,
          window_start: "2026-12-23T10:00:00.000Z",
        }),
        { bucketKey: "intake:abc", maxRequests: 5, windowSeconds: 60 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(
        makeStaticClient({
          allowed: true,
          current_count: -1,
          remaining: 4,
          retry_after_seconds: 0,
          window_start: "2026-12-23T10:00:00.000Z",
        }),
        { bucketKey: "intake:abc", maxRequests: 5, windowSeconds: 60 },
      ),
    ).toMatchObject({ ok: false });
    expect(
      await checkAndIncrementRateLimitRpc(
        makeStaticClient({
          allowed: true,
          current_count: 1,
          remaining: 4,
          retry_after_seconds: 0,
          window_start: "",
        }),
        { bucketKey: "intake:abc", maxRequests: 5, windowSeconds: 60 },
      ),
    ).toMatchObject({ ok: false });
  });
});
