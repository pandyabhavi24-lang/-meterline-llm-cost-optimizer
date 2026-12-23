# Meterline – System Architecture

**Last Updated:** December 23, 2026 (Local Implementation Verified — Deployment Pending)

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

### Implemented (Day 3)
- `src/lib/calculator/draft.ts` — String-backed form draft helpers, UI labels, `formatUsd` (`null` -> `"Unavailable"`), `CostEngineValidationError` field-error mapping, and SSR-safe `localStorage` helpers validated through `validateWorkloads`.
- `src/components/workload/workload-form.tsx`, `src/components/workload/workload-list.tsx`, `src/components/workload/calculator-workspace.tsx` — Manual multi-workload intake form, workload list with edit/remove/confirm-clear-all, `useSyncExternalStore` browser persistence (with `UNAVAILABLE_STORAGE_SENTINEL` preserving in-memory drafts when storage is unavailable).
- `src/components/results/calculation-results.tsx` — Deterministic results view consuming `CostEngineResult.display`, surfacing pricing completeness, savings classification, source verification status, 20% committed-capacity assignment assumption, `pricedOnly` subset for incomplete portfolios, and engine warnings.
- `src/app/calculator/page.tsx` — Static `/calculator` route linked from the landing page hero CTA and header.
- **Plain-English Workload Intake (Gemini Extraction Only):**
  - `src/lib/ai/intake-schema.ts` — Request schema (`<= 2,000` chars), Gemini structured output schema, provenance enum (`explicit | inferred | defaulted | missing`), and normalization reusing `createWorkloadSchema` / `validateWorkloads` from `src/lib/cost-engine/validation.ts`.
  - `src/lib/ai/intake-limits.ts` — Input-length check, per-client sliding-window rate limiter, conservative pre-request worst-case cost estimator using `gemini-3.1-flash-lite` pricing (`$0.25/1M` input, `$1.50/1M` output incl. thinking, `search_summary_only`), fail-closed daily budget validation (`0 < AI_DAILY_BUDGET_USD < 5.00`, default `$1.00`), atomic reservation, and token usage reconciliation.
  - `src/lib/ai/gemini-intake.ts` — Server-only `@google/genai` client calling `gemini-3.1-flash-lite` with standard lowercase JSON Schema `responseJsonSchema`, `ThinkingLevel.MINIMAL`, `maxOutputTokens: 1024`, `temperature: 0`, and 15-second `AbortController` timeout.
  - `src/lib/ai/intake-handler.ts` & `src/app/api/workload-intake/route.ts` — `POST /api/workload-intake` endpoint returning extracted fields + provenance + metadata or safe structured errors with `fallbackToManual: true`.
  - `src/components/workload/plain-english-intake.tsx` — Plain-English intake textarea, example description, loading/error states, editable review screen with provenance badges, and manual fallback. Never auto-adds unreviewed AI output.

### Boundary Between AI Intake and Cost Engine
- **Gemini (`gemini-3.1-flash-lite`)** = natural-language workload parameter extraction only.
- **Deterministic TypeScript Cost Engine (`src/lib/cost-engine/`)** = all cost calculations, optimization decisions, and savings classifications.

### Spending-Cap & Rate-Limit Durability Limitation
- Because no durable shared database or KV store (e.g., Supabase, Redis) is configured in this repository yet, both the sliding-window rate limiter and the UTC daily spending ledger are **process-local in-memory structures** (`accountingMode: "process_local"`, `isGloballyEnforced: false`).
- They enforce limits within a single running Node.js server process and fail closed on invalid budget configuration (`>= $5.00`, `<= 0`, or non-numeric), but they do **not** provide a globally enforced hard daily cap across server restarts, multiple worker processes, or serverless instances.

### Implemented (Day 4 — Executive Dashboard & Analytics)
- `src/lib/dashboard/analytics.ts` — Pure presentation/analytics helpers strictly reusing `CostEngineResult.display`, `MODEL_CATALOG`, `isModelEligibleForWorkload`, `calculateBaseCost`, and `compareCandidateModels` (zero duplicate cost math):
  - `getSmartCta(result)` — Threshold-based CTA (`> $1,000/mo` sales, `< $50/mo` notify-me, `$50–$1,000/mo` standard review; returns `null` for incomplete/unpriced runs).
  - `buildSavingsChartModel(result)` — Stage savings bar model derived from `result.display` (returns `available: false` when pricing is incomplete so missing data is never plotted as `$0`).
  - `hasValidSavingsPercent(result)` — Ensures savings percentage renders only when `pricingStatus === "complete"` and `currentMonthlyCost > 0`.
  - `buildWorkloadModelComparison(workload, breakdown, catalog)` — Top-3 eligible GA model comparison ranked strictly on unoptimized base monthly spend respecting `qualityRequirement`, task support, context window, and default exclusion of `preview`/`conflicting_sources` models.
  - `buildSanitizedPublicReportSummary(result)` — Anonymized summary omitting workload IDs, raw descriptions, PII, and secrets.
- `src/components/results/savings-chart.tsx` — Zero-dependency accessible horizontal bar chart with hover/focus readout, assumption styling for Stage E, and empty/incomplete states.
- `src/components/results/model-comparison.tsx` — Per-workload top-3 base-rate comparison table with workload tabs, verification/evidence badges, and honest limitation notes.
- `src/components/results/smart-cta.tsx` — Smart threshold CTA card with explicit placeholder disclosures (no fake lead capture or email backend).
- `src/components/results/report-preview.tsx` — Privacy-safe read-only summary preview explaining why persistent public report URLs are deferred (no URL-encoded user data or fake secure IDs).
- `src/components/results/calculation-results.tsx` — Upgraded executive dashboard integrating KPI cards, incomplete/estimate-only banners, `SavingsChart`, 5-stage breakdown table with applied/skipped status, `SmartCta`, `ModelComparison`, collapsible per-workload stage explanations, warnings, and `ReportPreview`.

### Public Report Sharing Architecture Decision
- Persistent shareable public reports are **deferred** because no database or KV backend (e.g., Supabase) is configured yet.
- Encoding workload parameters or financials into URL query strings is intentionally avoided to prevent exposing private user data and trusting unvalidated client-side numbers.
- Once backend persistence is added, reports should store only the sanitized `SanitizedPublicReportSummary` payload behind unguessable server-generated identifiers.

### Implemented (Day 5 — Supabase Foundation, Security Hardening, Reports, Leads & Email)
- Dependencies installed: `@supabase/supabase-js` (`^2.121.0`) and `resend` (`^6.51.2`).
- `supabase/migrations/20261223154600_day5_foundation.sql` — Timestamped SQL migration defining:
  - Tables: `public_reports`, `leads`, `ai_daily_budget`, `ai_budget_reservations`, `api_rate_limits` with RLS enabled and default-deny grants (`revoke all` from `public`, `anon`, `authenticated`; access granted only to `service_role`).
  - Atomic PostgreSQL RPCs (`SECURITY DEFINER`, fixed `search_path = pg_catalog, public`, `service_role` execute-only):
    1. `reserve_ai_budget` (`FOR UPDATE` row lock; denies when `reserved_or_spent_usd >= effective_limit` or `new_total > effective_limit`; prevents silently raising an already-enforced lower cap).
    2. `reconcile_ai_budget` (idempotent; preserves un-clamped actual provider cost even when exceeding reservation/limit; retains reservation when `p_actual_cost_usd` is `null`).
    3. `check_and_increment_rate_limit` (`FOR UPDATE` fixed-window counter in UTC).
    4. `insert_lead_if_not_recent_duplicate` (`pg_advisory_xact_lock` rolling 24-hour deduplication on `(email, intent, report_id)` including `report_id IS NULL`).
  - UTC used for daily budget days and rate-limit windows; salted SHA-256 `ip_hash` only (no raw IP storage).
- `src/lib/db/supabase-server.ts` — Server-only Supabase client helper (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`), salted IP hashing (`hashClientIp`), and fail-closed typed RPC wrappers (`reserveAiBudgetRpc`, `reconcileAiBudgetRpc`, `checkAndIncrementRateLimitRpc`, `insertLeadIfNotRecentDuplicateRpc`) that catch thrown exceptions and reject malformed DB payloads.
- `src/lib/security/request-security.ts` — Bounded streaming JSON body reader (`readJsonWithSizeLimit` using `request.body.getReader()`, immediate `reader.cancel()` on overflow → `413`, strict UTF-8 decode → `400`), Vercel-safe IP trust (`x-vercel-forwarded-for` → `x-real-ip` in production/Vercel; `x-forwarded-for` allowed only in local dev/tests), fail-closed production `IP_HASH_SALT` check, `APP_URL`, and `REPORT_TTL_DAYS` helpers.
- `src/lib/ai/intake-handler.ts` — Wired to atomic Supabase RPCs when configured, **failing closed (`503`) in production** if Supabase or `IP_HASH_SALT` is missing (zero production fallback to in-memory ledger). Enforces an atomic pre-request reservation cap strictly below `$5/day` (not an absolute guarantee that actual provider charges cannot exceed `$5`). Sets `isGloballyEnforced: true` only when reconciliation returns `ok: true`, `status: "reconciled"`, and a valid positive daily limit; otherwise keeps the conservative reservation snapshot with `isGloballyEnforced: false`.
- `src/lib/reports/{report-service,reports-handler}.ts`, `src/app/api/reports/route.ts`, `src/app/reports/[slug]/page.tsx` — Public shareable report creation (`POST /api/reports`) with Zod validation, server-side deterministic recomputation (never trusting client totals), PII/workload-ID removal via `buildSanitizedPublicReportSummary()`, 192-bit CSPRNG URL-safe slug, expiration/revocation (`404`), and dynamic Next.js 16 `cacheComponents`-compatible read-only page using `connection()` + `<Suspense>`.
- `src/lib/email/resend.ts` — Server-only Resend wrapper with HTML escaping, plain-text fallback, optional internal high-value lead alert, and honest status reporting (`accepted`, `skipped`, `failed`).
- `src/lib/leads/{lead-schema,leads-handler}.ts`, `src/app/api/leads/route.ts`, `src/components/results/lead-capture-form.tsx` — Lead capture with Zod validation, explicit consent, honeypot field, hashed-IP rate limiting, atomic 24-hour deduplication, DB-first persistence before email delivery, and controlled `503` handling on thrown DB errors.
- `src/components/results/report-preview.tsx` — Shareable link creation, copy/open controls, and optional `"Email report link"` form.
- `src/components/results/smart-cta.tsx` — Connected `sales` (`> $1,000/mo`) and `notify` (`< $50/mo`) CTAs to `LeadCaptureForm`.

### Pending External Provisioning (Not Yet Live)
- Applying `supabase/migrations/20261223154600_day5_foundation.sql` to a live Supabase project, verifying a sender domain in Resend, configuring production env vars in Vercel, and executing live end-to-end smoke + Lighthouse audits against the deployed URL.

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
