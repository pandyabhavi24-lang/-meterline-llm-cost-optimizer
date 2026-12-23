# Meterline – LLM Cost Optimizer

**Meterline** is a full-stack Next.js application that helps developers and engineering teams analyze LLM API workloads, compare model pricing across a 5-stage deterministic optimization pipeline (no double counting), extract workloads from plain English using Gemini, share anonymized public reports, and capture leads with transactional email notifications.

> **Current Status (Local Implementation & Verification Complete — Deployment Pending):** Application code, Supabase SQL migrations, server-only API routes, Pearl White UI, mocked unit/integration tests, and GitHub Actions CI are implemented and verified locally. Live deployment and external verification (**Supabase**, **Resend**, **Gemini API**, **Vercel**, and **Lighthouse**) remain pending until real project credentials are configured.

---

## Features

- **Landing Page (`/`)**: Pearl White enterprise SaaS presentation linking to the calculator.
- **Multi-Workload Calculator (`/calculator`)**: Manual 9-field workload entry with Zod validation, edit/remove/clear confirmation, and SSR-safe `localStorage` persistence.
- **Deterministic Cost Engine (`src/lib/cost-engine/`)**: 12-decimal `BigInt` fixed-point math across 5 sequential stages (Model Downgrade → Prompt Caching → Batch Processing → Smart Routing → 20% Committed-Capacity Assignment Assumption). Zero AI math.
- **Plain-English Gemini Intake (`POST /api/workload-intake`)**: Structured JSON extraction via `@google/genai` (`gemini-3.1-flash-lite`) with provenance badges (`Explicit`, `Inferred`, `Defaulted`, `Missing`), user review before adding, and full manual fallback. Protected by bounded streaming body size (`16 KB`), hashed-IP rate limiting, and an atomic pre-request reservation cap below `$5/day` (UTC) backed by Supabase PostgreSQL RPCs in production (fails closed if DB/salt missing; this is a pre-request reservation cap, not an absolute guarantee that actual provider charges cannot exceed `$5`).
- **Executive Dashboard**: KPI cards, accessible horizontal stage-savings bar chart, top-3 eligible base-rate model comparison, pricing-completeness & verification banners, and threshold-driven Smart CTAs.
- **Shareable Public Reports (`POST /api/reports` & `/reports/[slug]`)**: Server-side Zod validation and deterministic recomputation, PII/workload-ID stripping via `buildSanitizedPublicReportSummary()`, 192-bit CSPRNG URL-safe slug, expiration/revocation support, read-only dynamic rendering compatible with Next.js 16 `cacheComponents`.
- **Lead Capture & Resend Delivery (`POST /api/leads`)**: Pearl White form wired to Smart CTAs (`> $1,000/mo` sales, `< $50/mo` notify) and report email sharing (`report_email`), with Zod validation, explicit consent, honeypot spam trap, salted IP hashing, 24-hour deduplication, DB-first persistence, HTML-escaped templates with plain-text fallback, and safe failure handling.

---

## Tech Stack

- **Framework:** Next.js 16.5.3 (App Router, React 19.3.1, Turbopack)
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4 + shadcn/ui-style primitives (`Pearl White` theme)
- **Validation:** Zod v4
- **Database:** Supabase PostgreSQL (RLS default-deny + atomic PL/pgSQL RPCs)
- **AI Extraction:** Google GenAI SDK (`@google/genai`, `gemini-3.1-flash-lite`)
- **Email:** Resend (`resend`)
- **Testing:** Vitest + React Testing Library + jsdom
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`)
- **Deployment Target:** Vercel

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env.local` from the template:**
   ```bash
   cp .env.example .env.local
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables (Server-Only)

Never prefix any secret with `NEXT_PUBLIC_`.

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `LLM_API_KEY` | Required for AI intake | Google Gemini API key (`POST /api/workload-intake`). |
| `AI_DAILY_BUDGET_USD` | Optional (default `1.00`) | Daily UTC AI spend cap; must be `> 0` and strictly `< 5.00`. |
| `AI_RATE_LIMIT_MAX_REQUESTS` | Optional (default `10`) | Max AI intake requests per client per window. |
| `AI_RATE_LIMIT_WINDOW_MS` | Optional (default `60000`) | Rate-limit window length in milliseconds. |
| `SUPABASE_URL` | Required in production | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Required in production | Server-only Supabase service-role key (bypasses RLS strictly in Route Handlers / Server Components). |
| `IP_HASH_SALT` | Required in production (`>= 16` chars) | Secret salt for SHA-256 IP hashing (raw IPs are never stored). |
| `RESEND_API_KEY` | Optional (required for email) | Resend API key. Leads are still saved in Supabase if omitted. |
| `RESEND_FROM_EMAIL` | Optional (required for email) | Verified sender address in Resend (e.g., `Meterline <reports@yourdomain.com>`). |
| `SALES_NOTIFICATION_EMAIL` | Optional | Internal recipient for high-value (`> $1,000/mo`) sales lead alerts. |
| `APP_URL` | Recommended | Canonical origin (e.g., `https://your-app.vercel.app`) for report links and emails. |
| `REPORT_TTL_DAYS` | Optional (default `30`) | Public report lifetime in days (`1–365`). |

---

## Supabase Setup & Migration

1. Create a Supabase project and copy its **Project URL** and **service_role** key.
2. Apply [supabase/migrations/20261223154600_day5_foundation.sql](./supabase/migrations/20261223154600_day5_foundation.sql):
   - **CLI:**
     ```bash
     npx supabase login
     npx supabase link --project-ref <YOUR_PROJECT_REF>
     npx supabase db push
     ```
   - **Dashboard SQL Editor:** Paste the entire migration file into **SQL Editor → New query** and run it.
3. Verify all 5 tables (`public_reports`, `leads`, `ai_daily_budget`, `ai_budget_reservations`, `api_rate_limits`) have RLS enabled and all 4 RPCs (`reserve_ai_budget`, `reconcile_ai_budget`, `check_and_increment_rate_limit`, `insert_lead_if_not_recent_duplicate`) are restricted to `service_role`.

---

## Resend Setup

1. Create a Resend account and verify a sending domain/address under **Domains**.
2. Create an API key with sending access.
3. Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and optionally `SALES_NOTIFICATION_EMAIL` in `.env.local` and Vercel.

---

## Available Scripts & Verification

```bash
npm run lint       # ESLint check
npm run typecheck  # TypeScript strict check (tsc --noEmit)
npm test           # Vitest unit & mocked integration tests
npm run build      # Next.js production build
```

---

## End-to-End Demo Flow

1. **Landing page (`/`)** — Overview of Meterline's Pearl White enterprise interface and CTA to `/calculator` *(works with zero credentials)*.
2. **Calculator (`/calculator`)** — Add two or more workloads manually using the 9-field Zod-validated form *(works locally with `localStorage`, zero credentials)*.
3. **Plain-English AI intake** — Enter a natural-language workload description, click analyze, and review extracted values with provenance badges before confirming *(requires `LLM_API_KEY`; falls back cleanly to manual entry if unconfigured)*.
4. **Optimization dashboard** — Review KPI totals, the 5-stage horizontal savings chart, model comparison table, and estimate/verification banners *(works locally, zero credentials)*.
5. **Public shareable report (`/reports/[slug]`)** — Click **Create shareable link** to trigger server-side recomputation and sanitization, then copy/open the anonymized read-only link *(requires Supabase + applied migration)*.
6. **Lead capture** — Use the threshold Smart CTA (`> $1,000/mo` sales review, `< $50/mo` pricing drop alerts) or **Email report link** *(requires Supabase; email confirmation additionally requires `RESEND_API_KEY` and verified `RESEND_FROM_EMAIL`)*.

---

## Vercel Deployment Checklist

1. Import the GitHub repository into Vercel.
2. Add all required server-only environment variables from `.env.example` (never `NEXT_PUBLIC_`).
3. Ensure the Supabase migration has been applied **before** enabling production traffic.
4. Deploy and run live smoke checks:
   - Open `/` and `/calculator`.
   - Submit a plain-English workload via Gemini intake and verify a row appears in `ai_daily_budget`.
   - Click **Create shareable link**, open `/reports/<slug>` in an incognito window, and verify no workload names or PII appear.
   - Submit a lead and verify a row exists in `leads` with `email_status` updated accurately.
5. Run Lighthouse in Chrome DevTools against the deployed URL (`/` and `/calculator` and a live `/reports/<slug>`) on both Mobile and Desktop presets.

---

## Honest Limitations

- **Pricing verification:** `0 of 17` catalogued model entries in `MODEL_CATALOG` are currently marked `officially_verified` — outputs remain labeled as estimates (`estimateOnly: true`) until live provider pricing pages are directly inspected.
- **External live testing:** Supabase, Resend, Gemini API, and Vercel deployment tests in this repo use mocks until real credentials and a live deployment are provisioned.

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, API routes, DB schema, RPCs & security model
- [TESTS.md](./TESTS.md) — Test inventory (unit vs. mocked vs. pending live integration tests)
- [BUILD_LOG.md](./BUILD_LOG.md) — Engineering log across Days 1–6
- [RETRO.md](./RETRO.md) — Honest engineering retrospective & AI assistance disclosure
- [PRICING_SOURCES.md](./PRICING_SOURCES.md) — Model pricing research & verification status
- [MODEL_TIERS.md](./MODEL_TIERS.md) — Workload-based model tiering & benchmark evidence
- [PROMPTS.md](./PROMPTS.md) — Gemini workload extraction prompts & guardrails
- [GTM.md](./GTM.md) · [UNIT_ECONOMICS.md](./UNIT_ECONOMICS.md) · [METRICS.md](./METRICS.md) · [LANDING_COPY.md](./LANDING_COPY.md) · [CUSTOMER_CONVERSATIONS.md](./CUSTOMER_CONVERSATIONS.md)
