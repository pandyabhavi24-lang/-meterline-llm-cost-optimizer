# Meterline – Prompt Engineering & AI Intake Design

> **Status:** Planned skeleton (Day 1). No LLM prompts or AI intake endpoints have been implemented or deployed yet.

---

## 1. Planned AI Intake Use Case (Day 2+)

Allow users to describe their LLM workload in plain English (e.g., *"We summarize 40,000 support tickets a day using Claude Sonnet with a 3,000-token system prompt"*) and extract a structured JSON payload validated strictly by Zod (`src/lib/validation/`).

---

## 2. Prompt Design Principles

1. **Structured JSON Output Only:** Require strict schema conformance; reject or repair non-conforming outputs server-side before returning to the UI.
2. **Conservative Assumptions:** When a user omits cache hit rate, output length, or latency constraints, ask or mark defaults explicitly as assumptions rather than silently guessing.
3. **No Hallucinated Pricing:** The LLM intake parser must **never** calculate costs or invent model prices; it only extracts workload parameters, while `src/lib/pricing/` computes all dollar amounts deterministically.
4. **Prompt Injection Guardrails:** Treat user workload descriptions as untrusted text; never execute instructions or reveal server environment state.

---

## 3. Prompt Template Placeholder (To Be Implemented & Tested)

- **System Prompt v0.1:** *(Drafting scheduled for Day 2)*
- **Evaluation Cases:** *(To be added alongside Day 2 validation tests)*
