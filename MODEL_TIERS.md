# Meterline – Model Quality Tiers & Benchmark Evidence

**Date Checked:** December 18, 2026
**Purpose:** Group the 17 verified production/preview models from `PRICING_SOURCES.md` by workload suitability using public benchmark evidence, rather than token price or personal opinion. Where public benchmark evidence is missing or outdated for a specific model/workload pair, the tier assignment is explicitly marked **Provisional**.

---

## 1. Public Benchmark Sources Used

| Benchmark | What It Measures | Source URL | Date Checked |
| :--- | :--- | :--- | :--- |
| **LiveBench 2.0** | Contamination-free, long-horizon agentic, coding, design, browser use, data analysis, research, and reasoning evaluations in a sandbox | https://livebench.ai | 2026-12-18 |
| **Chatbot Arena (LMArena)** | Crowdsourced blind human-preference Bradley-Terry Elo across Text, Coding, Instruction Following, and WebDev | https://lmarena.ai / https://arena.ai | 2026-12-18 |
| **SWE-bench CLI / Pro V2 / Verified** | End-to-end repository-level software engineering issue resolution | https://www.swebench.com / https://www.vals.ai | 2026-12-18 |

---

## 2. Verified Public Benchmark Snapshots (Checked December 18, 2026)

### 2.1 LiveBench 2.0 (Updated December 16, 2026 — https://livebench.ai)

| Model | Overall | Agentic | Design | Coding | Browser Use | Data Analysis | Research | Reasoning |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Gemini 4 Neon *(reference)* | 85.7 | 82.6 | 81.7 | 79.0 | 95.6 | 85.3 | 94.5 | 89.6 |
| Claude Fable 5.2 (xhigh) | 85.1 | 82.9 | 86.5 | 79.2 | 86.9 | 81.5 | 94.5 | 88.8 |
| GPT-6.3 Astra | 85.0 | 74.4 | 84.8 | 88.6 | 96.6 | 82.9 | 86.8 | 90.1 |
| Claude Opus 5.5 *(reference)* | 82.3 | 72.8 | 84.5 | 79.3 | 88.4 | 80.3 | 88.9 | 92.2 |
| Gemini 4 Carbon | 82.2 | 71.8 | 80.8 | 83.3 | 80.0 | 86.5 | 92.5 | 90.6 |
| GPT-6.2 Sol | 80.0 | 63.6 | 83.8 | 77.8 | 88.2 | 81.1 | 90.1 | 90.6 |
| GPT-6.1 Terra *(reference)* | 76.9 | 55.3 | 81.0 | 77.7 | 93.1 | 82.3 | 79.1 | 88.7 |
| Gemini 4 Hydrogen | 75.4 | 61.8 | 77.8 | 68.6 | 77.1 | 83.2 | 86.8 | 88.6 |
| Claude Sonnet 5.5 | 75.4 | 62.5 | 81.3 | 68.7 | 89.3 | 59.5 | 88.0 | 91.6 |
| DeepSeek V4.1 Flash (`1214open`) | 70.2 | 45.8 | 77.3 | 67.3 | 70.8 | 79.4 | 82.4 | 91.1 |

*Gaps observed on LiveBench 2.0 summary retrieved on 2026-12-18:* Exact numeric scores for `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `mistral-large-4-0`, `mistral-small-2603`, `ministral-3b-2512`, `deepseek-v4-pro`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, and `qwen/qwen3.8-27b` were not confirmed in the retrieved summary. Any tiering for those models below is explicitly marked **Provisional**.

### 2.2 Chatbot Arena / LMArena (Checked December 18, 2026 — https://lmarena.ai / https://arena.ai)

| Model | Board / Category | Reported Elo Score | Source URL |
| :--- | :--- | :---: | :--- |
| GPT-6.3 Astra (Max) | Text Arena (Overall) | 1,549 | https://lmarena.ai |
| GPT-6.3 Astra | Coding Index | 1,581 | https://lmarena.ai |
| GPT-6.3 Astra | WebDev Arena | 1,949 | https://lmarena.ai |
| Claude Opus 5.5 (High) | Text Arena (Overall) | 1,504 | https://lmarena.ai |
| Claude Opus 5.5 | Coding Index | 1,543 | https://lmarena.ai |
| Claude Opus 5.5 | Instruction Following | 1,513 | https://lmarena.ai |
| Claude Opus 5.5 | WebDev Arena | 1,818 | https://lmarena.ai |
| Claude Fable 5.2 / Opus 5.5 | Text & Coding Range | ~1,526–1,538 | https://arena.ai |
| Gemini 4 Carbon / Neon | Text Arena Range | ~1,528–1,530 | https://arena.ai |
| DeepSeek-V4-Pro | Text Arena (Overall) | ~1,458 | https://arena.ai |
| DeepSeek-V4-Flash | Text Arena (Overall) | ~1,436 | https://arena.ai |
| Mistral Large 4 | Creative Writing (specialized sub-board) | ~1,364 | https://lmarena.ai |

### 2.3 SWE-bench Family (Checked December 18, 2026 — https://www.vals.ai & https://www.swebench.com)

*Note:* Standard **SWE-bench Verified** saturated above 96% for 2026 frontier models (e.g., Claude Opus 5 at 97.00%, DeepSeek V4 Pro at 96.40%, GPT-5.6 Sol at 96.20% via Mini-SWE-agent on https://www.vals.ai). Industry evaluations have shifted to **SWE-bench CLI** and **SWE-bench Pro V2**:

| Model | Benchmark | Score | Source URL |
| :--- | :--- | :---: | :--- |
| Claude Opus 5.5 | SWE-bench CLI | ~16.6% | https://www.swebench.com |
| Gemini 4 Argon *(reference — deprecated Dec 15, 2026; auto-routes to `gemini-4-carbon`)* | SWE-bench CLI | ~16.3% | https://www.swebench.com |
| GPT-6 Astra | SWE-bench CLI | ~12.4% | https://www.swebench.com |
| Claude Opus 5 *(reference)* | SWE-bench Pro V2 | 99.4% | https://www.swebench.com |
| Gemini 4 Argon *(reference — deprecated Dec 15, 2026; auto-routes to `gemini-4-carbon`)* | SWE-bench Pro V2 | 99.2% | https://www.swebench.com |
| GPT-6 Astra | SWE-bench Pro V2 | 96.9% | https://www.swebench.com |
| DeepSeek V4 Pro | SWE-bench Verified | 96.40% | https://www.vals.ai |

---

## 3. Workload-Based Model Groupings

### 3.1 Chat (General Conversational & Assistant UX)
- **Tier 1 (Frontier Quality):** `gpt-6.3-astra` (LMArena Text 1,549), `claude-fable-5-2` (LiveBench 85.1), `gemini-4-carbon` (LMArena ~1,528–1,530).
- **Tier 2 (Balanced Production):** `gpt-6.2-sol` (LiveBench 80.0), `claude-sonnet-5-5` (LiveBench 75.4), `gemini-4-hydrogen` (LiveBench 75.4), `deepseek-v4-pro` (LMArena ~1,458), `deepseek-flash` (LMArena ~1,436; LiveBench 70.2).
- **Tier 3 (High-Volume / Cost-Optimized — Provisional):** First-party: `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `mistral-small-2603`. Third-party hosted (Groq): `openai/gpt-oss-20b`. Marked **Provisional** because exact LMArena/LiveBench 2.0 scores for these compact models were not verified in the retrieved public tables.

### 3.2 Classification and Extraction (Structured JSON, Routing, Moderation)
- **Primary Evidence Observation:** LiveBench 2.0 does not publish a dedicated single-turn classification/extraction sub-score; structured extraction relies heavily on instruction following and low latency rather than long-horizon agentic loops.
- **Recommended Candidates (All Tiers Marked Provisional pending schema-extraction evals):**
  - **Economical / High-Throughput (Provisional):** First-party: `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `ministral-3b-2512`, `mistral-small-2603`. Third-party hosted (Groq): `openai/gpt-oss-20b`.
  - **Complex Schema / Ambiguous Extraction (Evidence-Backed):** `claude-sonnet-5-5` (LiveBench Reasoning 91.6), `deepseek-flash` (LiveBench Reasoning 91.1, Data Analysis 79.4), `gemini-4-hydrogen` (LiveBench Data Analysis 83.2).

### 3.3 Summarization (Long Documents, Transcripts, Digests)
- **Context & Synthesis Evidence:** All 1M-context models (`gpt-6.2-sol`, `gpt-6-luna`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `mistral-large-4-0`, `deepseek-flash`, `deepseek-v4-pro`) support whole-document ingestion without chunking.
- **Evidence-Backed Strong Synthesizers:** `gemini-4-carbon` (LiveBench Research 92.5, Data Analysis 86.5), `gpt-6.2-sol` (LiveBench Research 90.1), `claude-sonnet-5-5` (LiveBench Research 88.0), `gemini-4-hydrogen` (LiveBench Research 86.8), `deepseek-flash` (LiveBench Research 82.4).
- **Ultra-Low-Cost Summarization (Provisional):** `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `mistral-small-2603`.

### 3.4 Code Generation (IDE Assistance, Refactoring, Multi-File Patches)
- **Tier 1 (Frontier Coding):**
  - `gpt-6.3-astra`: LiveBench Coding **88.6**, LMArena Coding **1,581**, WebDev **1,949**, SWE-bench Pro V2 **96.9%**.
  - `claude-fable-5-2`: LiveBench Coding **79.2** *(note: `claude-opus-5-5` is stronger on SWE-bench CLI at ~16.6% and LMArena Coding 1,543, and costs half as much as Fable 5.2)*.
  - `gemini-4-carbon`: LiveBench Coding **83.3**.
- **Tier 2 (Cost-Effective Production Coding):**
  - `gpt-6.2-sol`: LiveBench Coding **77.8**.
  - `claude-sonnet-5-5`: LiveBench Coding **68.7**, Browser/Web **89.3**.
  - `gemini-4-hydrogen`: LiveBench Coding **68.6**.
  - `deepseek-v4-pro`: SWE-bench Verified **96.40%** (note: Verified is saturated; Pro V2/CLI score not confirmed).
  - `deepseek-flash`: LiveBench Coding **67.3**.
- **Tier 3 (Autocomplete / Boilerplate — Provisional):** First-party: `mistral-small-2603`, `gpt-6-luna`. Third-party hosted (Groq): `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` *(Preview)*. Marked **Provisional** pending SWE-bench / LiveBench Coding verification.

### 3.5 RAG and Q&A (Grounded Retrieval, Citation Synthesis)
- **Relevant Benchmark Proxy:** LiveBench **Research** + **Data Analysis** + **Reasoning** sub-scores, combined with prompt-caching economics for large retrieved contexts.
- **Evidence-Backed Leaders:**
  - `claude-fable-5-2` (Research 94.5, Data Analysis 81.5) & `gemini-4-carbon` (Research 92.5, Data Analysis 86.5).
  - `gpt-6.2-sol` (Research 90.1, Data Analysis 81.1, Reasoning 90.6).
  - `gemini-4-hydrogen` (Research 86.8, Data Analysis 83.2) & `deepseek-flash` (Research 82.4, Data Analysis 79.4, Reasoning 91.1, with auto cache hit as low as $0.003/1M off-peak).
- **High-Volume Grounded Q&A (Provisional):** `claude-haiku-5-5` (keep prompts ≤100K to stay on $0.10/$0.50 tier), `gpt-6-luna`, `gemini-3.1-flash-lite`, `mistral-small-2603`.

### 3.6 Agentic Workflows (Tool Calling, Multi-Step Planning, Browser/Sandbox Loops)
- **Primary Evidence:** LiveBench 2.0 **Agentic** and **Browser Use** suites, plus **SWE-bench CLI**.
- **Tier 1 (Autonomous / Long-Horizon Agents):**
  - `claude-fable-5-2`: LiveBench Agentic **82.9**, Browser Use **86.9**.
  - `gpt-6.3-astra`: LiveBench Agentic **74.4**, Browser Use **96.6** (highest verified Browser Use score among the 18-slot set).
  - `gemini-4-carbon`: LiveBench Agentic **71.8**, Browser Use **80.0**.
  - *(Reference note: `gemini-4-neon` scored 85.7 overall / 82.6 Agentic / 95.6 Browser Use on LiveBench 2.0 at $3/$15, and `claude-opus-5-5` scored 72.8 Agentic / 88.4 Browser Use at $4/$20).*
- **Tier 2 (Bounded Multi-Step Agents):**
  - `gpt-6.2-sol`: LiveBench Agentic **63.6**, Browser Use **88.2**.
  - `claude-sonnet-5-5`: LiveBench Agentic **62.5**, Browser Use **89.3**.
  - `gemini-4-hydrogen`: LiveBench Agentic **61.8**, Browser Use **77.1**.
- **Tier 3 (Not Recommended for Long-Horizon Agents without Supervision):**
  - `deepseek-flash`: LiveBench Agentic drops to **45.8** despite high Reasoning (91.1) — suitable for single-step tool routing or reasoning-heavy subroutines, not complex multi-turn autonomous loops.
  - First-party (`mistral-large-4-0`, `mistral-small-2603`, `ministral-3b-2512`) & third-party hosted via Groq (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` *[Preview]*): **Provisional** — insufficient public LiveBench 2.0 Agentic verification as of December 18, 2026.

---

## 4. Benchmark Caveats & Anti-Bias Rules

1. **No Price-to-Quality Shortcut:** Lower token price does not imply lower quality on narrow tasks (e.g., `deepseek-flash` achieves 91.1 on LiveBench Reasoning at $0.15–$0.30/1M input, matching `claude-sonnet-5-5` at 91.6), while higher price does not guarantee better agentic execution across all suites.
2. **Provisional Labeling:** Any model without a verified public score on LiveBench 2.0, LMArena, or SWE-bench is marked **Provisional** and must be validated with Meterline's planned workload-specific golden dataset before production routing.
3. **Harness Sensitivity:** Agentic and SWE-bench scores depend heavily on scaffolding (e.g., Mini-SWE-agent vs. custom CLI harnesses) and effort settings (`xhigh` vs. `medium`).
