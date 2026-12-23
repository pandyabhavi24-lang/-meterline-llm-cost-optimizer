# Meterline – Project Retrospective

**Last Updated:** December 23, 2026 (Days 1–6 Code Complete; Live External Services Pending)

---

## 1. What Went Well
- Keeping cost math strictly in pure TypeScript with `BigInt` fixed-point precision (`src/lib/cost-engine/`) prevented floating-point drift and made the 5-stage optimization pipeline easy to test deterministically without mocking AI or network calls.
- Separating `pricingAvailability` from `sourceVerificationStatus` prevented silent `$0.00` fallbacks and ensured unverified pricing is honestly surfaced as `estimateOnly` across the dashboard, public reports, and emails.
- Designing the Supabase migration with RLS default-deny, `SECURITY DEFINER` + fixed `search_path`, and `FOR UPDATE` row locking established a sound serverless concurrency boundary before wiring production traffic.

## 2. What Did Not Go as Planned / Limitations
- **Pricing verification gap:** **0 of 17** catalogued model entries have had their live official HTML pricing pages directly opened and confirmed; all outputs remain labeled as estimates until manual verification is completed.
- **Live external services pending:** Supabase, Resend, Gemini live API calls, and Vercel deployment could not be executed in this local environment without provisioned credentials, so Day 5 tests rely on mocks rather than live integration runs.
- **Browser Lighthouse audit:** Not yet executed against a deployed production URL; manual verification steps are documented in `README.md`.

## 3. Technical Trade-offs & Decisions
- Used PostgreSQL atomic RPCs (`reserve_ai_budget`, `reconcile_ai_budget`, `check_and_increment_rate_limit`) instead of adding Redis/Upstash to keep infrastructure minimal and cost-free.
- Retained the full worst-case reservation when Gemini usage metadata is missing or timed out rather than risking under-counting spend.
- Configured `POST /api/workload-intake` to **fail closed (`503`) in production** when Supabase or `IP_HASH_SALT` is missing, avoiding any unsafe in-memory fallback on serverless instances.
- Preserved `localStorage` drafts for unauthenticated calculator use while recomputing all persisted public reports strictly server-side from raw workloads.

## 4. AI Assistance Disclosure
- AI coding assistance was used during Days 1–6 for scaffolding, deterministic engine implementation, test authoring, SQL migration drafting, security reviews, and documentation formatting. All generated code, calculations, and docs should be reviewed personally before submission.

## 5. What We Would Do Differently Next Time
- Provision Supabase, Resend, and Vercel staging environments on Day 1 so live integration tests and Lighthouse audits run continuously alongside mocked unit tests.
- Directly inspect and snapshot official provider pricing pages with HTML checksums at research time so `sourceVerificationStatus` can be upgraded to `officially_verified`.

## 6. Pending Verification Checklist
- *(No fabricated hours, customer interviews, or benchmark claims are recorded here.)*
- Fill in actual hours spent in `BUILD_LOG.md`.
- Complete real user interviews before updating `CUSTOMER_CONVERSATIONS.md`.
- Run live smoke tests and Lighthouse audits after deploying to Vercel.
