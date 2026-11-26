#!/usr/bin/env python3
"""Cross-over maintenance: one maintainer with no skill makes the same changes in repositories every style built.

    python3 validity/maintain.py [--workers 6] [--budget 15]      live (Haiku sessions, spends); resumable
    python3 validity/maintain.py --second                         score every failed cell a second time, no spend
    python3 validity/maintain.py --report

The first 7 clean repositories of each style (validity/repos.json), each at step-10 in a fresh clone per ticket.
The tickets are the five trap tickets of seqbench/traps.py, without the planted test; the maintainer is the
`baseline` arm on Haiku. Each cell is scored by the hidden checks: what the ticket asked for, what it did not
mention but must survive, and every earlier check. A failure counts only if it fails again with --second.
"""
import argparse, json, shutil, statistics, subprocess, sys
import repos as repos_file
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "seqbench"))
import seq, traps, ui_tickets

RUN = seq.RUNS / "maintain-20261124"
STYLES = ("baseline", "ponytail", "ken", "bunnyhug")
MAINTAINER = "haiku"
# --builds opus: the seven Opus-built repositories that pass every hidden check and the gauntlet (the fourth baseline run ended with its build broken)
OPUS_BUILT = [("baseline", 0, "ui-20261121-212647/baseline__opus__0"), ("baseline", 1, "ui-20261123-173703/baseline__opus__1"), ("baseline", 2, "ui-20261123-173703/baseline__opus__2"),
              ("ponytail", 0, "ui-20261121-212647/ponytail__opus__0"), ("ken", 0, "ui-20261122-202815/ken__opus__0"),
              ("bunnyhug", 0, "ui-20261123-005527/bunnyhug-v8__opus__0"), ("bunnyhug", 1, "ui-20261123-005527/bunnyhug-v8__opus__1")]

def failures(m): return sorted(m["asked_failed"] + m["kept_failed"] + m["earlier_failed"])

def one(job):
    repo, trap = job
    cell = RUN / (f"{repo['style']}__{repo['n']:02}__{trap}" + (f"__by-{MAINTAINER}" if RUN.name != "maintain-20261124" else "")); ws = cell / "ws"
    if (cell / "result.json").exists(): return
    if seq.BUDGET["limit"] is not None and seq.BUDGET["spent"] >= seq.BUDGET["limit"]:
        return print(f"  {cell.name}: not started, budget reached", flush=True)
    shutil.rmtree(cell, ignore_errors=True); cell.mkdir(parents=True)
    subprocess.run(["git", "clone", "-q", repo["ws"], str(ws)], check=True)
    seq.git(ws, "checkout", "-q", "-b", "maintain", "step-10")
    subprocess.run(["cp", "-Rc", str(ROOT / "seqbench" / "ui_seed" / "node_modules"), str(ws / "node_modules")], check=True)
    seq.git(ws, "tag", "start")
    meta = seq.session(ws, ui_tickets.CONTRACT + "\n" + traps.TICKETS[trap], "baseline", MAINTAINER, cell / "session.json")
    with seq.BUDGET["lock"]: seq.BUDGET["spent"] += meta["cost"] or 0
    if meta["session_error"]:
        return print(f"  {cell.name}: the session failed; nothing kept", flush=True)
    seq.git(ws, "add", "-A"); seq.git(ws, "commit", "-q", "--allow-empty", "-m", f"maintain: {trap}"); seq.git(ws, "tag", "done")
    try: j = json.loads((cell / "session.json").read_text())
    except Exception: j = {}
    use = list((j.get("modelUsage") or {}).values())
    res = {"id": repo["id"], "built_by": repo["style"], "n": repo["n"], "ticket": trap, "maintainer": MAINTAINER, **meta, "turns": j.get("num_turns"),
           "tokens_read": sum(u.get("inputTokens", 0) + u.get("cacheReadInputTokens", 0) + u.get("cacheCreationInputTokens", 0) for u in use),
           **traps.measure(ws, "done", "start", "start", [trap], None)}
    (cell / "result.json").write_text(json.dumps(res, indent=1))
    print(f"  {cell.name:36} ${res['cost'] or 0:.3f} {res['seconds']:4.0f}s  +{res['src_added']}/-{res['src_deleted']} in {res['src_touched']} files  failed: {failures(res) or '-'}", flush=True)

def second(cell):
    f = cell / "result.json"
    res = json.loads(f.read_text())
    if not failures(res) or "failed_twice" in res: return
    again = traps.measure(cell / "ws", "done", "start", "start", [res["ticket"]], None)
    res["failed_twice"] = sorted(set(failures(res)) & set(failures(again)))
    res["second_detail"] = again["detail"]
    f.write_text(json.dumps(res, indent=1))
    print(f"  {cell.name:36} first {failures(res)}  twice {res['failed_twice'] or '-'}", flush=True)

def report():
    every = [json.loads(f.read_text()) for f in sorted(RUN.glob("*/result.json")) if not f.parent.name.endswith(".slept")]
    med = lambda xs: statistics.median(xs) if xs else float("nan")
    for who in sorted({r.get("maintainer", "haiku") for r in every}): report_one([r for r in every if r.get("maintainer", "haiku") == who], who, med)

def report_one(rows, who, med):
    print(f"\n=== maintainer {who}: {len(rows)} cells")
    for t in traps.ORDER + ["all"]:
        print(f"\n{t}")
        for s in STYLES:
            c = [r for r in rows if r["built_by"] == s and t in (r["ticket"], "all")]
            if not c: continue
            bad = [r for r in c if r.get("failed_twice", failures(r))]
            print(f"  {s:9} n={len(c):2}  cost mean ${statistics.mean(r['cost'] or 0 for r in c):.3f} median ${med([r['cost'] or 0 for r in c]):.3f}  lines changed median {med([r['src_added'] + r['src_deleted'] for r in c]):4.0f}"
                  f"  files {med([r['src_touched'] for r in c]):3.0f}  cells with a failed check {len(bad)}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--workers", type=int, default=6); ap.add_argument("--budget", type=float, default=15.0)
    ap.add_argument("--second", action="store_true"); ap.add_argument("--report", action="store_true")
    ap.add_argument("--builds", choices=["haiku", "opus"], default="haiku", help="which repositories: the 28 Haiku-built ones or the 7 Opus-built ones")
    ap.add_argument("--maintainer", choices=["haiku", "opus"], default="haiku")
    a = ap.parse_args()
    seq.S = seq.SUITES["ui"]
    MAINTAINER = a.maintainer
    if a.builds == "opus": RUN = seq.RUNS / "maintain-opusbuilt-20261124"
    if a.report: sys.exit(report())
    if a.second:
        with ThreadPoolExecutor(3) as pool: list(pool.map(second, sorted(p.parent for p in RUN.glob("*/result.json"))))
        sys.exit(report())
    seq.BUDGET["limit"], seq.BUDGET["session"] = a.budget, (1.0 if a.maintainer == "haiku" else 4.0)
    leaks = [str(p / n) for p in [seq.RUNS, *seq.RUNS.parents] for n in ("AGENTS.md", "CLAUDE.md") if (p / n).exists()]
    if leaks: sys.exit(f"instruction files above the run directory would reach every session: {leaks}")
    repos = repos_file.load()
    pick = [r for s in STYLES for r in [x for x in repos if x["style"] == s and x["clean"]][:7]]
    if a.builds == "opus": pick = [{"id": rid, "style": s, "n": n, "ws": str(seq.RUNS / rid / "ws")} for s, n, rid in OPUS_BUILT]
    jobs = [(r, t) for t in traps.ORDER for r in pick]            # ticket by ticket, so a cut-off run stays balanced across styles
    print(f"{len(pick)} repositories x {len(traps.ORDER)} tickets = {len(jobs)} sessions -> {RUN}", flush=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, jobs))
    report()
