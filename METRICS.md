# Meterline – Product & Engineering Metrics Plan

> **Status:** Planning skeleton (reviewed Day 6, December 23, 2026). No product analytics instrumentation is installed, and **no baseline user metrics or conversion measurements exist yet**.

---

## 1. Engineering Quality Metrics (Active in CI)

| Metric | Target | Current Status |
| :--- | :--- | :--- |
| **ESLint Pass Rate** | 0 errors | Enforced in `.github/workflows/ci.yml` |
| **TypeScript Strict Check** | 0 type errors (`tsc --noEmit`) | Enforced in `.github/workflows/ci.yml` |
| **Vitest Unit & Component Tests** | 100% passing | Enforced in `.github/workflows/ci.yml` |
| **Production Build** | Clean `next build` exit 0 | Enforced in `.github/workflows/ci.yml` |

---

## 2. Planned Product Metrics (Day 2+ — Hypothetical Targets, Not Measured)

- **Landing → Calculator Start Rate:** *(Hypothetical: % of visitors who configure or submit a workload once the calculator ships)*
- **Calculation Completion Rate:** *(Hypothetical: % of started workloads that produce a comparison view)*
- **AI Intake Parse Success Rate:** *(Hypothetical: % of natural-language workload inputs that pass Zod validation on first attempt)*
- **Report Export / Lead Conversion Rate:** *(Hypothetical: % of completed calculations exported or emailed)*

---

## 3. Instrumentation Guardrails

- Never log raw user prompts containing sensitive credentials or PII without explicit consent.
- Record only aggregated, privacy-respecting telemetry once analytics are introduced.
