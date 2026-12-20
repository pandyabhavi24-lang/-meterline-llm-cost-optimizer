# Meterline – System Architecture

**Last Updated:** December 20, 2026 (Day 2 Deterministic Cost Engine)

---

## 1. Architectural Goals

- **Deterministic Cost Math:** Token pricing, long-context cliffs, and the 5-stage optimization pipeline live in pure, side-effect-free TypeScript modules (`src/lib/pricing/` and `src/lib/cost-engine/`) covered by unit tests, with zero React, DOM, or AI API dependencies.
- **Strict Input Validation:** All workload parameters, percentages (`0–100`), model IDs, and pricing catalog entries are validated at runtime with Zod (`src/lib/cost-engine/validation.ts`).
- **Pricing Completeness vs. Source Verification (No Silent `$0.00`):** `pricingAvailability` (`"available" | "partial" | "missing"`) is strictly separated from `sourceVerificationStatus` (`"officially_verified" | "search_summary_only" | "conflicting_sources" | "unverified"`). Workloads lacking base pricing return `pricingStatus: "missing_base_pricing"` with `null` monetary fields. If any workload is unpriced, the aggregate portfolio sets `pricingStatus: "incomplete"`, lists `unpricedWorkloadIds`, sets complete portfolio totals to `null`, and exposes separate `pricedOnlyTotals`. Results relying on non-`officially_verified`, partial, conflicting, preview, or committed-capacity assumption data set `estimateOnly: true` and `savingsClassification: "estimate"`.
- **Decimal-Safe Precision:** Intermediate token and split math uses 12-decimal `BigInt` fixed-point arithmetic (`10^-12 USD` picodollars) in `src/lib/pricing/models.ts` without float round-tripping; values are rounded to 2 decimal places strictly in `display`.
- **Deterministic Selection & Allocation:** Exact price ties are broken deterministically (lifecycle, benchmark evidence, preserved optimizations, first-party hosting, then model ID) rather than catalog array order. Smart routing integer allocation uses `floor(total * percent / 100 + 10^-9)` (clamped to `[0, total]`) so repeating decimals like `100 / 3`% on `3` requests yield `1` easy / `2` hard.
- **Server-Side Secret Isolation:** API keys (`LLM_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`) must only be read in server-side Route Handlers or Server Actions and never exposed via `NEXT_PUBLIC_*` variables or client bundles.
- **Deployability:** Stateless Next.js App Router structure compatible with Vercel serverless/edge deployments.

---

## 2. Current Implementation vs. Planned Modules

### Implemented (Day 1)
- `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css` — Root layout, dark-navy/indigo/violet visual system, and initial Meterline landing shell.
- `src/components/ui/` — Reusable UI primitives (`Button`, `Badge`) following shadcn/ui conventions (`cn` utility + Tailwind v4).
- `src/components/landing/` — `Header` and `Hero` components.
- `src/lib/utils/cn.ts` — Tailwind class merging utility.
- `src/test/` — Vitest + React Testing Library setup and Day 1 smoke tests.

### Implemented (Day 2)
- `src/lib/cost-engine/types.ts` — Shared TypeScript domain contracts (`ModelPricing`, `Workload`, `CostEngineOptions`, `ExecutionSegment`, `StageOutcome`, `WorkloadCostBreakdown`, `CostEngineResult`).
- `src/lib/pricing/pricing-data.ts` — Static typed catalog of the 17 documented models from `PRICING_SOURCES.md` and `MODEL_TIERS.md`, representing unknown/approximate/unconfirmed rates explicitly as `null`.
- `src/lib/pricing/models.ts` — Catalog lookup, eligibility/context-cliff rate resolution, `BigInt` fixed-point decimal helpers, and exact execution-segment cost calculators.
- `src/lib/cost-engine/validation.ts` — Zod v4 schemas validating model catalogs, workloads, percentages (`0–100`), non-negative counts, model existence, and duplicate IDs.
- `src/lib/cost-engine/optimizations/` — Pure stage modules: `downgrade.ts`, `caching.ts`, `batch.ts`, `routing.ts`, and `capacity.ts`.
- `src/lib/cost-engine/calculator.ts` — Deterministic orchestrator returning unrounded totals, per-stage costs/savings, per-workload breakdowns, warnings, and a 2-decimal `display` summary.
- `src/test/cost-engine.test.ts` — 27 deterministic cost-engine unit tests with controlled fixtures and `MODEL_CATALOG` integrity checks (30 total tests across 3 test files including Day 1 tests).

### Planned (Day 3+ — Not Yet Implemented)
- `src/components/workload/` — Interactive workload configuration & AI-assisted workload intake UI.
- `src/components/results/` — Cost breakdown table, savings comparison cards, and recommendation explanations.
- `src/app/api/` — Server-side route handlers for AI workload parsing, lead capture/persistence (Supabase), and report emails (Resend).

---

## 3. Deterministic 5-Stage Optimization Pipeline (No Double Counting)

> **Pricing-Verification Notice:** The Day 2 pricing audit found **0 of 17** catalogued models officially verified against directly opened live provider pricing pages. The pipeline therefore operates on catalogued pricing carrying explicit `sourceVerificationStatus` classifications (`"officially_verified" | "search_summary_only" | "conflicting_sources" | "unverified"`). When source verification is incomplete, any active model is `partial`/`preview`/`conflicting_sources`, or the committed-capacity assumption is applied, the engine flags results with `estimateOnly: true` and `savingsClassification: "estimate"`.

Default automatic downgrade and smart-routing recommendations exclude `preview` and `conflicting_sources` models unless `includeUnverifiedAndPreviewModels: true` is explicitly enabled (estimate mode).

Each workload carries explicit `ExecutionSegment` state (`model`, `requestShare`, `requestCount`, `cachedInputShare`, `batchShare`, `stackCacheOnBatch`) through five sequential stages. Every stage operates on the **preceding stage's active segments and cost**, never on the original baseline cost:

```text
Base Spend (Input + Output at catalogued rates with explicit source-verification
            classifications, applying long-context cliffs when exceeded)
  │
  ├──▶ Stage A: Model Downgrade (`downgrade.ts`)
  │      Cheapest eligible catalogued model matching task, context window, and
  │      quality tier. Excludes `preview` and `conflicting_sources` models by
  │      default unless `includeUnverifiedAndPreviewModels: true`. Breaks exact
  │      price ties deterministically (source verification, lifecycle, benchmark
  │      evidence, preserved optimizations, first-party hosting, then model ID).
  │      Skips `must_stay_frontier` workloads.
  │
  ├──▶ Stage B: Prompt Caching (`caching.ts`)
  │      Applies non-null catalogued cached input read rates to repeated input %
  │      only (even when `sourceVerificationStatus` is `search_summary_only` or
  │      `unverified`, and regardless of `pricingAvailability: "partial"` as long
  │      as the required rate is available and caching is enabled). Skips only
  │      unavailable (`null`) or disabled cache capabilities. Never discounts
  │      output tokens; warns on separate cache write/storage fees. Results using
  │      non-officially-verified rates are classified as estimates.
  │
  ├──▶ Stage C: Batch Processing (`batch.ts`)
  │      Applies non-null catalogued batch rates strictly to the 24-hour eligible
  │      request share (even when `sourceVerificationStatus` is
  │      `search_summary_only` or `unverified`, and regardless of
  │      `pricingAvailability: "partial"` as long as batch input/output rates are
  │      available and batch is enabled). Skips only unavailable (`null`,
  │      including `null` long-context batch rates) or disabled batch
  │      capabilities. Respects provider-specific non-stacking restrictions
  │      (e.g., Groq) and avoids unconfirmed batch+cache stacking (only Anthropic
  │      documents stacking in source notes, pending direct official-page
  │      confirmation). Skips batch if it would not reduce cost relative to
  │      Stage B. Results using non-officially-verified rates are classified as
  │      estimates.
  │
  ├──▶ Stage D: Smart Routing (`routing.ts`)
  │      Splits integer requests into easy (default 70%) / hard (30%) subsets,
  │      preserving exact total request count (`easy + hard === monthlyRequests`).
  │      Excludes `preview` and `conflicting_sources` models by default unless
  │      `includeUnverifiedAndPreviewModels: true`. Skips `must_stay_frontier`.
  │      Evaluates easy model using its own catalogued caching/batch capabilities,
  │      warns on unverified rates, decomposes savings into `modelSwitchSavings`
  │      vs. `easyOptimizationDelta`, and measures savings incrementally vs.
  │      Stage C. Reports both `easyModelId` and `hardModelId` clearly.
  │
  └──▶ Stage E: Meterline Committed Capacity (`capacity.ts`)
         Applies the flat 20% assignment assumption exactly once to Stage D spend.
         Explicitly flagged `isAssumption: true` (assignment assumption — not a
         verified provider discount).
```

Invariants maintained by sequential stage calculations and covered by unit tests (no separate runtime equality assertion runs inside the calculator) across calculable, priced workloads (and complete portfolios, or separately within `pricedOnlyTotals` when a portfolio is incomplete):

`currentCost >= afterDowngrade >= afterCaching >= afterBatch >= afterRouting >= finalCost >= 0`

and

`downgradeSavings + cachingSavings + batchSavings + routingSavings + capacitySavings === currentCost - finalCost`.

Distinction between pricing states:
- **Missing pricing (`pricingAvailability: "missing"` / `pricingStatus: "missing_base_pricing"`):** base input/output rate is `null`; workload monetary fields and complete portfolio totals remain `null` (`pricingStatus: "incomplete"`) rather than treating unknown spend as `$0.00`.
- **Partial pricing (`pricingAvailability: "partial"`):** base rates are present, while one or more optional rates (e.g., cache, batch, or long-context batch) are `null`. Partial status does **not** disable optimizations whose required rate is available and non-null; only unavailable (`null`) or disabled capabilities are skipped.
- **Unverified pricing (`sourceVerificationStatus !== "officially_verified"`):** catalogued non-null rates may still be applied, but the workload and portfolio are flagged `estimateOnly: true` and `savingsClassification: "estimate"`.

---

## 4. Planned End-to-End Data Flow (High-Level)

```text
User Input (UI Form or Natural Language Description)
  │
  ├──▶ [Client/Server Validation: Zod (`src/lib/cost-engine/validation.ts`)]
  │
  ├──▶ (Optional AI Intake) POST /api/... ──▶ Server reads LLM_API_KEY ──▶ Structured Workload JSON
  │
  ├──▶ [Pure Cost Engine: `src/lib/cost-engine/calculator.ts`] ──▶ Ranked Breakdown & Warnings
  │
  └──▶ (Optional Report/Save) POST /api/... ──▶ Server reads SUPABASE_* / RESEND_API_KEY
```

---

## 5. Security & Environment Boundaries

- Secrets are listed in `.env.example` as empty placeholders.
- `.gitignore` excludes `.env*` files.
- Client components only receive validated, non-sensitive display data and public pricing metadata.
