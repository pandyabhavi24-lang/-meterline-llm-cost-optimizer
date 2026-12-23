# Meterline – Engineering Build Log

---

## Day 1 — December 18, 2026: Project Foundation, CI/CD & AI Pricing Research

### Work Completed
1. **Repository Inspection & Tooling Configuration:**
   - Inspected existing Next.js 16.5.3 / React 19.3.1 / TypeScript / ESLint / Tailwind CSS v4 setup.
   - Installed runtime dependencies (`zod`, `clsx`, `tailwind-merge`, `lucide-react`) and test tooling (`vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/dom`, `vite-tsconfig-paths`, `@types/node`).
   - Added `typecheck`, `test`, and `test:watch` scripts to `package.json`, configured `vitest.config.mts`, and strengthened `tsconfig.json` strict compiler checks.
2. **Scalable Folder Architecture & Environment Template:**
   - Scaffolded `src/app/api/`, `src/components/{ui,landing,workload,results}/`, `src/lib/{pricing,validation,utils}/`, `src/types/`, and `src/test/`.
   - Created `.env.example` with server-side secret placeholders (`LLM_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `APP_URL`).
3. **GitHub Actions CI Workflow:**
   - Created `.github/workflows/ci.yml` targeting `push` and `pull_request` on `main`, using Node.js 24 LTS, npm caching, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
4. **Pricing & Benchmark Research:**
   - Authored `PRICING_SOURCES.md` covering 6 providers (OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, Groq) with December 18, 2026 pricing, caching, batch discounts, context limits, and documented provider gaps (DeepSeek's 2-model serverless lineup; Groq's hosted open-weight attribution and Enterprise-gated Llama pricing).
   - Authored `MODEL_TIERS.md` grouping models across 6 workload categories using LiveBench 2.0, LMArena (Chatbot Arena), and SWE-bench evidence, marking under-evidenced models as Provisional.
5. **Documentation Skeletons & Day 1 Landing Page:**
   - Created documentation skeletons (`README.md`, `ARCHITECTURE.md`, `BUILD_LOG.md`, `RETRO.md`, `TESTS.md`, `PROMPTS.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `CUSTOMER_CONVERSATIONS.md`, `LANDING_COPY.md`, `METRICS.md`).
   - Built the initial dark-navy/indigo/violet Meterline landing page shell (`Header` and `Hero` with placeholder CTA).
6. **Day 1 Audit & Offline Build Fix:**
   - Removed the `next/font/google` build-time fetch in `src/app/layout.tsx` and configured an offline system font stack in `src/app/globals.css` so `npm run build` succeeds without internet access.
   - Re-verified `gemini-3.1-flash-lite` (Production GA) and confirmed `gemini-4-argon` deprecation (Dec 15, 2026 auto-routing to `gemini-4-carbon`), separating first-party provider models from Groq third-party hosted models in `PRICING_SOURCES.md` and `MODEL_TIERS.md`.

### Hours Spent
- **[USER CONFIRMATION NEEDED]:** `__ hours` (please fill in your actual time spent on Day 1).

### Key Decisions & Learnings
- **[USER CONFIRMATION NEEDED]:** Record your personal architectural takeaways, surprises from the December 2026 pricing audit (e.g., short/long context cliffs, upcoming Gemini 4 cache write surcharges, DeepSeek peak/off-peak windows), and any blockers encountered.

### Next Planned Steps (Day 2)
- Implement `src/types/` domain interfaces and `src/lib/validation/` Zod schemas.
- Encode verified `PRICING_SOURCES.md` data into `src/lib/pricing/` and build deterministic cost-engine unit tests.

---

## Day 2 — December 20, 2026: Deterministic LLM Cost Calculation Engine

### Work Completed
1. **Day 1 Audit & Pricing-Integrity Audit:**
   - Audited `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `ARCHITECTURE.md`, `TESTS.md`, `BUILD_LOG.md`, `package.json`, and existing Day 1 tests.
   - A follow-up read-only pricing-integrity audit confirmed that **0 of 17** catalog entries have been directly opened and confirmed on their live official provider pricing pages; accordingly, **0 of 17** models are marked `officially_verified` (OpenAI, Anthropic, and Google entries are marked `search_summary_only`; Mistral, DeepSeek, and Qwen Preview entries are marked `unverified`; both Groq GPT-OSS entries are marked `conflicting_sources`).
   - Marked approximate or unconfirmed capabilities explicitly unavailable (`null` / `false`) in code and documented the classifications in `PRICING_SOURCES.md` Sections 5 and 6.
2. **Domain Types, Catalog & Decimal-Safe Math:**
   - Created `src/lib/cost-engine/types.ts` with separate `pricingAvailability` (`"available" | "partial" | "missing"`) and `sourceVerificationStatus` (`"officially_verified" | "search_summary_only" | "conflicting_sources" | "unverified"`) fields, plus `estimateOnly` and `savingsClassification` (`"officially_verified" | "estimate" | "unavailable"`).
   - Preserved strict unknown-pricing semantics: missing base prices produce `null` monetary fields (never `$0.00`), and when any workload lacks base pricing, complete portfolio totals and savings percentage remain `null` (`pricingStatus: "incomplete"`) with calculable workloads exposed separately in `pricedOnlyTotals` and `display.pricedOnly`.
   - Created `src/lib/pricing/pricing-data.ts` (`MODEL_CATALOG`, renamed from `VERIFIED_MODELS`) encoding all 17 documented models from `PRICING_SOURCES.md` (preserving DeepSeek's 2-model lineup, Groq's third-party hosted open-weight attribution, explicit `null` long-context batch rates, Anthropic 1-hour cache-write notes, and `effectiveUntil: "2027-01-11"` metadata on `gemini-4-carbon` and `gemini-4-hydrogen` without applying future pricing prematurely).
   - Created `src/lib/pricing/models.ts` with pure 12-decimal `BigInt` fixed-point arithmetic (no intermediate float round-tripping), deterministic integer request allocation (`allocateIntegerRequests`), deterministic model tie-breaking (`compareCandidateModels`), long-context cliff resolution, and exact execution-segment cost calculation.
3. **Zod Runtime Validation:**
   - Created `src/lib/cost-engine/validation.ts` validating model catalogs, workloads, real calendar dates (`isValidCalendarDate`), percentages (`0–100`), integer non-negative request counts, finite non-negative token counts, contradictory cache/batch stacking flags, cached rates above base input without opt-in, incomplete long-context definitions, `officially_verified` requiring `dateLastVerified`, valid model IDs, and duplicate IDs.
4. **5-Stage Sequential Optimization Pipeline & Recommendation Safeguards:**
   - Created `src/lib/cost-engine/optimizations/{downgrade,caching,batch,routing,capacity}.ts` and orchestrator `src/lib/cost-engine/calculator.ts`.
   - Enforced sequential segment state tracking to prevent double counting across downgrade, caching, batch, smart routing (with `modelSwitchSavings` vs. `easyOptimizationDelta` attribution and dual-model `recommendedModels` output), and the flat 20% Meterline committed-capacity assumption.
   - Excluded `preview` and `conflicting_sources` models from default automatic downgrade and routing recommendations unless explicitly opted in via `includeUnverifiedAndPreviewModels: true` (estimate mode).
   - Marked results relying on non-`officially_verified`, partial, conflicting, preview, or committed-capacity assumption data as `estimateOnly: true` / `savingsClassification: "estimate"`.
5. **Automated Tests & Documentation Updates:**
   - Created `src/test/cost-engine.test.ts` with **27** deterministic cost-engine unit tests using controlled fixtures with independent expected values and `MODEL_CATALOG` integrity checks (**30 total tests** across 3 test files including Day 1 tests).
   - Updated `TESTS.md`, `ARCHITECTURE.md`, `PRICING_SOURCES.md`, and `BUILD_LOG.md` while keeping Day 1 history intact.

### Quality Checks (Final Run Reported)
- `npm run lint`: Passed (exit code `0`).
- `npm run typecheck`: Passed (exit code `0`).
- `npm test`: Passed (exit code `0` — 3 test files passed, **27 cost-engine tests / 30 total tests passed**, 0 failed).
- `npm run build`: Passed (exit code `0` — static routes `/` and `/_not-found`).
- `git diff --check`: Passed (exit code `0`; LF→CRLF notices only).

### Hours Spent
- **[USER CONFIRMATION NEEDED]:** `__ hours` (please fill in your actual time spent on Day 2).

### Key Decisions & Learnings
- **[USER CONFIRMATION NEEDED]:** Record your personal takeaways, any surprises from modeling non-stacking/approximate rates, and any blockers encountered.

### Known Issues / Limitations for Review
- **[USER CONFIRMATION NEEDED]:** Review whether `mistral-small-2603` cached read pricing, `ministral-3b-2512` batch pricing, and `qwen/qwen3.8-27b` cache pricing should remain unavailable until exact official figures are re-verified.
- **0 of 17** catalog entries are currently `officially_verified`; direct full-page inspection of the 6 official provider pricing pages is still pending.
- Unresolved **Groq GPT-OSS pricing conflicts** (`openai/gpt-oss-120b`: `$0.33/$0.71/$0.17` vs. `$0.15/$0.60/$0.075`; `openai/gpt-oss-20b`: `$0.17/$0.36/$0.09` vs. `$0.075/$0.30/$0.0375`) and **DeepSeek promo mirror discrepancies** remain unresolved; both Groq GPT-OSS entries are excluded from default recommendations.
- `qwen/qwen3.8-27b` (`preview`) is excluded from default recommendations; `mistral-large-4-0` retains mixed GA/Public Preview source notes; Anthropic 1-hour cache-write notes on `claude-fable-5-2` (`$16.00/1M`) and `claude-haiku-5-5` (`$0.20/1M` ≤100K, `$1.00/1M` >100K) still need direct official-page confirmation.
- Cache write fees (Anthropic, Gemini 4 post-Jan 12, 2027, Gemini 3.1 Flash-Lite storage), DeepSeek Peak/Off-Peak UTC splits, `gemini-3.1-flash-lite` audio input rates (`$0.50/1M`), and peak prompt sizes vs. long-context cliffs are warned about rather than modeled; `effectiveUntil` warns but does not yet auto-switch future rates.
- Long-context batch rates for OpenAI (`>272K`) and `claude-haiku-5-5` (`>100K`) remain explicitly `null`.

### Next Planned Steps (Day 3)
- Connect the deterministic cost engine to interactive workload intake and results UI.

---

## Day 3 — December 22, 2026: Calculator UI, Persistence & Plain-English Workload Intake

### Work Completed
1. **Multi-Workload Calculator UI & Persistence (`/calculator`):**
   - Built `src/lib/calculator/draft.ts`, `src/components/workload/{workload-form,workload-list,calculator-workspace}.tsx`, `src/components/results/calculation-results.tsx`, and static route `src/app/calculator/page.tsx`.
   - Connected directly to `calculateCosts(workloads)` and `validateWorkloads` without modifying the deterministic cost engine or pricing catalog.
   - Added SSR-safe `localStorage` persistence via `useSyncExternalStore` with corruption recovery and `UNAVAILABLE_STORAGE_SENTINEL` so unavailable browser storage preserves in-memory drafts with a warning.
   - Linked the landing page hero CTA and header to `/calculator` and added `src/test/calculator.test.tsx` (9 tests).
2. **Plain-English LLM Workload Intake (`POST /api/workload-intake`):**
   - Installed `@google/genai` (v3.12.0) — the official Google GenAI JS/TS SDK — using `gemini-3.1-flash-lite` (Production GA; pricing in `PRICING_SOURCES.md`: `$0.25/1M` input, `$1.50/1M` output incl. thinking, `search_summary_only`).
   - Built `src/lib/ai/{intake-schema,intake-limits,gemini-intake,intake-handler}.ts` and `src/app/api/workload-intake/route.ts`.
   - Enforced strict structured JSON output via standard lowercase JSON Schema `responseJsonSchema`, `ThinkingLevel.MINIMAL`, `maxOutputTokens: 1024`, `temperature: 0`, and 15s `AbortController` timeout.
   - Reused `createWorkloadSchema` and `validateWorkloads` to reject unknown model IDs and invalid enums; preserved `null` for missing/ambiguous values and returned `status: "needs_clarification"`.
   - Added input length cap (`2,000` chars), sliding-window rate limiting, conservative pre-request cost estimation, and fail-closed configurable daily spending cap (`0 < AI_DAILY_BUDGET_USD < 5.00`, default `$1.00`).
   - Built `src/components/workload/plain-english-intake.tsx` with textarea, example description, loading/error states, editable review screen with `Explicit` / `Inferred` / `Defaulted` / `Missing` provenance badges, confirmation action, and full manual fallback.
   - Added `src/test/intake.test.tsx` (13 mocked tests) and updated `PROMPTS.md`, `ARCHITECTURE.md`, `TESTS.md`, `.env.example`, and `BUILD_LOG.md`.

### Architectural Boundary & Known Limitations
- **Boundary:** Gemini handles plain-English workload extraction only; all cost calculations and optimization decisions remain strictly in `src/lib/cost-engine/`.
- **Spending Cap Durability Limitation:** No durable shared database or KV store is configured in this repository yet. The daily spending ledger and rate limiter are **process-local memory only** (`accountingMode: "process_local"`, `isGloballyEnforced: false`) and do **not** enforce a global cap across server restarts, multiple workers, or serverless instances.
- **Pricing Verification:** `gemini-3.1-flash-lite` intake rates match `PRICING_SOURCES.md` (`search_summary_only`, not yet manually opened on the live page); all 17 `MODEL_CATALOG` entries remain non-`officially_verified`.

---

## Day 4 — December 22, 2026: Executive Dashboard, Analytics & Public Report Preview

### Work Completed
1. **Pure Dashboard Analytics Helpers (`src/lib/dashboard/analytics.ts`):**
   - Added helpers reusing `CostEngineResult.display`, `MODEL_CATALOG`, `isModelEligibleForWorkload`, `calculateBaseCost`, and `compareCandidateModels` with zero duplicate cost calculation logic.
   - Implemented `getSmartCta` (`> $1,000/mo` sales, `< $50/mo` notify-me, `$50–$1,000/mo` standard review; `null` when incomplete), `buildSavingsChartModel`, `hasValidSavingsPercent`, `buildWorkloadModelComparison` (top-3 unoptimized base-rate comparison), and `buildSanitizedPublicReportSummary`.
2. **Dashboard UI Components (`src/components/results/`):**
   - Created `savings-chart.tsx` (zero-dependency accessible horizontal bar chart with hover/focus readout and amber Stage E assumption styling), `model-comparison.tsx` (switchable per-workload top-3 eligible model comparison), `smart-cta.tsx` (threshold CTA with honest placeholder disclosures), and `report-preview.tsx` (privacy-safe anonymized summary preview with sharing deferred).
   - Upgraded `calculation-results.tsx` into a cohesive B2B fintech dark-navy dashboard with KPI hierarchy, valid-only savings %, applied/skipped stage status table, collapsible per-workload stage explanations, and warnings panel.
   - Passed `workloads` from `calculator-workspace.tsx` into `<CalculationResults />`.
3. **Tests & Documentation:**
   - Added `src/test/dashboard.test.tsx` (originally 7 tests; later expanded to 8 tests) covering financial metrics, chart states, zero baseline, incomplete pricing, CTA thresholds, model comparison eligibility, and sanitized report preview.
   - Updated `ARCHITECTURE.md`, `TESTS.md`, and `BUILD_LOG.md`.

### Known Limitations & Deferred Work
- **Public report sharing is deferred:** No database/KV backend is configured yet, so shareable URLs are intentionally not generated (avoiding URL-encoded user data and unvalidated client numbers).
- **Smart CTAs are placeholder workflows:** Live lead capture and email notifications (Supabase/Resend) are not connected yet.
- **Model comparison ranks unoptimized base spend:** Ranks strictly on `calculateBaseCost` before caching, batching, smart routing, and committed capacity; preview and conflicting-source models are excluded by default.
- **Pricing verification:** All 17 `MODEL_CATALOG` entries remain non-`officially_verified`.

---

## Day 5 Step 1 — December 23, 2026: Supabase Database Foundation

### Work Completed
1. **Dependencies:** Installed `@supabase/supabase-js` (`^2.121.0`) and `resend` (`^6.51.2`).
2. **Timestamped SQL Migration:** Created `supabase/migrations/20261223154600_day5_foundation.sql` defining:
   - Tables: `public_reports`, `leads`, `ai_daily_budget`, `ai_budget_reservations`, `api_rate_limits` (RLS enabled, default-deny for `public`/`anon`/`authenticated`, `service_role` only, UTC timestamps, salted `ip_hash` only).
   - Atomic RPCs: `reserve_ai_budget`, `reconcile_ai_budget`, `check_and_increment_rate_limit` (`SECURITY DEFINER`, fixed `search_path = pg_catalog, public`, `for update` row locks, restricted `EXECUTE` grants).
3. **Server-Only Helper:** Added `src/lib/db/supabase-server.ts` with browser guard, env validation, salted IP hashing (`hashClientIp`), and input-validated typed RPC wrappers.
4. **Environment Template:** Updated `.env.example` with server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optional `IP_HASH_SALT` (removed unused `SUPABASE_ANON_KEY`).
5. **Tests & Docs:** Added `src/test/supabase-foundation.test.ts` (10 static/mocked tests) and updated `ARCHITECTURE.md`, `TESTS.md`, and `BUILD_LOG.md`.

## Day 5 Step 2 & Day 6 — December 23, 2026: Full Backend Integration, Reports, Leads, Email & Docs

### Work Completed
1. **Shared Security Helpers (`src/lib/security/request-security.ts`):**
   - Added bounded raw JSON body reader (`readJsonWithSizeLimit` returning `413` before `JSON.parse`), trusted proxy IP extraction, fail-closed production `IP_HASH_SALT` check, salted SHA-256 bucket builder, `APP_URL`, and `REPORT_TTL_DAYS` helpers.
2. **Gemini Intake Hardening (`src/lib/ai/intake-handler.ts`):**
   - Wired `POST /api/workload-intake` to atomic Supabase RPCs (`check_and_increment_rate_limit`, `reserve_ai_budget`, `reconcile_ai_budget`) when configured, **failing closed (`503`) in production** if Supabase or `IP_HASH_SALT` is missing.
   - Kept conservative reservation retention when provider usage metadata is missing/uncertain.
3. **Public Shareable Reports (`POST /api/reports` & `/reports/[slug]`):**
   - Added `src/lib/reports/{report-service,reports-handler}.ts`, `src/app/api/reports/route.ts`, and dynamic Next.js 16 `cacheComponents`-compatible `src/app/reports/[slug]/page.tsx`.
   - Recomputes totals strictly on the server with `calculateCosts()`, strips PII/workload IDs via `buildSanitizedPublicReportSummary()`, uses 192-bit CSPRNG slugs, supports expiration/revocation (`404`), and upgraded `ReportPreview` with copy/open/email controls.
4. **Resend Email Service & Lead Capture (`POST /api/leads`):**
   - Added server-only `src/lib/email/resend.ts` with HTML escaping, plain-text fallback, optional sales alert, and honest `accepted`/`skipped`/`failed` status.
   - Added `src/lib/leads/{lead-schema,leads-handler}.ts`, `src/app/api/leads/route.ts`, and `src/components/results/lead-capture-form.tsx` wired into `SmartCta` (`sales`, `notify`) and `ReportPreview` (`report_email`).
5. **Tests & Documentation:**
   - Added `src/test/day5-integration.test.ts` (originally 13 mocked tests; expanded to 19 after reliability and security fixes) and updated `src/test/dashboard.test.tsx`.
   - Updated `.env.example`, `README.md`, `ARCHITECTURE.md`, `TESTS.md`, `RETRO.md`, and `BUILD_LOG.md`.

### Remaining External Steps (Honestly Disclosed)
- Apply `supabase/migrations/20261223154600_day5_foundation.sql` to a live Supabase project.
- Configure real `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `IP_HASH_SALT`, `LLM_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_URL` in Vercel.
- Run live Supabase/Resend/Gemini smoke tests and Lighthouse audits on the deployed URL.

---

## Day 6 — December 23, 2026: Final Audit, Documentation & Demo Readiness

### Audit Findings
- **Git & secrets:** Clean baseline on `main` (`170b00c`). `.gitignore` ignores `.env*` (except `.env.example`), `.vercel`, `.next/`, and `*.pem`. Zero `NEXT_PUBLIC_` secrets, `console.*` debug statements, or `TODO`/`FIXME` markers found in `src/`.
- **Vercel readiness:** `next.config.ts` uses `cacheComponents: true` and `partialPrefetching: true`; `/reports/[slug]` opts into dynamic rendering with `connection()` + `<Suspense>`. No local filesystem writes. All API routes are serverless-compatible.
- **Security hardening verified (committed in `170b00c`):** Streaming bounded JSON body reader (`request.body.getReader()`), Vercel-only IP header trust in production, fail-closed RPC exception & payload validation, un-clamped actual spend reconciliation, atomic 24-hour lead deduplication (`pg_advisory_xact_lock`), and controlled `503` responses on thrown DB errors.
- **Documentation drift fixed:** Updated stale Day 1/Day 2 labels in `ARCHITECTURE.md`, `TESTS.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `LANDING_COPY.md`, and `METRICS.md`; added end-to-end demo flow and manual Lighthouse instructions in `README.md`.

### External Prerequisites Still Pending
- Apply `supabase/migrations/20261223154600_day5_foundation.sql` to a real Supabase project.
- Configure server-only environment variables in Vercel and verify a Resend sending domain.
- Execute live smoke tests (Supabase, Resend, Gemini) and browser Lighthouse audits (`/` and `/calculator` and a live `/reports/<slug>`).
- Fill in actual personal hours spent, conduct real interviews in `CUSTOMER_CONVERSATIONS.md`, and verify the 17 `MODEL_CATALOG` entries directly on official provider pricing pages.
