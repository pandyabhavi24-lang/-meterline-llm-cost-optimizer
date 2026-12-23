# Meterline – Testing Strategy & Verification Plan

**Last Updated:** December 23, 2026 (Local Implementation Verified — External Live Tests Pending)

---

## 1. Testing Stack

- **Unit & Component Tests:** Vitest (`vitest run`) + `@testing-library/react` + `@testing-library/dom` + `jsdom`
- **Static Type Checking:** TypeScript (`npm run typecheck` / `tsc --noEmit`)
- **Linting:** ESLint (`npm run lint`)
- **Build Verification:** Next.js production build (`npm run build`)
- **CI Enforcement:** `.github/workflows/ci.yml` runs all four gates on every push and pull request to `main`.

---

## 2. Day 1 Test Coverage

- `src/test/landing.test.tsx`: Smoke tests verifying that the Day 1 Meterline landing page renders the brand identity (`Meterline`), subtitle (`LLM Cost Optimizer`), hero headline, product summary, and placeholder CTA.
- `src/test/utils.test.ts`: Unit tests verifying the `cn` class-merging utility.

*(Historical note from Day 1; all tests below are executed as part of the current 8-file, 95-test local Vitest run.)*

---

## 3. Day 2 Cost Engine Test Coverage

- `src/test/cost-engine.test.ts` (27 deterministic unit tests using controlled pricing fixtures with independent expected values plus `MODEL_CATALOG` integrity validation — zero live API calls; 30 total tests across 3 test files including `src/test/utils.test.ts` (1) and `src/test/landing.test.tsx` (2). No tests were added or executed during this documentation-only correction):
  1. Base input and output token cost accuracy.
  2. Model downgrade selects the cheapest eligible catalogue model for the task and quality requirement.
  3. Frontier-only (`must_stay_frontier`) workloads are never downgraded or routed.
  4. Prompt caching uses non-null catalogued cached input read rates (even when `sourceVerificationStatus` is `search_summary_only` or `unverified`; such calculations are marked as estimates) and never discounts output tokens.
  5. Batch processing discounts apply only to the eligible 24-hour request portion using non-null catalogued batch rates (even when `sourceVerificationStatus` is `search_summary_only` or `unverified`; such calculations are marked as estimates) while synchronous requests keep existing rates.
  6. Smart routing selects eligible catalogue models, preserves exact integer request counts (including odd totals such as `1,001`), and reports both `easyModelId` and `hardModelId` clearly.
  7. Meterline committed-capacity 20% discount is applied exactly once as the final stage and flagged as an assignment assumption.
  8. Full 5-stage pipeline prevents double counting and decomposes Stage D savings into `modelSwitchSavings` and `easyOptimizationDelta`.
  9. Missing/`null` or disabled cache or batch rates skip the corresponding optimization and emit warnings (non-null rates with `search_summary_only` or `unverified` status may still be applied as estimates).
  10. Zod validation rejects invalid percentages (`<0` or `>100`), negative usage, non-integer request counts, `NaN`, `Infinity`, unknown model IDs, and duplicate workload IDs.
  11. Non-stacking batch vs. caching rules (e.g., Groq) skip batch when caching is already cheaper than non-stackable batch input rates.
  12. Missing base pricing (`null`) returns `null` monetary values (never `$0.00`) and marks the portfolio `incomplete`.
  13. Long-context cliff rates (e.g., OpenAI `>272K` input tokens) trigger automatically and skip missing/`null` long-context batch pricing with a warning.
  14. `MODEL_CATALOG` passes Zod schema integrity checks, confirming **0 of 17** entries are marked `officially_verified`, preserving DeepSeek's 2-model lineup, Groq non-stacking flags and `conflicting_sources` status, Gemini 4 `effectiveUntil` metadata, and explicit `null`/`false` entries for approximate/unconfirmed capabilities and long-context batch rates.
  15. Mixed priced and unpriced workloads keep complete portfolio totals `null` while reporting separate `pricedOnlyTotals`.
  16. Zero-request and zero-token workloads remain valid when base pricing is available (`pricingAvailability !== "missing"`).
  17. Fractional smart routing allocates `3` requests at `100 / 3`% deterministically (`easy = 1`, `hard = 2`, total `3`).
  18. Smart routing skips cleanly at boundary splits (`0%` and `100%`).
  19. Zod cross-field validation rejects invalid calendar dates (`2026-02-29`, `2026-99-99`), contradictory cache/batch stacking flags, cached rates above base input without opt-in, and incomplete long-context pricing definitions.
  20. Deterministic tie-breaking prefers catalogue optimization support over catalog array order.
  21. Multi-workload aggregate reconciliation confirms stage-by-stage costs, savings, annual savings, and savings percentage.
  22. Separates `pricingAvailability` from `sourceVerificationStatus` and labels `search_summary_only` results as `estimate`.
  23. Excludes `conflicting_sources` and `preview` models from default automatic downgrade/routing recommendations.
  24. Allows `preview` and `conflicting_sources` models (fixture exercises a `preview` model with `unverified` status) only when `includeUnverifiedAndPreviewModels: true` (estimate mode).
  25. Flags `conflicting_sources` current models as `estimateOnly` with explicit conflict warnings.
  26. Rejects `officially_verified` without `dateLastVerified` in Zod validation.
  27. Confirms default `MODEL_CATALOG` runs exclude Groq conflicting and Qwen preview models from recommendations.

---

## 4. Day 3 Calculator & Plain-English Intake Test Coverage

- `src/test/calculator.test.tsx` (9 tests): form rendering with all 9 `Workload` fields and `MODEL_CATALOG` options, multi-workload addition matching `result.display`, edit/remove/confirm-clear-all, `validateWorkloads` error messages (decimal requests, negative values, out-of-range %, blank numeric inputs, duplicate IDs), `localStorage` save/restore, corrupted/invalid storage recovery, unavailable-storage in-memory persistence, SSR safety (`renderToString`), and missing pricing rendered as `"Unavailable"` instead of `"$0.00"`.
- `src/test/intake.test.tsx` (17 tests, Gemini SDK and `fetch` mocked strictly in tests — originally 13 on Day 3, expanded in subsequent iterations):
  1. Lowercase standard JSON Schema types emitted for `responseJsonSchema`.
  2. Valid extraction response + usage metadata budget reconciliation + secret non-leakage.
  3. Missing/ambiguous fields return `status: "needs_clarification"` with `null` values marked `"missing"`.
  4. Invalid JSON returned by Gemini returns `502 MALFORMED_OUTPUT` with `fallbackToManual: true`.
  5. Invalid model IDs rejected against `MODEL_CATALOG` (`502 VALIDATION_FAILED`).
  6. Invalid `taskType` and `qualityRequirement` enum values rejected.
  7. Empty input and excessively long input (`> 2,000` chars) rejected with `400 INVALID_REQUEST`.
  8. Missing `LLM_API_KEY` returns `503 AI_NOT_CONFIGURED` with `fallbackToManual: true`.
  9. Provider timeout (`504 PROVIDER_TIMEOUT`) and failure (`502 PROVIDER_ERROR`) without leaking secrets.
  10. Server-side rate limiting (`429 RATE_LIMITED` + `Retry-After` header).
  11. Fail-closed invalid daily budget (`>= $5.00` -> `503 INVALID_BUDGET_CONFIG`) and exceeded daily cap (`429 BUDGET_EXCEEDED`).
  12. Frontend review-before-confirmation flow with `Explicit`, `Inferred`, and `Defaulted` badges and editable fields before confirming.
  13. Manual fallback remains fully usable when AI intake fails or is unconfigured.

---

## 5. Day 4 Executive Dashboard Test Coverage

- `src/test/dashboard.test.tsx` (8 tests — originally 7 on Day 4, plus stage-share percentage precision formatting; updated on Day 5 for interactive lead capture and shareable report controls):
  1. Empty state when no workloads have been calculated.
  2. Exact `result.display` KPI metrics, valid savings %, and accessible 5-stage savings chart (including keyboard focus readout on Stage E assumption bar).
  3. Zero-baseline workload hides savings % (`Percentage N/A`) and shows zero-savings chart notice.
  4. Incomplete/missing pricing hides savings chart and Smart CTA, shows `"Unavailable"` and `"Percentage unavailable"`, and keeps `pricedOnly` subset separate.
  5. Smart CTA thresholds (`< $50` notify, `$50–$1,000` standard, `> $1,000` sales) plus explicit placeholder workflow disclosure.
  6. Top-3 model comparison respects `qualityRequirement` (`must_stay_frontier` keeps frontier-only) and excludes `preview` and `conflicting_sources` models (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`).
  7. Sanitized public report summary excludes workload IDs and renders `"Sharing deferred"` with no fake share links.

---

## 6. Day 5 Supabase Foundation Tests (Static & Mocked Only)

- `src/test/supabase-foundation.test.ts` (12 unit/static tests — **NOT** live Supabase integration tests):
  1. Static migration check confirming all 5 tables exist with RLS enabled and `anon`/`authenticated`/`public` access revoked.
  2. Static constraint check verifying `< $5.00` daily budget CHECK, UTC accounting, foreign keys, and 64-char hex `ip_hash` (no raw IP columns).
  3. Static RPC security check verifying `SECURITY DEFINER`, fixed `search_path = pg_catalog, public`, `for update` row locks, `pg_advisory_xact_lock`, removal of permanent unique index, `>= v_effective_limit` check, and `service_role`-only `EXECUTE` grants on all 4 RPCs.
  4. Server-only helper config validation (missing/invalid `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` fail closed).
  5. Browser guard check refusing execution when `window` is defined.
  6. Deterministic salted SHA-256 IP hashing (`hashClientIp`).
  7. Mocked atomic budget reservation, exhaustion, and concurrent `Promise.all` reservation test (cannot overspend).
  8. Mocked idempotent reconciliation test (including `actualCostUsd: null` retaining the reservation, and un-clamped actual cost exceeding the reservation causing the next reservation to be denied).
  9. Mocked UTC fixed-window rate-limit boundary test.
  10. Client-side input validation test ensuring invalid inputs fail before calling `rpc`.
  11. Thrown exception handling across all 3 budget/rate-limit RPC wrappers.
  12. Malformed database response rejection (no silent coercion to `0`/`false`, handles `not_found`).

---

## 7. Day 5–6 API, Reports, Leads, Email & Security Tests (Mocked Only)

- `src/test/day5-integration.test.ts` (19 unit/mocked integration tests — **NOT** live external API tests):
  1. Gemini intake fails closed (`503`) in production when Supabase is not configured.
  2. Gemini intake fails closed (`503`) in production when `IP_HASH_SALT` is missing.
  3. Oversized intake payload rejected with `413 PAYLOAD_TOO_LARGE` before calling RPCs or Gemini.
  4. Shared atomic RPC path reports `accountingMode: "supabase_atomic"` and `isGloballyEnforced: true`.
  5. Gemini timeout retains reservation (`actualCostUsd: null`).
  6. Shared rate-limit exhaustion (`429`), budget exhaustion (`429`), and RPC error (`503`).
  7. Conservative reservation snapshot with `isGloballyEnforced: false` when reconciliation returns `retained`, `not_found`, or throws.
  8. Report creation generates unique CSPRNG slugs, recomputes totals server-side (ignores tampered client totals), and strips workload IDs/PII.
  9. Expiration and revocation helper (`isReportUnavailable`) marks expired/revoked reports unavailable.
  10. Report creation returns `503` on Supabase insert failure.
  11. Valid sales lead saves hashed IP, server-verified savings from report slug, escapes HTML, and accepts Resend send.
  12. Resend failure preserves saved lead (`email_status: "failed"`) without leaking provider secrets.
  13. Invalid email (`400`), missing consent (`400`), honeypot (`202` with zero DB write), duplicate (`409`), rate limit (`429`), and DB error (`503`).
  14. HTML escaping and `skipped` outcome when Resend credentials are missing.
  15. Concurrent duplicate submissions (with and without `report_id`) yield one `201` and one `409`, and resubmission succeeds after 24 hours.
  16. Thrown DB exceptions return controlled `503`, while throwing on `updateLeadEmailStatus` preserves the saved lead (`201`).
  17. Streaming bounded JSON reader cancels oversized body immediately even with missing/misleading `Content-Length`.
  18. Valid bounded JSON parses and malformed UTF-8 is rejected (`400`).
  19. IP header trust ignores client-supplied `x-forwarded-for` in production/Vercel and trusts `x-vercel-forwarded-for` / `x-real-ip`.

---

## 8. Test Inventory Summary

Executed locally via `npm test` (`vitest run`): **8 test files, 95 tests passed, 0 failed**:

| File | Tests | Category |
| :--- | :---: | :--- |
| `src/test/utils.test.ts` | 1 | Unit |
| `src/test/landing.test.tsx` | 2 | Component |
| `src/test/cost-engine.test.ts` | 27 | Unit (deterministic fixtures) |
| `src/test/calculator.test.tsx` | 9 | Component / Unit (`localStorage` mocked) |
| `src/test/intake.test.tsx` | 17 | Mocked integration (Gemini SDK & `fetch`) |
| `src/test/dashboard.test.tsx` | 8 | Component / Unit |
| `src/test/supabase-foundation.test.ts` | 12 | Static SQL + Mocked RPC unit |
| `src/test/day5-integration.test.ts` | 19 | Mocked integration (RPCs, Resend, Gemini, streaming & IP trust) |

- **Live external integration tests (Supabase, Resend, Gemini API, Vercel, Lighthouse):** Not yet executed (pending real credentials and live deployment).

---

## 8. Known Gaps (Live Verification Pending)

- Live end-to-end Gemini API smoke verification when a real `LLM_API_KEY` is configured (outside CI).
- Live PostgreSQL / Supabase integration tests verifying real `FOR UPDATE` row-level locking, RLS denial for `anon`/`authenticated`, and concurrent RPC calls after migration deployment.
- Live Resend email delivery verification after domain verification.
- Deployed Vercel smoke tests and Lighthouse / visual browser audits at `375px`, `768px`, `1280px`, and `1440px`.
