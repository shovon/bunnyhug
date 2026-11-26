#!/usr/bin/env python3
"""More Opus builds of the eleven tickets, an uneven number per arm, so every style ends with five candidates.

    python3 seqbench/opus_more.py [--budget 130] [--workers 4] [--resume <run dir>]

Same sessions as `seq.py --suite ui --models opus`. --resume finishes a cut-off run: a sequence with tickets done
goes on from its last one, and one that never finished its first ticket starts again from the seed.
"""
import argparse, datetime, json, os, shutil, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import seq

COUNTS = {"baseline": 2, "ponytail": 4, "ken": 4, "bunnyhug-v8": 3}       # with the 3, 1, 1 and 2 that pass everything today: 5 each

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--budget", type=float, default=130.0); ap.add_argument("--workers", type=int, default=4); ap.add_argument("--resume")
    a = ap.parse_args()
    seq.S = seq.SUITES["ui"]
    seq.BUDGET["limit"], seq.BUDGET["session"] = a.budget, 5.0
    leaks = [str(p / n) for p in [seq.RUNS, *seq.RUNS.parents] for n in ("AGENTS.md", "CLAUDE.md") if (p / n).exists()]
    if leaks: sys.exit(f"instruction files above the run directory would leak into every arm: {leaks}")
    if seq.selftest(): sys.exit("checks are not valid; refusing to spend")
    cells = [(arm, i) for i in range(max(COUNTS.values())) for arm, n in COUNTS.items() if i < n]      # round robin, so a cut-off run stays balanced
    for arm, _ in cells: seq.arm_flags(arm)
    run_dir = Path(a.resume).resolve() if a.resume else seq.RUNS / f"ui-{datetime.datetime.now():%Y%m%d-%H%M%S}"
    steps = len(seq.S["tickets"].TICKETS)
    print(f"{len(cells)} sequences x {steps} steps -> {run_dir}", flush=True)
    def go(c):
        cell = run_dir / f"{c[0]}__opus__{c[1]}"
        if (cell / "results.json").exists(): return seq.advance(cell, c[0], "opus", c[1], json.loads((cell / "results.json").read_text()), steps)
        shutil.rmtree(cell, ignore_errors=True)                   # only the seed and a rolled-back first ticket
        return seq.run_sequence(run_dir, c[0], "opus", c[1], steps)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(go, cells))
    seq.report(run_dir)
