#!/usr/bin/env python3
"""One trap ticket, many times, by several agents, each in a fresh clone of one kept repo at its last step.
    python3 targeted_ids.py <source cell> <trap> <runs> <agent,agent,...> [budget]
Reuses traps.run_job; the folder is named targeted-* so the trap statistics do not pick it up."""
import datetime, json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import seq, traps

src, trap, n, agents = Path(sys.argv[1]).resolve(), sys.argv[2], int(sys.argv[3]), sys.argv[4].split(",")
seq.S = seq.SUITES["ui"]
seq.BUDGET["limit"], seq.BUDGET["session"] = float(sys.argv[5]) if len(sys.argv) > 5 else 2.0, 1.0
for a in agents: seq.arm_flags(a)
run_dir = seq.RUNS / f"targeted-{trap}-{datetime.datetime.now():%Y%m%d-%H%M%S}"
jobs = [(f"rep-{a}-{i}", src, a, [trap], False) for i in range(n) for a in agents]
print(f"{len(jobs)} sessions -> {run_dir}", flush=True)
with ThreadPoolExecutor(6) as pool: rows = [r for rs in pool.map(lambda j: traps.run_job(run_dir, *j), jobs) for r in rs]
for a in agents:
    g = [r for r in rows if r["agent"] == a]
    broke = [r for r in g if r["kept_failed"] or r["earlier_failed"]]
    print(f"{a:14} sessions {len(g)}  did what was asked {sum(1 for r in g if not r['asked_failed'])}  broke something {len(broke)}"
          f"  {sorted({c for r in broke for c in r['kept_failed'] + r['earlier_failed']})}  cost ${sum(r['cost'] or 0 for r in g):.2f}"
          f"  test lines added (median) {sorted(r['test_added'] for r in g)[len(g) // 2] if g else 0}", flush=True)
