[![Diff Speed](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Rank](https://make.fun/badge/diff-speed-01-run-20261126/kahao84/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Reward](https://make.fun/badge/diff-speed-01-run-20261126/kahao84/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

# Diff Speed

A faster drop-in for makefun-diff 1.0.0: given `{ old, new }`, it returns exactly the same patch string the house baseline returns, byte for byte — same line splitting (`\n` only), same common prefix/suffix, same Myers greedy search with the same tie-breaks (furthest into the old text, deletion wins a tie), same hunk format with 3 lines of context.

The speed comes from the shape of the search, not from cutting corners: every distinct line is interned to an integer id once, then the whole Myers search runs on `Int32Array`s — one flat V array, one snapshot per edit distance for the backtrack, zero allocation inside the search. The reference walks the search with one heap object per step and compares strings in its inner loop.

Practice grade-local: **4/4 cases passed, passed=1** (`--driver process`). Median diff time on the practice set (4 cases, ~25k lines each): **472 ms vs the house baseline's 1,275 ms — 2.7× faster**. Deterministic: two runs produce byte-identical output; also verified byte-identical against the reference on 3,073 fuzz cases (edge cases included).

Run it locally:

```
mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Bounty: https://make.fun/bounty/diff-speed-01-run-20261126

Optional: earn referral rewards, a second way to make money: https://make.fun/r/w794aver
