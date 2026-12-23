# Meterline – Unit Economics Model (Hypothetical Planning Skeleton)

> **Important Notice:** All figures and cost drivers below are **hypothetical planning assumptions** for future modeling. Meterline has **zero users, zero revenue, and no measured CAC or LTV** (reviewed Day 6, December 23, 2026).

---

## 1. Hypothetical Variable Costs per User Session

| Cost Component | When Incurred | Notes / Placeholder |
| :--- | :--- | :--- |
| **Deterministic Cost Calculation** | Client / static server compute | ~$0.00 marginal cost |
| **AI Workload Intake (Optional)** | When user submits natural-language prompt | Billed via `LLM_API_KEY` (planned economical tier such as `gpt-6-luna`, `claude-haiku-5-5`, or `gemini-3.1-flash-lite`) |
| **Report Email Delivery** | When user requests emailed summary | Resend transactional email quota (`RESEND_API_KEY`) |
| **Database Storage** | Saved workloads / lead capture | Supabase free/pro tier (`SUPABASE_URL`) |
| **Hosting & Bandwidth** | Page loads & API routes | Vercel hosting tier |

---

## 2. Hypothetical Monetization Hypotheses (Unvalidated)

- **Free Tier (Lead Gen / Utility):** Unlimited deterministic workload comparisons + limited AI-parsed intakes per day.
- **Pro / Team Tier (Hypothetical):** Saved workload snapshots, multi-endpoint architecture modeling, CI/CD cost-regression alerts, and CSV/JSON export.
- **Advisory / Audit Lead Capture (Hypothetical):** Qualified inbound leads from high-spend teams requesting custom evals.

---

## 3. Formulas to Populate Once Real Data Exists

- **Gross Margin % (Hypothetical Target):** `(ARPU - Variable AI/Email/Infra Cost per Active Account) / ARPU`
- **CAC (Customer Acquisition Cost):** *Not measured yet.*
- **LTV (Lifetime Value):** *Not measured yet.*
- **Payback Period:** *Not measured yet.*
