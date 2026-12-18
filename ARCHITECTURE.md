# Meterline – System Architecture

**Last Updated:** December 18, 2026 (Day 1 Foundation)

---

## 1. Architectural Goals

- **Deterministic Cost Math:** Token pricing, cache break-even math, batch discounts, and long-context cliff calculations will live in pure, side-effect-free TypeScript modules (`src/lib/pricing/`) covered by unit tests.
- **Strict Input Validation:** All user workload parameters and API payloads will be validated at runtime with Zod (`src/lib/validation/`).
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

### Planned (Day 2+ — Not Yet Implemented)
- `src/lib/pricing/` — Static typed model catalog derived from `PRICING_SOURCES.md` + deterministic monthly cost & savings calculator.
- `src/lib/validation/` — Zod schemas for workload intake (requests/day, avg input/output tokens, cache hit ratio, latency/batch eligibility, workload category).
- `src/components/workload/` — Interactive workload configuration & AI-assisted workload intake UI.
- `src/components/results/` — Cost breakdown table, savings comparison cards, and recommendation explanations.
- `src/app/api/` — Server-side route handlers for AI workload parsing, lead capture/persistence (Supabase), and report emails (Resend).
- `src/types/` — Shared TypeScript domain contracts (`ProviderId`, `ModelPricing`, `WorkloadProfile`, `CostEstimate`).

---

## 3. Planned Data Flow (High-Level)

```text
User Input (UI Form or Natural Language Description)
  │
  ├──▶ [Client Validation: Zod]
  │
  ├──▶ (Optional AI Intake) POST /api/... ──▶ Server reads LLM_API_KEY ──▶ Structured Workload JSON
  │
  ├──▶ [Pure Cost Engine: src/lib/pricing/] ──▶ Ranked Model Recommendations & Breakdown
  │
  └──▶ (Optional Report/Save) POST /api/... ──▶ Server reads SUPABASE_* / RESEND_API_KEY
```

---

## 4. Security & Environment Boundaries

- Secrets are listed in `.env.example` as empty placeholders.
- `.gitignore` excludes `.env*` files.
- Client components only receive validated, non-sensitive display data and public pricing metadata.
