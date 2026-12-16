# Week 10 — AI-Native Teams: Gateway, Routing & Cost

## 1. Routing & Fallback Configuration

All model calls in `starter/gateway_app.py` pass through a single LiteLLM gateway choke point (`call_model` / `_call_model_detailed`) configured entirely via environment variables—no API keys are hardcoded or committed to the repository.

### Models & Environment Variables
* **`EASY_MODEL`** (`os.getenv("EASY_MODEL", "ollama/llama3.1:8b")`): Local Llama 3.1 8B served via Ollama at **$0.00/request** for low-complexity classification.
* **`HARD_MODEL`** (`os.getenv("HARD_MODEL")`, auto-resolving to `"gemini/gemini-3.5-flash-lite"` when `GEMINI_API_KEY` is set): Hosted reasoning model priced at **$0.30 / 1M input tokens** and **$2.50 / 1M output tokens** for multi-step bug analysis and code generation.
* **`FALLBACK_MODEL`** (`os.getenv("FALLBACK_MODEL", "ollama/llama3.1:8b")`): Local Ollama backup model used automatically if the primary model fails or times out.
* **Provider Secrets:** Loaded strictly from the shell environment (`export GEMINI_API_KEY=...` or `export OPENAI_API_KEY=...`).

### Routing & Loop-Guarded Fallback Rules
1. **Task-Aware Routing (`route(task, prompt)`):**
   * `task == "easy"` (`classify_sentiment`) $\rightarrow$ `EASY_MODEL` (`ollama/llama3.1:8b`)
   * `task == "hard"` (`explain_bug`) $\rightarrow$ `HARD_MODEL` (`gemini/gemini-3.5-flash-lite`)
   * Unknown task labels raise `ValueError` immediately.
2. **Error/Timeout Failover (`_call_model_detailed`):**
   * Calls `litellm.completion(..., timeout=120)` and tracks every attempted model ID in an `attempted: set[str]` collection.
   * On any API error, credential error, `503` service unavailability, or timeout, the gateway logs the failure and retries once using `FALLBACK_MODEL` (`ollama/llama3.1:8b`).
   * If `FALLBACK_MODEL` is already in `attempted` and also fails, the gateway raises a `RuntimeError` immediately rather than entering an infinite retry loop.
   * Verified both via a synthetic test (`openai/invalid-primary-model-test` $\rightarrow$ `ollama/llama3.1:8b` in `3.02s`) and during the live benchmark when `hard #7` encountered a transient Gemini `503 UNAVAILABLE` response and failed over cleanly to local Ollama.

---

## 2. Benchmark Results (20 Runs: 10 Easy + 10 Hard)

### Summary Table by Route

| Route | Model(s) Used | Runs | Avg Latency | Total Tokens | Avg Cost / Req | Total Cost |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`easy`** (Sentiment) | `ollama/llama3.1:8b` (10/10) | 10 | **0.62s** | 370 (349 in / 21 out) | **$0.000000** | **$0.000000** |
| **`hard`** (Bug Explanation) | `gemini/gemini-3.5-flash-lite` (9/10) + `ollama/llama3.1:8b` fallback (1/10 on live 503) | 10 | **5.86s** *(2.09s excl. fallback)* | 4,047 | **$0.000846** | **$0.008457** |
| **Routed Total** | Hybrid (`EASY_MODEL` + `HARD_MODEL`) | **20** | **3.24s** | **4,417** | **$0.000423** | **$0.008457** |
| **Baseline (All-Hard)** | `gemini/gemini-3.5-flash-lite` (all 20 calls) | 20 | ~2.09s | 4,417 | **$0.000470** | **$0.009392** |

### Per-Request Breakdown (20 Runs)

| Run | Task | Requested Model | Actual Model | Fallback? | Latency | Tokens (In + Out) | Cost (USD) |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| 1 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.75s | 32 + 2 = 34 | $0.000000 |
| 2 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.72s | 38 + 2 = 40 | $0.000000 |
| 3 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.62s | 33 + 2 = 35 | $0.000000 |
| 4 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.57s | 34 + 2 = 36 | $0.000000 |
| 5 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.57s | 33 + 2 = 35 | $0.000000 |
| 6 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.57s | 33 + 2 = 35 | $0.000000 |
| 7 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.71s | 36 + 2 = 38 | $0.000000 |
| 8 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.61s | 39 + 2 = 41 | $0.000000 |
| 9 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.46s | 35 + 2 = 37 | $0.000000 |
| 10 | `easy` | `ollama/llama3.1:8b` | `ollama/llama3.1:8b` | No | 0.64s | 36 + 3 = 39 | $0.000000 |
| 11 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 2.22s | 33 + 325 = 358 | $0.000822 |
| 12 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.44s | 35 + 341 = 376 | $0.000863 |
| 13 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.36s | 47 + 346 = 393 | $0.000879 |
| 14 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.94s | 53 + 593 = 646 | $0.001498 |
| 15 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.29s | 37 + 287 = 324 | $0.000729 |
| 16 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 3.54s | 29 + 354 = 383 | $0.000894 |
| 17 | `hard` | `gemini/gemini-3.5-flash-lite` | `ollama/llama3.1:8b` | **Yes (503)** | 39.80s | 53 + 305 = 358 | $0.000000 |
| 18 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.67s | 41 + 309 = 350 | $0.000785 |
| 19 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 1.65s | 37 + 354 = 391 | $0.000896 |
| 20 | `hard` | `gemini/gemini-3.5-flash-lite` | `gemini/gemini-3.5-flash-lite` | No | 3.73s | 36 + 432 = 468 | $0.001091 |

---

## 3. Recommended Routing Policy & Projected Savings

### Recommended Routing Policy
1. **Route short, bounded classification/extraction tasks to `EASY_MODEL` (`ollama/llama3.1:8b`):** Sentiment classification averaged **0.62s** per request at **$0.00** cost—over **3x faster** than the hosted model's `2.09s` average. Because 2 of the 10 local runs returned synonyms (`"Excellent"`) instead of strictly `"Positive"`, pair `EASY_MODEL` with lightweight output validation or structured/enum constraints and escalate to `HARD_MODEL` only when validation fails.
2. **Route multi-step code reasoning and synthesis tasks to `HARD_MODEL` (`gemini/gemini-3.5-flash-lite`):** Bug explanations require ~350–650 tokens of structured reasoning where the hosted model delivered consistent, well-formatted explanations in **~2.09s** (versus **~39.8s** on local hardware when `ollama/llama3.1:8b` handled a long explanation).
3. **Keep `FALLBACK_MODEL` on a separate failure domain with a strict `max_tokens` cap:** Routing cloud `503`/timeout failures to local `ollama/llama3.1:8b` prevented request drops during live traffic spikes, and capping fallback output length keeps local failover latency predictable.

### Projected Savings vs. Always Using `HARD_MODEL`
* **In this 50/50 benchmark (10 easy + 10 hard):** Routing saved **$0.000936** (`$0.008457` vs. `$0.009392`), or **10.0%**—and **100% of the cost** on the `easy` tier (`$0.000000` vs. `$0.000935` if those 10 short prompts ran on `HARD_MODEL`). Because `hard` outputs (~350 tokens) are ~150x longer than `easy` outputs (~2 tokens), `hard` requests dominate total token spend when split 50/50.
* **At realistic production traffic (80% easy / 20% hard, 10,000 requests/day):**
  * **Always `HARD_MODEL`:** $8,000 \times \$0.0000935 + 2,000 \times \$0.000940 \approx \mathbf{\$2.63/\text{day}}$ (**~$78.80/month**).
  * **Task-Aware Routed Gateway:** $8,000 \times \$0.00 + 2,000 \times \$0.000940 \approx \mathbf{\$1.88/\text{day}}$ (**~$56.40/month**), cutting spend by **~28.5%** while slashing average latency across the workload from **2.09s** down to **0.91s**. If `HARD_MODEL` uses a flagship reasoning tier (e.g., Gemini 2.5/3.1 Pro or GPT-4o at ~$0.008–$0.012 per hard call), routing 80% of traffic to `$0` local inference cuts total spend by **~75–80%**.

---

## 4. What I Learned

Treating model calls as shared team infrastructure rather than scattered SDK calls turns model selection, cost control, and reliability into centralized configuration instead of application rewrites. Routing through a single LiteLLM gateway let us pair a zero-cost, sub-second local model (`ollama/llama3.1:8b`) for simple classification with a stronger hosted model (`gemini/gemini-3.5-flash-lite`) for code reasoning without changing task code. Seeing a real `503 UNAVAILABLE` spike during the benchmark automatically fail over to local Ollama proved why loop-guarded fallbacks and per-route telemetry are essential in production. Finally, measuring tokens alongside latency showed that output token length—not just per-token price—drives cloud spend, making task-aware routing and output length budgets high-leverage engineering controls.