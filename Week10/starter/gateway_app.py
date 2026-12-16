"""AI-Native Teams — gateway + routing implementation for Week 10.

Two LLM tasks of different difficulty, both routed through ONE gateway function so you
can swap/route models in one place.

Uses LiteLLM (https://docs.litellm.ai) as an OpenAI-compatible gateway across providers.
Defaults EASY_MODEL and FALLBACK_MODEL to a local Ollama model ($0) and HARD_MODEL
to a hosted model based on configured environment variables.

Setup:
    pip install -r requirements.txt
    export GEMINI_API_KEY=...        # or OPENAI_API_KEY=...
Run:
    python gateway_app.py
"""
from __future__ import annotations

from dataclasses import dataclass
import os
import time
from typing import Any

import litellm


def _resolve_hard_model() -> str:
    """Resolve HARD_MODEL from env, defaulting by available provider API key."""
    explicit = os.getenv("HARD_MODEL")
    if explicit:
        return explicit
    if os.getenv("GEMINI_API_KEY"):
        return "gemini/gemini-3.5-flash-lite"
    if os.getenv("OPENAI_API_KEY"):
        return "gpt-4o-mini"
    return "gpt-4o-mini"


EASY_MODEL = os.getenv("EASY_MODEL", "ollama/llama3.1:8b")
FALLBACK_MODEL = os.getenv("FALLBACK_MODEL", "ollama/llama3.1:8b")
HARD_MODEL = _resolve_hard_model()

TASK_MODELS: dict[str, str] = {
    "easy": EASY_MODEL,
    "hard": HARD_MODEL,
}


@dataclass
class CallRecord:
    """Metrics and output captured for a single routed or direct model call."""

    requested_model: str
    model_used: str
    fallback_used: bool
    latency_s: float
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost_usd: float
    text: str


# Stores CallRecord entries for calls made through route().
ROUTE_HISTORY: list[CallRecord] = []


def _extract_text(resp: Any) -> str:
    choices = getattr(resp, "choices", None)
    if choices is None and isinstance(resp, dict):
        choices = resp["choices"]
    first = choices[0]
    message = getattr(first, "message", None)
    if message is None and isinstance(first, dict):
        message = first["message"]
    content = getattr(message, "content", None)
    if content is None and isinstance(message, dict):
        content = message.get("content", "")
    return (content or "").strip()


def _extract_tokens(resp: Any) -> tuple[int, int]:
    usage = getattr(resp, "usage", None)
    if usage is None and isinstance(resp, dict):
        usage = resp.get("usage")
    if usage is None:
        return 0, 0
    if isinstance(usage, dict):
        prompt_tokens = int(usage.get("prompt_tokens") or 0)
        completion_tokens = int(usage.get("completion_tokens") or 0)
        return prompt_tokens, completion_tokens
    prompt_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
    completion_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
    return prompt_tokens, completion_tokens


def _estimate_hosted_cost(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    """Estimate USD cost using litellm.cost_per_token (returns 0.0 for ollama/*)."""
    if model.startswith("ollama/"):
        return 0.0
    try:
        prompt_cost, completion_cost = litellm.cost_per_token(
            model=model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
        )
        return float(prompt_cost) + float(completion_cost)
    except Exception:  # noqa: BLE001
        return 0.0


def _compute_cost(
    model: str,
    resp: Any,
    prompt_tokens: int,
    completion_tokens: int,
) -> float:
    """Compute USD cost: 0.0 for ollama/*, completion_cost with cost_per_token fallback."""
    if model.startswith("ollama/"):
        return 0.0
    try:
        cost = litellm.completion_cost(completion_response=resp)
        if cost is not None:
            return float(cost)
    except Exception:  # noqa: BLE001
        pass
    return _estimate_hosted_cost(model, prompt_tokens, completion_tokens)


def _call_model_detailed(model: str, prompt: str) -> CallRecord:
    """Execute a model call with loop-guarded fallback and full metrics capture."""
    attempted: set[str] = set()
    current_model = model
    last_exc: Exception | None = None

    while current_model not in attempted:
        attempted.add(current_model)
        started = time.perf_counter()
        try:
            resp = litellm.completion(
                model=current_model,
                messages=[{"role": "user", "content": prompt}],
                timeout=120,
            )
            latency_s = time.perf_counter() - started
            text = _extract_text(resp)
            prompt_tokens, completion_tokens = _extract_tokens(resp)
            cost_usd = _compute_cost(current_model, resp, prompt_tokens, completion_tokens)
            return CallRecord(
                requested_model=model,
                model_used=current_model,
                fallback_used=(current_model != model),
                latency_s=latency_s,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=prompt_tokens + completion_tokens,
                cost_usd=cost_usd,
                text=text,
            )
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            latency_s = time.perf_counter() - started
            print(
                f"[fallback] model={current_model} failed after {latency_s:.2f}s "
                f"({type(exc).__name__}: {exc})"
            )
            if FALLBACK_MODEL in attempted:
                break
            print(f"[fallback] retrying with FALLBACK_MODEL={FALLBACK_MODEL}")
            current_model = FALLBACK_MODEL

    raise RuntimeError(
        f"All model attempts failed (attempted={sorted(attempted)}): {last_exc}"
    ) from last_exc


def call_model(model: str, prompt: str) -> str:
    """Single choke point for all model calls — route, log, and fall back here."""
    return _call_model_detailed(model, prompt).text


def route(task: str, prompt: str) -> str:
    """Route 'easy' to EASY_MODEL and 'hard' to HARD_MODEL."""
    if task not in TASK_MODELS:
        raise ValueError(f"Unknown task {task!r}; expected one of {sorted(TASK_MODELS)}")
    model = TASK_MODELS[task]
    record = _call_model_detailed(model, prompt)
    ROUTE_HISTORY.append(record)
    fb_tag = " fallback=True" if record.fallback_used else ""
    print(
        f"[{task}] model={record.model_used}{fb_tag} "
        f"latency={record.latency_s:.2f}s "
        f"tokens={record.total_tokens} (in={record.prompt_tokens}, out={record.completion_tokens}) "
        f"cost=${record.cost_usd:.6f}"
    )
    return record.text


# --- The two tasks -----------------------------------------------------------------
def classify_sentiment(review: str) -> str:  # EASY
    return route("easy", f"Reply with one word (positive/negative/neutral): {review}")


def explain_bug(code: str) -> str:  # HARD
    return route("hard", f"Explain the bug in this code and suggest a fix:\n{code}")


# --- Verification & 20-run benchmark -----------------------------------------------
SENTIMENT_INPUTS: list[str] = [
    "This product totally changed my morning routine!",
    "Terrible build quality—broke within two days of normal use.",
    "It arrived on Tuesday in standard cardboard packaging.",
    "Best noise-canceling headphones I have ever owned.",
    "Customer support never replied to my three emails.",
    "The battery lasts about as long as advertised.",
    "Setup took less than a minute and everything synced right away.",
    "Overpriced for what you get; the free tier was actually better.",
    "Average coffee maker, nothing special but no complaints either.",
    "Exceeded all my expectations—already ordered a second one.",
]

BUGGY_SNIPPETS: list[str] = [
    "def avg(xs): return sum(xs) / len(xs)  # crashes on []",
    "def append_item(x, items=[]):\n    items.append(x)\n    return items",
    (
        "def find_max(nums):\n"
        "    m = 0\n"
        "    for n in nums:\n"
        "        if n > m: m = n\n"
        "    return m"
    ),
    (
        "def remove_evens(nums):\n"
        "    for i, n in enumerate(nums):\n"
        "        if n % 2 == 0: nums.pop(i)\n"
        "    return nums"
    ),
    "def read_first_line(path):\n    f = open(path)\n    return f.readline()",
    "def is_palindrome(s):\n    return s == s.reverse()",
    (
        "def count_words(text):\n"
        "    counts = {}\n"
        "    for w in text.split():\n"
        "        counts[w] += 1\n"
        "    return counts"
    ),
    (
        "def safe_divide(a, b):\n"
        "    try:\n"
        "        return a / b\n"
        "    except:\n"
        "        return 0"
    ),
    "def get_user_name(user):\n    return user['name'] if user != None else 'anon'",
    "def make_multipliers():\n    return [lambda x: i * x for i in range(4)]",
]


def verify_fallback() -> None:
    """Run one synthetic fallback test (excluded from benchmark metrics)."""
    print("=== Fallback Verification (excluded from benchmark) ===")
    invalid_model = "openai/invalid-primary-model-test"
    record = _call_model_detailed(
        invalid_model,
        "Reply with one word: ok",
    )
    print(
        f"[fallback-test] requested={record.requested_model} "
        f"used={record.model_used} fallback_used={record.fallback_used} "
        f"latency={record.latency_s:.2f}s output={record.text!r}"
    )


def _summarize_group(label: str, records: list[CallRecord]) -> tuple[float, int, float, float]:
    count = len(records)
    avg_latency = sum(r.latency_s for r in records) / count if count else 0.0
    total_tokens = sum(r.total_tokens for r in records)
    total_cost = sum(r.cost_usd for r in records)
    avg_cost = total_cost / count if count else 0.0
    print(
        f"{label:<16} | {count:>5} | {avg_latency:>10.2f}s | {total_tokens:>10} | "
        f"${avg_cost:>11.6f} | ${total_cost:>10.6f}"
    )
    return avg_latency, total_tokens, avg_cost, total_cost


def run_benchmark() -> None:
    """Run 10 easy + 10 hard requests through route() and print summary metrics."""
    print("\n=== 20-Run Benchmark ===")
    print(f"EASY_MODEL={EASY_MODEL} | HARD_MODEL={HARD_MODEL} | FALLBACK_MODEL={FALLBACK_MODEL}")

    ROUTE_HISTORY.clear()

    for idx, review in enumerate(SENTIMENT_INPUTS, start=1):
        out = classify_sentiment(review)
        print(f"  -> easy #{idx} output: {out!r}")

    easy_records = list(ROUTE_HISTORY)

    for idx, snippet in enumerate(BUGGY_SNIPPETS, start=1):
        out = explain_bug(snippet)
        preview = out.splitlines()[0][:80] if out else ""
        print(f"  -> hard #{idx} output: {preview!r}")
        if idx < len(BUGGY_SNIPPETS):
            time.sleep(1.5)

    all_records = list(ROUTE_HISTORY)
    hard_records = all_records[len(easy_records):]

    print("\n=== Summary Table ===")
    header = (
        f"{'Group':<16} | {'Calls':>5} | {'Avg Latency':>11} | {'Total Tok':>10} | "
        f"{'Avg Cost':>12} | {'Total Cost':>10}"
    )
    print(header)
    print("-" * len(header))
    _summarize_group("easy", easy_records)
    _summarize_group("hard", hard_records)
    _, _, _, total_routed_cost = _summarize_group("routed (all 20)", all_records)

    estimated_all_hard_cost = sum(
        r.cost_usd
        if r.model_used == HARD_MODEL
        else _estimate_hosted_cost(HARD_MODEL, r.prompt_tokens, r.completion_tokens)
        for r in all_records
    )
    savings_usd = estimated_all_hard_cost - total_routed_cost
    savings_pct = (
        (savings_usd / estimated_all_hard_cost) * 100.0
        if estimated_all_hard_cost > 0
        else 0.0
    )

    print("\n=== Cost Comparison vs All-HARD_MODEL ===")
    print(f"Total routed cost (20 calls):        ${total_routed_cost:.6f}")
    print(f"Estimated all-HARD_MODEL cost (20):  ${estimated_all_hard_cost:.6f}")
    print(f"Estimated savings:                   ${savings_usd:.6f} ({savings_pct:.1f}%)")


if __name__ == "__main__":
    verify_fallback()
    run_benchmark()
