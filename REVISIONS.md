# Revisions (one change per revision, measured on the same machine, practice set)

Protocol: exact-match vs `practice/reference/expected.json` (must be 4/4) + interleaved
timing of my `run()` vs the house baseline's `run()` per case (3 reps, median), plus a
447-case fuzz vs the baseline (30 generator seeds x 4 indices incl. CRLF/bare endings,
26 adversarial, 300 random small cases with a tiny vocabulary for tie-heavy scripts).

- v1 — V-array Myers over interned line ids + flat trace, patch builder from the spec.
  Practice 4/4. Per-case 344–627ms vs baseline 647–930ms (1.03–2.52x, total ~1.85x)
  — below the >=2x stable target, so the hot loop was optimised next.
- v2 — Hot-loop optimisation only: trace buffer reused as scratch across cases, middle
  slices with distinct sentinel ids (bounds-check-free snake), each V[d-1] value read
  once (insertion candidate of k is the deletion candidate of k+2), edges split out.
  Practice 4/4, fuzz 447/447. Total 459.6ms vs baseline 1,656.9ms = 3.61x
  (per case 3.39–3.75x).
- v3 — Interior k-loop unrolled by 2 + backtrack/runs in flat typed arrays (no heap
  object per op). Practice 4/4, fuzz 447/447. Total 364.8ms vs baseline 1,417.1ms =
  3.88x (per case 3.64–4.07x). `grade-local --driver process`: passed=1,
  cases_passed 4/4, L1 regrade reproduced byte for byte.
