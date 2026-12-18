# Meterline – LLM Cost Optimizer

**Meterline** is a production-oriented web application designed to help developers and engineering teams analyze their LLM API workloads, compare real-world model pricing (including prompt caching, batch discounts, and long-context cliffs), and identify lower-cost model/routing strategies without sacrificing task quality.

> **Project Status:** Day 1 Foundation (December 18, 2026). Currently includes project configuration, CI/CD, folder architecture, verified provider pricing & benchmark research, documentation skeletons, and the initial landing page shell. Cost calculation engine, AI intake, database persistence, and optimization results dashboard are scheduled for subsequent days.

---

## Tech Stack

- **Framework:** Next.js (App Router, React 19)
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4 + shadcn/ui-compatible component architecture
- **Validation:** Zod
- **Testing:** Vitest + React Testing Library + jsdom
- **Linting:** ESLint (`eslint-config-next`)
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`)
- **Hosting Target:** Vercel

---

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional on Day 1, required for Day 2+ integrations):**
   ```bash
   cp .env.example .env.local
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run TypeScript compiler type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit/component test suite once (`vitest run`) |
| `npm run test:watch` | Run Vitest in interactive watch mode |

---

## Repository Structure

```text
src/
  app/              # Next.js App Router pages, layout, global styles, API routes
  components/
    ui/             # Reusable shadcn/ui-compatible primitives
    landing/        # Landing page sections (Header, Hero)
    workload/       # Planned: Workload intake form components
    results/        # Planned: Cost comparison & optimization results UI
  lib/
    pricing/        # Planned: Verified model pricing registry & cost calculation engine
    validation/     # Planned: Zod schemas for workload inputs and API payloads
    utils/          # Shared utilities (e.g., class name merging)
  types/            # Planned: Shared TypeScript domain interfaces
  test/             # Vitest setup and unit/component tests
```

---

## Key Documentation

- [PRICING_SOURCES.md](./PRICING_SOURCES.md) — Verified API pricing across 6 providers (December 18, 2026)
- [MODEL_TIERS.md](./MODEL_TIERS.md) — Workload-based model groupings backed by public benchmarks
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, data flow, and security boundaries
- [BUILD_LOG.md](./BUILD_LOG.md) — Daily engineering log
- [TESTS.md](./TESTS.md) — Testing strategy and verification plan
- [RETRO.md](./RETRO.md) — Post-build retrospective template
