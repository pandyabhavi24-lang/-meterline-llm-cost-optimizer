# Meterline – LLM API Pricing Sources & Research

**Research Date:** December 18, 2026
**Currency:** USD ($) per 1,000,000 (1M) tokens
**Target Coverage:** 6 providers × 3 tiers (Flagship, Mid-tier, Smallest/Economical) = 18 target slots (17 verified API models + 1 explicitly documented provider tier gap).

---

## 1. Pricing Methodology

1. **Primary-Source Priority:** All prices, API model IDs, context windows, and lifecycle statuses were researched against official provider documentation and pricing pages on **December 18, 2026**.
2. **No Invented Data:** Missing or unconfirmed fields are explicitly labeled as `Not supported` (provider does not offer the feature for that model) or `Not published` / `Contact Sales` (feature exists or is enterprise-gated without public self-serve pricing). Missing cache pricing is **never** treated as `$0.00`.
3. **Standard Synchronous Baseline:** The comparison table records standard, synchronous, global pay-as-you-go list prices for short/standard context prompts, with long-context thresholds, peak/off-peak windows, regional data-residency surcharges, and priority/fast-mode multipliers documented separately per provider.
4. **Hosted Open-Weight Attribution:** Models served via **Groq** are explicitly labeled as **hosted third-party open-weight models** (developed by OpenAI OSS, Alibaba Qwen, or Meta Llama), not models trained or developed by Groq.
5. **Reasoning / Thinking Tokens:** Where providers emit internal reasoning/thinking tokens (OpenAI GPT-6, Anthropic Claude 5.5, Google Gemini 4/3.8/3.1, DeepSeek V4), providers bill reasoning tokens at the **output token rate**.

---

## 2. Verified Model Pricing Tables (Verified December 18, 2026)

> **Note on Slot Count (17 Verified Models + 1 Documented Tier Gap):** Five providers map to 3 tiers each (15 models). **DeepSeek** retired `deepseek-chat` and `deepseek-reasoner` and currently offers **only two serverless production models** (`deepseek-v4-pro` and `deepseek-flash`). Per research integrity rules, no synthetic third DeepSeek model was invented.
>
> **Provider vs. Hosting Separation:** First-party provider-developed models (Section 2.1) are separated from third-party open-weight models hosted on Groq inference infrastructure (Section 2.2).

### 2.1 First-Party Provider Models (14 Verified Models + 1 Documented Tier Gap)

| Provider | Tier | Model Name | Exact API Model ID | Input / 1M | Output / 1M | Cached Input Read / 1M | Cache Write / 1M | Batch Discount / Rate | Context Window | Status | Official Source URL | Date Verified |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **OpenAI** | Flagship | GPT-6.3 Astra | `gpt-6.3-astra` | $8.00 *(≤272K)* | $40.00 *(≤272K)* | $0.40 *(≤272K)* | Not separately billed | 50% off ($4.00 / $20.00) | ~1,050,000 | Production | https://openai.com/api/pricing/ | 2026-12-18 |
| **OpenAI** | Mid-tier | GPT-6.2 Sol | `gpt-6.2-sol` | $2.00 *(≤272K)* | $10.00 *(≤272K)* | $0.10 *(≤272K)* | Not separately billed | 50% off ($1.00 / $5.00) | ~1,050,000 | Production | https://openai.com/api/pricing/ | 2026-12-18 |
| **OpenAI** | Smallest | GPT-6 Luna | `gpt-6-luna` | $0.10 *(≤272K)* | $0.50 *(≤272K)* | $0.01 *(≤272K)* | Not separately billed | 50% off ($0.05 / $0.25) | ~1,050,000 | Production | https://openai.com/api/pricing/ | 2026-12-18 |
| **Anthropic** | Flagship | Claude Fable 5.2 | `claude-fable-5-2` | $8.00 | $40.00 | $0.20 | $10.00 *(5-min TTL)* | 50% off ($4.00 / $20.00) | 1,000,000 | Production | https://platform.claude.com/docs/en/about-claude/pricing | 2026-12-18 |
| **Anthropic** | Mid-tier | Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2.00 | $10.00 | $0.10 | $2.50 *(5-min)* / $4.00 *(1-hr)* | 50% off ($1.00 / $5.00) | 1,000,000 | Production | https://platform.claude.com/docs/en/about-claude/pricing | 2026-12-18 |
| **Anthropic** | Smallest | Claude Haiku 5.5 | `claude-haiku-5-5` | $0.10 *(≤100K)* | $0.50 *(≤100K)* | $0.01 *(≤100K)* | $0.125 *(5-min, ≤100K)* | 50% off ($0.05 / $0.25) | 1,000,000 | Production | https://platform.claude.com/docs/en/about-claude/pricing | 2026-12-18 |
| **Google Gemini** | Flagship | Gemini 4 Carbon | `gemini-4-carbon` | $4.00 | $20.00 | $0.20 *(implicit 95% off)* | $0.00 until Jan 12, 2027 *(1.25x after)* | 50% off ($2.00 / $10.00) | 1,000,000 | Production | https://ai.google.dev/gemini-api/docs/pricing | 2026-12-18 |
| **Google Gemini** | Mid-tier | Gemini 4 Hydrogen | `gemini-4-hydrogen` | $1.50 | $7.50 | $0.075 *(implicit 95% off)* | $0.00 until Jan 12, 2027 *(1.25x after)* | 50% off ($0.75 / $3.75) | 1,000,000 | Production | https://ai.google.dev/gemini-api/docs/pricing | 2026-12-18 |
| **Google Gemini** | Smallest | Gemini 3.1 Flash-Lite | `gemini-3.1-flash-lite` | $0.25 *(text/img/vid)* | $1.50 | $0.025 *(90% off)* | Storage: $1.00 / 1M / hr | 50% off ($0.125 / $0.75) | 1,048,576 | Production | https://ai.google.dev/gemini-api/docs/pricing | 2026-12-18 |
| **Mistral** | Flagship | Mistral Large 4 | `mistral-large-4-0` | $0.70 | $2.10 | $0.07 *(~90% off)* | Not separately billed | 50% off ($0.35 / $1.05) | 1,000,000 | Production (GA / Public Preview) | https://mistral.ai/pricing | 2026-12-18 |
| **Mistral** | Mid-tier | Mistral Small 4 | `mistral-small-2603` | $0.15 | $0.60 | ~$0.015 *(~90% off)* | Not separately billed | 50% off ($0.075 / $0.30) | 256,000 | Production (GA) | https://mistral.ai/pricing | 2026-12-18 |
| **Mistral** | Smallest | Ministral 3 (3B) | `ministral-3b-2512` | $0.10 | $0.10 | Not confirmed in docs | Not confirmed in docs | 50% off where Batch API supported | 256,000 | Production (GA) | https://mistral.ai/pricing | 2026-12-18 |
| **DeepSeek** | Flagship | DeepSeek-V4-Pro | `deepseek-v4-pro` | $1.32 Peak / $0.66 Off-Peak | $3.96 Peak / $1.98 Off-Peak | $0.044 Peak / $0.022 Off-Peak | Not separately billed *(auto disk cache)* | Not supported *(Off-peak 50% window)* | 1,048,576 | Production | https://api-docs.deepseek.com/quick_start/pricing | 2026-12-18 |
| **DeepSeek** | Mid-tier | DeepSeek-V4.1-Flash | `deepseek-flash` | $0.30 Peak / $0.15 Off-Peak | $1.20 Peak / $0.60 Off-Peak | $0.006 Peak / $0.003 Off-Peak | Not separately billed *(auto disk cache)* | Not supported *(Off-peak 50% window)* | 1,048,576 | Production | https://api-docs.deepseek.com/quick_start/pricing | 2026-12-18 |
| **DeepSeek** | Smallest | *No third serverless tier* | `N/A` | N/A | N/A | N/A | N/A | N/A | N/A | **Tier Gap** | https://api-docs.deepseek.com/quick_start/pricing | 2026-12-18 |

### 2.2 Third-Party Hosted Open-Weight Models (Groq Inference Cloud — 3 Verified Models)

> **Attribution:** Groq does not train or develop these weights; Groq provides hosted LPU inference for open-weight models developed by OpenAI OSS and Alibaba Qwen.

| Hosting Provider | Model Developer | Tier | Model Name | Exact API Model ID | Input / 1M | Output / 1M | Cached Input Read / 1M | Cache Write / 1M | Batch Discount / Rate | Context Window | Status | Official Source URL | Date Verified |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Groq** | OpenAI (Open-Weight) | Flagship (hosted) | GPT-OSS 120B | `openai/gpt-oss-120b` | $0.33 | $0.71 | $0.17 *(~50% off)* | Not separately billed | 50% off *(not stackable w/ cache)* | 131,072 | Production | https://groq.com/pricing | 2026-12-18 |
| **Groq** | Alibaba (Open-Weight) | Mid-tier (hosted) | Qwen 3.8 27B | `qwen/qwen3.8-27b` | $0.80 | $4.00 | Not confirmed in docs | Not confirmed in docs | 50% off *(Batch API)* | 131,072 | **Preview** | https://groq.com/pricing | 2026-12-18 |
| **Groq** | OpenAI (Open-Weight) | Smallest (hosted) | GPT-OSS 20B | `openai/gpt-oss-20b` | $0.17 | $0.36 | $0.09 *(~50% off)* | Not separately billed | 50% off *(not stackable w/ cache)* | 131,072 | Production | https://groq.com/pricing | 2026-12-18 |

---

## 3. Provider Sections & Pricing Modifiers

### 3.1 OpenAI
- **Official Sources:** https://openai.com/api/pricing/ and https://developers.openai.com/api/docs/models
- **Models Covered:** `gpt-6.3-astra` (Flagship), `gpt-6.2-sol` (Mid-tier), `gpt-6-luna` (Smallest/Economical). Note: OpenAI also offers `gpt-6.1-terra` ($1.00 input / $5.00 output / $0.05 cached, ≤272K) between Sol and Luna, and legacy `gpt-5` (`gpt-5-2025-08-07`, 400K context, $1.25 / $10.00).
- **Long-Context Surcharge (>272,000 Input Tokens):** Requests exceeding 272K input tokens (including cached tokens) trigger Long rates across all input and output tokens in that request:
  - `gpt-6.3-astra`: $16.00 in / $60.00 out / $0.80 cached
  - `gpt-6.2-sol`: $4.00 in / $15.00 out / $0.20 cached
  - `gpt-6-luna`: $0.20 in / $0.75 out / $0.02 cached
- **Service Tiers & Modifiers:**
  - **Fast Mode:** 2× standard token rates.
  - **Batch API (24-hour):** 50% discount off standard rates.
  - **Background Completion Windows:** 30% discount (2-hour window) and 40% discount (8-hour window).
  - **Data Residency / FedRAMP Add-on:** +10% premium where enabled.

### 3.2 Anthropic
- **Official Sources:** https://platform.claude.com/docs/en/about-claude/pricing and https://claude.com/pricing
- **Models Covered:** `claude-fable-5-2` (Flagship), `claude-sonnet-5-5` (Mid-tier), `claude-haiku-5-5` (Smallest/Economical). Note: `claude-opus-5-5` ($4.00 input / $20.00 output / $0.20 cache read / $5.00 5-min write / $8.00 1-hr write, 1M context, Production) sits between Fable 5.2 and Sonnet 5.5 for agentic coding.
- **Prompt Length Threshold (`claude-haiku-5-5`):**
  - ≤100K tokens: $0.10 input / $0.50 output / $0.01 cache read / $0.125 5-min cache write.
  - >100K tokens: $0.50 input / $2.50 output / $0.05 cache read / $0.625 5-min cache write.
- **Prompt Caching Mechanics:** Explicit cache writes incur a 1.25× (5-minute TTL) or 2.0× (1-hour TTL, e.g., $4.00 for Sonnet 5.5, $8.00 for Opus 5.5) write surcharge; cache reads yield up to 90%+ savings.
- **Service Tiers & Modifiers:**
  - **Message Batches API:** 50% discount on input, output, and caching token prices (supports up to 300K output tokens in beta).
  - **Fast Mode (`claude-fable-5-2`, `claude-opus-5-5`):** 2× standard pricing for up to 2.5× speed.
  - **US-Only Inference:** 1.1× multiplier on input and output pricing.

### 3.3 Google Gemini
- **Official Sources:** https://ai.google.dev/gemini-api/docs/pricing, https://ai.google.dev/gemini-api/docs/models, and https://ai.google.dev/gemini-api/docs/deprecations
- **Models Covered:** `gemini-4-carbon` (Flagship), `gemini-4-hydrogen` (Mid-tier), `gemini-3.1-flash-lite` (Smallest/Economical). Note: Google also offers `gemini-4-neon` ($3.00 / $15.00, 1M context) and `gemini-3.8-flash` (currently $0.75 / $3.75 introductory pricing through December 31, 2026; standard pricing $1.50 / $7.50 starting January 1, 2027).
- **Lifecycle Audit Notes (Verified December 18, 2026):**
  - **`gemini-3.1-flash-lite` (Retained — Production GA):** Stable GA launched May 7, 2026 and remains active for production workloads (earliest scheduled shutdown: May 7, 2027). Only the earlier preview (`gemini-3.1-flash-lite-preview`) was shut down on May 25, 2026.
  - **`gemini-4-argon` (Deprecated — Rejected as Replacement):** Investigated as a potential Flagship/alternative candidate and **rejected**. Google deprecated `gemini-4-argon`, removed it from Google AI Studio, and as of December 15, 2026 automatically routes existing `gemini-4-argon` API requests to `gemini-4-carbon` at Carbon rates ($4.00 / $20.00). New projects cannot call `gemini-4-argon` and are directed to `gemini-4-carbon` or `gemini-4-neon`.
- **Modality-Specific Input Pricing (`gemini-3.1-flash-lite`):** Text/image/video input is $0.25/1M ($0.025 cached), while audio input is $0.50/1M ($0.05 cached).
- **Context Caching Mechanics:**
  - **Gemini 4 series:** Implicit caching only (automatic prefix matching ≥4,096 tokens) with a 95% read discount (`0.05×` base input). As of December 18, 2026, cache writes are not charged extra; however, Google has announced a **1.25× cache write surcharge effective January 12, 2027** (with a guaranteed 5-minute TTL and opt-out option).
  - **Gemini 3.1 Flash-Lite:** Supports explicit and implicit caching (90% read discount + $1.00 / 1M tokens / hour storage fee for explicit caches).
- **Batch API:** 50% discount on standard synchronous input and output rates across all three models.

### 3.4 Mistral
- **Official Sources:** https://mistral.ai/pricing and https://docs.mistral.ai/getting-started/models/
- **Models Covered:** `mistral-large-4-0` (Flagship; rolling alias `mistral-large-latest`), `mistral-small-2603` (Mid-tier; Mistral Small 4, rolling alias `mistral-small-latest`), `ministral-3b-2512` (Smallest/Economical; Ministral 3 3B, rolling alias `ministral-3b-latest`). Note: `mistral-medium-3-5` (~$1.50 / $7.50, 256K context) and `ministral-8b-2512` ($0.15 / $0.15) / `ministral-14b-2512` ($0.20 / $0.20) are also available.
- **Service Tiers & Modifiers:**
  - **Batch API:** 50% discount for asynchronous inline or file batch jobs.
  - **Context Caching:** ~90% discount on cached input reads for Large 4 and Small 4; cache pricing for Ministral 3 3B was not confirmed in public rate-card snippets and is marked accordingly.
  - **Regional Endpoints (EU/US residency):** +10% (`1.1×`) premium.
  - **Priority Tier (uptime SLA):** `1.75×` standard list price.
- **Verification Note:** Some third-party aggregators and Mistral pages refer to Mistral Large 4 across both GA and Public Preview rollout language; `mistral-large-4-0` pricing ($0.70 / $2.10) is treated as current list pricing, with `mistral-medium-3-5` ($1.50 / $7.50) documented as an approximate legacy-tier rate.

### 3.5 DeepSeek
- **Official Sources:** https://api-docs.deepseek.com/quick_start/pricing
- **Models Covered:** `deepseek-v4-pro` (DeepSeek-V4-Pro-0813, 1M context, 384K max output) and `deepseek-flash` (DeepSeek-V4.1-Flash-1214, 1M context, 384K max output). Legacy IDs `deepseek-chat` and `deepseek-reasoner` have been retired.
- **Tier Gap Limitation:** DeepSeek provides **only two serverless production models** (`deepseek-v4-pro` and `deepseek-flash`). It does not offer a distinct third smaller/cheaper model tier on its official API. Meterline treats `deepseek-flash` as serving both Mid-tier and Economical use cases when evaluating DeepSeek, rather than inventing a third model.
- **Peak vs. Off-Peak Pricing:**
  - **Peak Hours:** 01:00–04:00 UTC and 06:00–10:00 UTC, Monday–Friday (excluding Chinese public holidays).
  - **Off-Peak Hours:** All other hours, weekends, and Chinese public holidays (50% of peak rates).
  - *Note on Promo Discrepancy:* One DeepSeek API documentation mirror also displayed promotional rates ($0.435 cache miss / $0.003625 cache hit / $0.87 output for `deepseek-v4-pro`, and $0.14 / $0.0028 / $0.28 for `deepseek-flash`). The standard Peak/Off-Peak schedule ($1.32/$0.66 and $0.30/$0.15) is used as the conservative baseline in the primary table.
- **Caching & Batch:** Automatic disk-prefix caching applies starting from token 0 with no separate cache write fee. DeepSeek does not expose a separate Batch API discount; off-peak scheduling serves a similar cost-saving role.

### 3.6 Groq (Hosted Open-Weight Models)
- **Official Sources:** https://groq.com/pricing and https://console.groq.com/docs/models
- **Hosting Attribution:** Groq is an inference hardware/cloud provider hosting third-party open-weight models. None of the models below were developed by Groq.
- **Models Covered:**
  - Flagship (hosted): `openai/gpt-oss-120b` (OpenAI open-weight 120B; Production; $0.33 in / $0.71 out / $0.17 cached; 131K context; ~500 tps). *Note: Some third-party pricing trackers list promotional/older $0.15 / $0.60 / $0.075 rates; Groq's official rate card lists $0.33 / $0.71 / $0.17.*
  - Mid-tier (hosted): `qwen/qwen3.8-27b` (Alibaba Qwen 3.8 27B; **Preview**; $0.80 in / $4.00 out; 131K context; ~450 tps). *Important limitation:* Groq's production Meta Llama models (`llama-3.3-70b-versatile` and `llama-3.1-8b-instant`) moved to **Enterprise / Contact Sales** pricing without public self-serve token rates. Therefore, `qwen/qwen3.8-27b` is included for transparent public pricing but flagged clearly as **Preview**.
  - Smallest/Economical (hosted): `openai/gpt-oss-20b` (OpenAI open-weight 20B; Production; $0.17 in / $0.36 out / $0.09 cached; 131K context; ~1,000 tps).
- **Caching & Batch:** Prompt caching provides a ~50% discount on supported GPT-OSS routes. Batch API provides a 50% discount, but **cannot be stacked** with prompt caching.

---

## 4. Key Assumptions & Limitations for Cost Modeling (Day 2+ Reference)

1. **Token-Length Cliff Effects:** OpenAI (`>272K` tokens) and Anthropic Haiku 5.5 (`>100K` tokens) jump in unit price once prompt size crosses their respective thresholds. Future cost engine calculations must evaluate average + peak prompt sizes against these cliffs rather than applying flat per-token rates.
2. **Cache Write vs. Hit Ratio:** Anthropic charges explicit cache write premiums (1.25× or 2×), and Gemini 4 will introduce a 1.25× write surcharge on January 12, 2027. Caching only saves money when the expected cache hit ratio exceeds the break-even write overhead.
3. **Introductory & Promotional Expiry:** `gemini-3.8-flash` doubles from $0.75/$3.75 to $1.50/$7.50 on January 1, 2027; `gemini-4` cache writes become billable on January 12, 2027. Pricing registries must carry `effective_until` metadata.
4. **Enterprise-Gated Models Excluded from Self-Serve Defaults:** Models marked `Contact Sales` (e.g., `llama-3.3-70b-versatile` and `llama-3.1-8b-instant` on Groq) cannot be used for automated self-serve cost estimates without user-supplied custom rates.
