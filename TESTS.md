# Meterline – Testing Strategy & Verification Plan

**Last Updated:** December 18, 2026 (Day 1 Foundation)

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

*(Actual execution results from Day 1 verification will be recorded in the Day 1 completion report and verified in CI logs; no unexecuted future tests are claimed here.)*

---

## 3. Planned Test Suites (Day 2+)

### 3.1 Pricing & Cost Engine Unit Tests (`src/lib/pricing/`)
- Standard input/output token cost accuracy across all verified models.
- Context-length threshold cliffs (e.g., OpenAI >272K tokens; Anthropic Haiku 5.5 >100K tokens).
- Prompt caching break-even calculations (cache write surcharges vs. cache read savings).
- Batch API discounts and non-stackable constraint rules (e.g., Groq Batch vs. Cache).
- DeepSeek Peak vs. Off-Peak UTC rate calculations.

### 3.2 Validation Schema Tests (`src/lib/validation/`)
- Boundary cases for token volumes, request counts, cache hit ratios (`0` to `1`), and invalid/negative inputs.

### 3.3 API & Integration Tests (`src/app/api/`)
- Request validation failure handling (`400 Bad Request`).
- Server-side error handling without leaking secrets or stack traces.
