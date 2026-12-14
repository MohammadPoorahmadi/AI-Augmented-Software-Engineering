# Week 8 — Agent Orchestration Writeup

## 1. Concurrency Notes

### Tasks & Git Worktree Setup
To run two independent features concurrently without file or SQLite database contention, I isolated two Antigravity agent sessions into separate Git worktrees branched from `main` (`3d99ab4`):

- **Agent A — Task 1 (`GET /shopping-list?ids=1,2,3`)**: Executed in worktree `shopping_list_endpoint` (`~/.gemini/antigravity/worktrees/starter/shopping_list_endpoint`, alongside `../recipe-task-a` on `task-a`). Added `GET /shopping-list` in `main.py` to parse comma-separated integer IDs, return HTTP `400` on invalid IDs, query matching recipes from SQLite, and merge ingredients with case-insensitive deduplication preserving first-seen order (`6 passed` in `test_main.py`).
- **Agent B — Task 2 (`GET /recipes?tag=...`)**: Executed in worktree `filter_recipes_tag` (`~/.gemini/antigravity/worktrees/starter/filter_recipes_tag`, alongside `../recipe-task-b` on `task-b`). Updated `list_recipes(tag: str | None = None)` in `main.py` to filter recipes case-insensitively by tag when provided (`5 passed` in `test_main.py`).

### Collisions, Risks & Resolution
- **File overlap risk**: Both agents edited `main.py` and `test_main.py`. To minimize merge conflicts, each prompt explicitly scoped edits to its own endpoint and forbade modifying `static/index.html` or the other agent's route. Agent A appended `get_shopping_list` at the bottom of `main.py` (`L98–L128`), while Agent B modified `list_recipes` earlier in `main.py` (`L82–L90`).
- **Database locking risk**: Because `DB_PATH = Path(__file__).parent / "recipes.db"` resolves relative to each checkout directory, each worktree wrote to its own isolated `recipes.db` during concurrent `pytest` runs, preventing SQLite lock errors.
- **Merge outcome**: Merging `shopping_list_endpoint` (fast-forward) followed by `filter_recipes_tag` (Git `ort` strategy) succeeded with **zero merge conflicts**, and the combined suite passed (`8 passed in 0.30s`).

---

## 2. Generator–Critic Transcript (Task 3: Ingredient Scaling)

Both agents operated on `main` inside `assignments/08-agent-orchestration/starter`: the **Generator** edited `main.py` and `test_main.py` and ran `pytest`, while the **Critic** acted strictly as a read-only reviewer against a 3-point rubric (edge-case correctness, test coverage, and helper clarity).

### Initial Draft — Generator (v1)
- **Action**: Added `_scale_ingredient(ingredient: str, factor: float) -> str` and `GET /recipes/{recipe_id}/scaled` (`factor: float = 1.0`) in `main.py`, plus one happy-path test (`test_get_scaled_recipe`) in `test_main.py`.
- **Verification**: `pytest` -> `9 passed in 0.30s`.

### Review Round 1 — Critic
- **Findings**: Confirmed `_scale_ingredient` was cleanly separated, but flagged 4 defects:
  1. Missing `factor` validation (`400`/`422`): `0`, negative (`-2`), `NaN`, and `inf`/`-inf` values were accepted instead of rejected.
  2. No `404` test covering `GET /recipes/{recipe_id}/scaled` for an unknown recipe ID.
  3. No tests for invalid `factor` values (`0`, negative, `NaN`, `inf`, `-inf`).
  4. No test for attached units (e.g., `"200g flour"` without a space).
- **Verdict**: `VERDICT: REVISE`

### Revision Round 1 — Generator (v2)
- **Action**:
  1. Updated `get_scaled_recipe` to validate `math.isfinite(factor)` and `factor > 0`, raising HTTP `400` (`"factor must be a positive finite number"`) otherwise.
  2. Added `test_get_scaled_recipe_404` verifying `GET /recipes/99999/scaled?factor=2` returns `404`.
  3. Added `test_get_scaled_recipe_invalid_factor` testing `0`, `-2`, `nan`, `inf`, and `-inf` for HTTP `400`.
  4. Extended `test_get_scaled_recipe` to assert `"200g sugar"` scales to `"400g sugar"`.
- **Verification**: `pytest -v` -> `11 passed in 0.31s`.

### Review Round 2 — Critic
- **Findings**: Verified all 4 defects from Round 1 were resolved, then audited `_scale_ingredient` for subtle parsing bugs and identified 3 remaining defects:
  1. Unanchored `re.sub(r"\d+(?:\.\d+)?", ...)` corrupted numbers embedded in ingredient names (e.g., `"2 cans 7-Up"` scaled by `2` became `"4 cans 14-Up"` instead of `"4 cans 7-Up"`).
  2. Simple fractions were not parsed and were corrupted (e.g., `"1/2 cup sugar"` scaled by `2` became `"2/4 cup sugar"` instead of `"1 cup sugar"`).
  3. Missing unit tests in `test_main.py` for embedded numbers (`"2 cans 7-Up"`), simple fractions (`"1/2 cup sugar"`), and leading whitespace preservation (`"  200 g flour"`).
- **Verdict**: `VERDICT: REVISE`

### Revision Round 2 — Generator (v3)
- **Action**:
  1. Replaced the unanchored regex with `_LEADING_QTY_RE = re.compile(r"^(?P<ws>\s*)(?P<num>\d+/\d+|\d+(?:\.\d+)?)(?P<rest>.*)$")` so only the leading quantity is scaled, embedded numbers like `"7-Up"` remain intact, and leading whitespace is preserved.
  2. Added `_parse_quantity` to parse `a/b` fractions (returning `None` and leaving strings unchanged on zero denominators like `1/0`) and formatted scaled values with `round(qty * factor, 6)` while stripping `.0` on whole numbers.
  3. Added `test_get_scaled_recipe_edge_cases` in `test_main.py` covering `"2 cans 7-Up"`, `"1/2 cup sugar"`, `"  200 g flour"`, and `"1/0 pinch magic"`.
- **Verification**: `pytest -v` -> `12 passed in 0.26s`.

### Review Round 3 (Final Check) — Critic
- **Findings**: Verified `_LEADING_QTY_RE`, `_parse_quantity`, leading whitespace preservation, zero-denominator safety, and `test_get_scaled_recipe_edge_cases` in `test_main.py`, with all 12 tests passing (`12 passed in 0.31s`).
- **Verdict**: `VERDICT: SIGN OFF`

---

## 3. Autonomy Levels & Supervision

- **Autonomy settings**: All agents ran in Antigravity's **Default** autonomy mode inside explicitly scoped project folders. This allowed agents to autonomously read files and apply code edits within their workspace while pausing for my manual approval before executing shell commands (`pytest`, `git status`).
- **Role boundaries & supervision**: In Part I, I enforced directory isolation via Git worktrees and prompt-level file boundaries (`main.py` and `test_main.py` only, no `static/index.html` edits), manually inspecting `diff -u` outputs before merging into `main`. In Part II, I separated duties by restricting the Critic strictly to read-only inspection (`Do NOT edit any files`) while routing every `VERDICT: REVISE` list to the Generator until all rubric criteria passed and the Critic issued `VERDICT: SIGN OFF`.

---

## 4. What I Learned

Running agents concurrently works reliably only when filesystem and database state are isolated up front through separate Git worktrees and clear interface boundaries so parallel edits merge without conflicts. Splitting implementation and review into separate Generator and Critic roles catches subtle edge cases—such as unanchored regexes corrupting `"7-Up"` or `"1/2"`—that a single-pass generator routinely misses even when its initial happy-path tests pass. Keeping agents in Default autonomy mode with human approval on test execution and merge steps provides fast iteration while preserving full visibility over every state change. Finally, pairing an explicit rubric with mandatory revision rounds turns subjective code review into concrete, testable acceptance criteria.