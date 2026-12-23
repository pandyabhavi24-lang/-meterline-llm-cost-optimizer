# Meterline – Development Log (`DEVLOG.md`)

**Project:** Meterline – LLM Cost Optimizer
**Repository Status:** Local implementation and automated verification complete; production deployment and live external service verification remain pending.

> **Source Basis:** Compiled strictly from facts already documented in `BUILD_LOG.md`, `ARCHITECTURE.md`, `TESTS.md`, and `RETRO.md`. No working hours, customer interviews, live deployment results, Lighthouse scores, or unverified pricing confirmations are claimed here.

---

## Development Timeline

### Day 1 – December 18, 2026: Project Foundation, CI/CD & Research
- **Features & Files Implemented:**
  - Verified Next.js `16.5.3` / React `19.3.1` / TypeScript / ESLint / Tailwind CSS v4 setup and installed `zod`, `clsx`, `tailwind-merge`, `lucide-react`, plus Vitest / React Testing Library / `jsdom` test tooling.
  - Added `typecheck`, `test`, and `test:watch` scripts in `package.json`, created `vitest.config.mts`, and strengthened strict TypeScript settings in `tsconfig.json`.
  - Scaffolded `src/app/api/`, `src/components/{ui,landing,workload,results}/`, `src/lib/{pricing,validation,utils}/`, `src/types/`, and `src/test/`.
  - Created `.env.example` with server-side secret placeholders and `.github/workflows/ci.yml` (Node.js 24 LTS running `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`).
  - Authored `PRICING_SOURCES.md` (6 providers: OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, Groq), `MODEL_TIERS.md`, and documentation skeletons (`README.md`, `ARCHITECTURE.md`, `BUILD_LOG.md`, `RETRO.md`, `TESTS.md`, `PROMPTS.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `CUSTOMER_CONVERSATIONS.md`, `LANDING_COPY.md`, `METRICS.md`).
  - Built the initial landing page shell (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/components/landing/{header,hero}.tsx`, `src/components/ui/{button,badge}.tsx`).
- **Technical Decisions & Challenges:**
  - Removed the `next/font/google` build-time fetch in `src/app/layout.tsx` and switched to an offline system font stack in `src/app/globals.css` so `npm run build` works without internet access.
  - Re-checked `gemini-3.1-flash-lite` (Production GA), rejected deprecated `gemini-4-argon`, and separated first-party provider models from Groq-hosted third-party open-weight models.
- **Verification:** Initial smoke tests (`src/test/utils.test.ts`, `src/test/landing.test.tsx`).

---

### Day 2 – December 20, 2026: Deterministic Cost Calculation Engine
- **Features & Files Implemented:**
  - `src/lib/cost-engine/types.ts` — Domain contracts separating `pricingAvailability` (`"available" | "partial" | "missing"`) from `sourceVerificationStatus` (`"officially_verified" | "search_summary_only" | "conflicting_sources" | "unverified"`).
  - `src/lib/pricing/pricing-data.ts` — Static `MODEL_CATALOG` encoding 17 documented models (preserving DeepSeek's 2-model lineup, Groq third-party hosting attribution, explicit `null` long-context batch rates, and `effectiveUntil` metadata on Gemini 4 entries).
  - `src/lib/pricing/models.ts` — 12-decimal `BigInt` fixed-point arithmetic, deterministic integer request allocation (`allocateIntegerRequests`), deterministic model tie-breaking (`compareCandidateModels`), and long-context cliff resolution.
  - `src/lib/cost-engine/validation.ts` — Zod runtime validation for catalogs, workloads, calendar dates, percentages (`0–100`), non-negative counts, model existence, and duplicate IDs.
  - `src/lib/cost-engine/optimizations/{downgrade,caching,batch,routing,capacity}.ts` & `src/lib/cost-engine/calculator.ts` — Sequential 5-stage pipeline (Model Downgrade → Prompt Caching → Batch Processing → Smart Routing → 20% Committed-Capacity Assignment Assumption) with explicit `estimateOnly` / `savingsClassification` flags.
  - `src/test/cost-engine.test.ts` — 27 deterministic unit tests using controlled fixtures and `MODEL_CATALOG` integrity checks.
- **Technical Decisions & Challenges:**
  - A pricing-integrity audit confirmed **0 of 17** catalog entries were directly opened on live official provider pricing pages; none are marked `officially_verified`.
  - Unknown base pricing yields `null` monetary fields (never `$0.00`), keeping incomplete portfolio totals `null` while exposing `pricedOnlyTotals` separately.
  - Excluded `preview` (`qwen/qwen3.8-27b`) and `conflicting_sources` (Groq GPT-OSS) models from default automatic recommendations.
- **Verification (documented Day 2 run):** `npm run lint`, `npm run typecheck`, `npm test` (3 files, 30 tests passed), `npm run build`, and `git diff --check` passed.

---

### Day 3 – December 22, 2026: Calculator UI & Plain-English Gemini Intake
- **Features & Files Implemented:**
  - `src/lib/calculator/draft.ts`, `src/components/workload/{workload-form,workload-list,calculator-workspace}.tsx`, `src/components/results/calculation-results.tsx`, and `src/app/calculator/page.tsx` — Multi-workload manual form reusing `calculateCosts` and `validateWorkloads`, with SSR-safe `localStorage` persistence via `useSyncExternalStore`, corruption recovery, and in-memory fallback when storage is unavailable.
  - Installed `@google/genai` (`^3.12.0`) and built `src/lib/ai/{intake-schema,intake-limits,gemini-intake,intake-handler}.ts`, `src/app/api/workload-intake/route.ts`, and `src/components/workload/plain-english-intake.tsx` for structured JSON extraction using `gemini-3.1-flash-lite` (`ThinkingLevel.MINIMAL`, `maxOutputTokens: 1024`, `temperature: 0`, 15s timeout).
  - Added editable review workflow with `Explicit` / `Inferred` / `Defaulted` / `Missing` provenance badges and full manual fallback.
  - Added `src/test/calculator.test.tsx` (9 tests) and `src/test/intake.test.tsx` (originally 13 mocked tests; later expanded to 17).
- **Technical Decisions & Challenges:**
  - Maintained a strict architectural boundary: Gemini performs natural-language extraction only; all cost calculations remain strictly deterministic in `src/lib/cost-engine/`.
  - Initial rate limiting and daily budget tracking were process-local memory only (`isGloballyEnforced: false`) prior to the Day 5 Supabase foundation.

---

### Day 4 – December 22, 2026: Executive Dashboard, Analytics & Report Preview
- **Features & Files Implemented:**
  - `src/lib/dashboard/analytics.ts` — Pure helpers reusing `CostEngineResult.display` and `src/lib/pricing/models.ts`: `getSmartCta`, `buildSavingsChartModel`, `hasValidSavingsPercent`, `buildWorkloadModelComparison`, and `buildSanitizedPublicReportSummary`.
  - `src/components/results/{savings-chart,model-comparison,smart-cta,report-preview}.tsx` and upgraded `calculation-results.tsx` — Accessible horizontal bar chart, switchable top-3 base-rate model comparison, threshold CTAs (`< $50/mo`, `$50–$1,000/mo`, `> $1,000/mo`), and privacy-safe report preview.
  - Added `src/test/dashboard.test.tsx` (originally 7 tests; later expanded to 8).
- **Technical Decisions & Challenges:**
  - Refused to encode workload data into URL query strings or show fake share links before backend persistence existed.
  - Hid savings charts and Smart CTAs when portfolio pricing is incomplete so missing data is never plotted as `$0`.

---

### Day 5 – December 23, 2026: Supabase Database Foundation & Security Hardening
- **Features & Files Implemented:**
  - Installed `@supabase/supabase-js` (`^2.121.0`) and `resend` (`^6.51.2`).
  - `supabase/migrations/20261223154600_day5_foundation.sql` — Timestamped SQL migration defining 5 tables (`public_reports`, `leads`, `ai_daily_budget`, `ai_budget_reservations`, `api_rate_limits`) with RLS enabled and default-deny grants (`public`, `anon`, `authenticated` revoked; `service_role` only), UTC timestamps, and 64-character salted SHA-256 `ip_hash` only.
  - Defined 4 atomic PostgreSQL RPCs (`SECURITY DEFINER`, fixed `search_path = pg_catalog, public`, `service_role` execute-only):
    - `reserve_ai_budget` (`FOR UPDATE` row locking; denies when `reserved_or_spent_usd >= effective_limit` or `new_total > effective_limit`).
    - `reconcile_ai_budget` (idempotent; preserves un-clamped actual provider cost; retains reservation when `p_actual_cost_usd` is `null`).
    - `check_and_increment_rate_limit` (`FOR UPDATE` UTC fixed-window counter).
    - `insert_lead_if_not_recent_duplicate` (`pg_advisory_xact_lock` rolling 24-hour deduplication across `(email, intent, report_id)`, including `report_id IS NULL`).
  - `src/lib/db/supabase-server.ts` — Server-only Supabase helper, browser guard, env validation, salted IP hashing (`hashClientIp`), and fail-closed typed RPC wrappers catching thrown exceptions and rejecting malformed DB payloads.
  - Added `src/test/supabase-foundation.test.ts` (12 static SQL and mocked RPC unit tests).
- **Technical Decisions & Challenges:**
  - Used PostgreSQL atomic RPCs instead of adding Redis/Upstash to keep infrastructure minimal.
  - Retained full worst-case reservations on missing usage metadata or timeouts rather than risking under-counting spend.

---

### Day 6 – December 23, 2026: Backend Integration, Reports, Leads, Email, Audit & Docs
- **Features & Files Implemented:**
  - `src/lib/security/request-security.ts` — Bounded streaming JSON body reader (`request.body.getReader()`, cancelling immediately on overflow → `413`, strict UTF-8 decode → `400`), Vercel-safe IP trust (`x-vercel-forwarded-for` → `x-real-ip` in production/Vercel; `x-forwarded-for` allowed only in local dev/tests), fail-closed production `IP_HASH_SALT` check, `APP_URL`, and `REPORT_TTL_DAYS` helpers.
  - `src/lib/ai/intake-handler.ts` — Connected `POST /api/workload-intake` to atomic Supabase RPCs, failing closed (`503`) in production if Supabase or `IP_HASH_SALT` is missing (no in-memory fallback in production). Sets `isGloballyEnforced: true` only when reconciliation returns `ok: true`, `status: "reconciled"`, and a finite positive daily limit.
  - `src/lib/reports/{report-service,reports-handler}.ts`, `src/app/api/reports/route.ts`, `src/app/reports/[slug]/page.tsx` — Server-recomputed, sanitized public shareable reports behind 192-bit CSPRNG URL-safe slugs with expiration/revocation (`404`) and Next.js 16 `cacheComponents`-compatible dynamic rendering (`connection()` + `<Suspense>`).
  - `src/lib/email/resend.ts` — Server-only Resend wrapper with HTML escaping, plain-text fallback, optional internal high-value sales alert, and honest status reporting (`accepted`, `skipped`, `failed`).
  - `src/lib/leads/{lead-schema,leads-handler}.ts`, `src/app/api/leads/route.ts`, `src/components/results/lead-capture-form.tsx` — Lead capture wired into `SmartCta` (`sales`, `notify`) and `ReportPreview` (`report_email`), with Zod validation, consent checkbox, honeypot trap, atomic 24-hour deduplication, DB-first persistence, and controlled `503` handling on thrown DB errors.
  - `src/test/day5-integration.test.ts` (19 mocked integration tests covering intake fail-closed paths, reconciliation fallback, report recomputation/sanitization, leads/dedup, Resend failure resilience, streaming body limits, and IP trust).
  - Updated `.env.example`, `README.md`, `ARCHITECTURE.md`, `TESTS.md`, `BUILD_LOG.md`, `RETRO.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `LANDING_COPY.md`, and `METRICS.md`.
- **Verification & Audit Findings:**
  - `.gitignore` excludes `.env*` (except `.env.example`), `.vercel`, `.next/`, and `*.pem`; `src/` scan found zero `NEXT_PUBLIC_` secrets, `console.*` calls, or `TODO`/`FIXME` markers.
  - **Documented local Vitest inventory (`npm test`):** **8 test files, 95 tests passed, 0 failed** (`utils.test.ts`: 1, `landing.test.tsx`: 2, `cost-engine.test.ts`: 27, `calculator.test.tsx`: 9, `intake.test.tsx`: 17, `dashboard.test.tsx`: 8, `supabase-foundation.test.ts`: 12, `day5-integration.test.ts`: 19). All external service tests are mocked/static.

---

## Completed Local Implementation vs. Pending Production Deployment

| Area | Local Implementation Status | Live External / Production Status |
| :--- | :--- | :--- |
| Deterministic cost engine & 17-model catalog | Implemented & unit-tested | **0 of 17** model prices `officially_verified` on live provider pages |
| Landing page, calculator & Pearl White dashboard | Implemented & tested locally | Not yet deployed to Vercel |
| Plain-English Gemini intake (`POST /api/workload-intake`) | Implemented & tested with mocks | Pending real `LLM_API_KEY` & live verification |
| `< $5/day` AI budget pre-request cap & shared rate limits | SQL migration & RPC wiring tested with mocks | Pending live migration & real Postgres concurrency check (not an absolute guarantee that provider charges cannot exceed `$5`) |
| Public shareable reports (`POST /api/reports`, `/reports/[slug]`) | Implemented & tested with mocks | Pending real Supabase project & migration |
| Lead capture & Resend delivery (`POST /api/leads`) | Implemented & tested with mocks | Pending real Supabase, verified Resend sender & live delivery test |
| Lighthouse / multi-viewport browser audit | Not executed in this environment | Pending manual browser run against production/deployed URL |

---

## Outstanding External Tasks

1. Apply `supabase/migrations/20261223154600_day5_foundation.sql` to a live Supabase project and confirm RLS + `service_role`-only grants on all 5 tables and 4 RPCs.
2. Verify a sending domain/address in Resend and provision `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.
3. Configure all server-only environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `IP_HASH_SALT`, `LLM_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_URL`, and optional budget/rate/TTL vars) in Vercel (never `NEXT_PUBLIC_`).
4. Deploy to Vercel and run live smoke tests across `/`, `/calculator`, Gemini intake, `/reports/[slug]`, and lead capture.
5. Run Chrome DevTools Lighthouse (Mobile & Desktop) on `/`, `/calculator`, and a live `/reports/<slug>`.
6. Complete personal assignment items: actual hours in `BUILD_LOG.md`, real interviews in `CUSTOMER_CONVERSATIONS.md`, and direct official-page verification of `MODEL_CATALOG` pricing in `PRICING_SOURCES.md`.
