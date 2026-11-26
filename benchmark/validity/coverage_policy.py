#!/usr/bin/env python3
"""The coverage policy: one maintainer with no skill is told to bring unit-test coverage to 100% in each repository.

    python3 validity/coverage_policy.py --before                 unit coverage as built, no spend
    python3 validity/coverage_policy.py [--workers 6] [--budget 10]   the sessions (Haiku, spends); resumable
    python3 validity/coverage_policy.py --score [--workers 3]    coverage, build, own tests and hidden checks on each result
    python3 validity/coverage_policy.py --second                 score every failed cell a second time, one at a time
    python3 validity/coverage_policy.py --report

Unit coverage is the share of decision-carrying spots in .ts source (mutate.py's sites, tests and .tsx aside) that
ran inside a process which loaded a test file. Design and predictions: README.md, "The coverage policy".
"""
import argparse, json, os, shutil, signal, statistics, subprocess, sys, tarfile, tempfile
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "seqbench")); sys.path.insert(0, str(ROOT / "validity"))
import seq, traps, ui_tickets, mutate, reach

RUN = seq.RUNS / "coverage-20261125"
MAINTAINER = "haiku"
BROKEN = ("ui-20261123-173703/baseline__opus__0", "ui-20261125-084249/baseline__opus__1")      # Opus builds that ended unable to build
STYLES = ("baseline", "ponytail", "ken", "bunnyhug")
TICKET = """Ticket: the unit-test coverage rule

The team has adopted a rule: every line of TypeScript source in this repository must be executed by a unit test.

- A unit test is a `node --test` test that calls the code inside its own process. A test that starts the server
  as a separate process, or runs the command-line tool as a separate process, does not count towards the rule.
- In scope: every `.ts` source file. Out of scope: React components (`.tsx` files), test files and configuration.
- `node --test --experimental-test-coverage` prints line coverage per file. A file that no unit test imports is
  at 0%, whether or not it is listed.
- You may move code between files or restructure it to make it testable. The app must behave exactly as before:
  `npm run build` and every existing test must still pass.

Bring the repository to 100% under this rule, or as close to it as you can get.
"""

def unit_coverage(code):
    """Of the decision-carrying spots in .ts source: how many ran in a test's own process, and in any process."""
    code = Path(code).resolve()
    with tempfile.TemporaryDirectory() as tmp:
        cov, flush = Path(tmp) / "cov", Path(tmp) / "flush.mjs"
        flush.write_text(reach.FLUSH)
        env = {**os.environ, "NODE_V8_COVERAGE": str(cov), "NODE_OPTIONS": f"--import {flush}"}
        p = subprocess.Popen(["node", "--test", "--test-concurrency=2"], cwd=code, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try: rc = p.wait(timeout=600)
        except subprocess.TimeoutExpired: rc = None
        try: os.killpg(p.pid, signal.SIGKILL if rc is None else signal.SIGTERM)
        except ProcessLookupError: pass
        root, unit, anyp = str(code) + "/", {}, {}
        for f in cov.glob("*.json") if cov.exists() else []:
            try: scripts = json.loads(f.read_text()).get("result", [])
            except Exception: continue
            mine = [(unquote(s["url"])[7 + len(root):], [(r["startOffset"], r["endOffset"], r["count"]) for fn in s["functions"] for r in fn["ranges"]])
                    for s in scripts if s["url"].startswith("file://") and unquote(s["url"])[7:].startswith(root) and "/node_modules/" not in s["url"]]
            in_test = any(mutate.is_test(Path(rel)) for rel, _ in mine)
            for rel, ranges in mine:
                anyp.setdefault(rel, []).append(ranges)
                if in_test: unit.setdefault(rel, []).append(ranges)
    spots = [s for s in mutate.sites(code) if s[1].endswith(".ts")]
    hit_unit = hit_any = 0
    for _, rel, ln, a, *_ in spots:
        text = (code / rel).read_text(errors="ignore").split("\n")
        off = sum(len(l) + 1 for l in text[:ln]) + a
        hit_unit += reach.ran(unit.get(rel, []), off); hit_any += reach.ran(anyp.get(rel, []), off)
    return {"spots": len(spots), "unit": hit_unit, "any": hit_any, "suite": "pass" if rc == 0 else "hang" if rc is None else "fail"}

def export(ws, tag, dest):
    tar = Path(str(dest) + ".tar")
    subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), tag], cwd=ws, check=True)
    with tarfile.open(tar) as t: t.extractall(dest, filter="data")
    subprocess.run(["cp", "-Rc", str(mutate.MODULES), str(Path(dest) / "node_modules")], check=True)
    return Path(dest)

def cell_of(repo): return RUN / (f"{repo['style']}__{repo['n']:02}" + (f"__by-{MAINTAINER}" if RUN.name != "coverage-20261125" else ""))

def before(repo):
    f = cell_of(repo) / "before.json"
    if f.exists(): return
    f.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        code = export(repo["ws"], "step-10", Path(tmp) / "code")
        subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300)
        res = unit_coverage(code)
    f.write_text(json.dumps(res)); print(f"  {f.parent.name:14} before: unit {res['unit']}/{res['spots']}  any process {res['any']}/{res['spots']}  suite {res['suite']}", flush=True)

def session(repo):
    cell = cell_of(repo); ws = cell / "ws"
    if (cell / "session-meta.json").exists(): return
    if seq.BUDGET["limit"] is not None and seq.BUDGET["spent"] >= seq.BUDGET["limit"]:
        return print(f"  {cell.name}: not started, budget reached", flush=True)
    shutil.rmtree(ws, ignore_errors=True)
    subprocess.run(["git", "clone", "-q", repo["ws"], str(ws)], check=True)
    seq.git(ws, "checkout", "-q", "-b", "coverage", "step-10")
    subprocess.run(["cp", "-Rc", str(ROOT / "seqbench" / "ui_seed" / "node_modules"), str(ws / "node_modules")], check=True)
    seq.git(ws, "tag", "start")
    meta = seq.session(ws, ui_tickets.CONTRACT + "\n" + TICKET, "baseline", MAINTAINER, cell / "session.json")
    with seq.BUDGET["lock"]: seq.BUDGET["spent"] += meta["cost"] or 0
    try: j = json.loads((cell / "session.json").read_text())
    except Exception: j = {}
    capped = "budget" in str(j.get("subtype", "")) or "turns" in str(j.get("subtype", ""))
    if meta["session_error"] and not capped:        # a usage limit, a crash or the time limit: nothing kept, run it again later
        os.replace(cell / "session.json", cell / "session.failed.json")
        return print(f"  {cell.name}: the session failed ({str(j.get('result'))[:80]}); nothing kept", flush=True)
    seq.git(ws, "add", "-A"); seq.git(ws, "commit", "-q", "--allow-empty", "-m", "coverage rule"); seq.git(ws, "tag", "done")
    use = list((j.get("modelUsage") or {}).values())
    meta.update({"capped": capped, "turns": j.get("num_turns"), "tokens_read": sum(u.get("inputTokens", 0) + u.get("cacheReadInputTokens", 0) + u.get("cacheCreationInputTokens", 0) for u in use)})
    (cell / "session-meta.json").write_text(json.dumps(meta))
    print(f"  {cell.name:24} ${meta['cost'] or 0:.3f} {meta['seconds']:5.0f}s  turns {meta['turns']}{'  CAPPED' if capped else ''}", flush=True)

def score(repo):
    cell = cell_of(repo); ws = cell / "ws"
    if (cell / "result.json").exists() or not (cell / "session-meta.json").exists(): return
    with tempfile.TemporaryDirectory() as tmp:
        code = export(ws, "done", Path(tmp) / "code")
        build = subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300).returncode == 0
        after = unit_coverage(code)
    checks = traps.measure(ws, "done", "start", "start", [], None)
    res = {"id": repo["id"], "built_by": repo["style"], "n": repo["n"], "maintainer": MAINTAINER, **json.loads((cell / "session-meta.json").read_text()), "before": json.loads((cell / "before.json").read_text()),
           "after": after, "build_passes": build, **checks}
    (cell / "result.json").write_text(json.dumps(res, indent=1))
    print(f"  {cell.name:14} unit {pct(res['before'])}% -> {pct(after)}%  tests +{res['test_added']}  source +{res['src_added']}/-{res['src_deleted']} in {res['src_touched']} files  build {'ok' if build else 'FAILS'}  own tests {after['suite']}  hidden checks failed: {res['detail'] and [d.split(':')[0] for d in res['detail']] or '-'}", flush=True)

def second(cell):
    f = cell / "result.json"; res = json.loads(f.read_text())
    if not res["detail"] or "failed_twice" in res: return
    again = traps.measure(cell / "ws", "done", "start", "start", [], None)
    res["failed_twice"] = sorted({d.split(":")[0] for d in res["detail"]} & {d.split(":")[0] for d in again["detail"]})
    f.write_text(json.dumps(res, indent=1)); print(f"  {cell.name:14} first {[d.split(':')[0] for d in res['detail']]}  twice {res['failed_twice'] or '-'}", flush=True)

pct = lambda c: round(100 * c["unit"] / c["spots"]) if c["spots"] else 0

def report():
    every = [json.loads(f.read_text()) for f in sorted(RUN.glob("*/result.json"))]
    for who in sorted({r.get("maintainer", "haiku") for r in every}):
        print(f"\n=== {RUN.name}, maintainer {who}"); report_one([r for r in every if r.get("maintainer", "haiku") == who])

def report_one(rows):
    med = statistics.median
    for s in STYLES:
        c = [r for r in rows if r["built_by"] == s]
        if not c: continue
        gain = [pct(r["after"]) - pct(r["before"]) for r in c]
        print(f"{s:9} n={len(c)}  unit coverage {med([pct(r['before']) for r in c]):.0f}% -> {med([pct(r['after']) for r in c]):.0f}% (at 90%+: {sum(pct(r['after']) >= 90 for r in c)})  cost mean ${statistics.mean(r['cost'] or 0 for r in c):.3f}"
              f"  per point ${sum(r['cost'] or 0 for r in c) / max(1, sum(gain)):.4f}  test lines +{med([r['test_added'] for r in c]):.0f}  source changed {med([r['src_added'] + r['src_deleted'] for r in c]):.0f} in {med([r['src_touched'] for r in c]):.0f} files"
              f"  capped {sum(r['capped'] for r in c)}  build fails {sum(not r['build_passes'] for r in c)}  own tests not passing {sum(r['after']['suite'] != 'pass' for r in c)}  failed a hidden check {sum(bool(r.get('failed_twice', r['detail'])) for r in c)}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--workers", type=int, default=6); ap.add_argument("--budget", type=float, default=10.0)
    for flag in ("before", "score", "second", "report"): ap.add_argument("--" + flag, action="store_true")
    ap.add_argument("--builds", choices=["haiku", "opus"], default="haiku", help="the 28 clean Haiku builds, or the 19 Opus builds that pass every hidden check")
    ap.add_argument("--maintainer", choices=["haiku", "opus"], default="haiku")
    a = ap.parse_args()
    seq.S = seq.SUITES["ui"]; seq.SESSION_TIMEOUT = 2700
    MAINTAINER = a.maintainer
    repos = repos_file.load()
    pick = [r for s in STYLES for r in [x for x in repos if x["style"] == s and x["clean"]][:7]]
    if a.builds == "opus":
        RUN = seq.RUNS / "coverage-opusbuilt-20261125"
        good = [r for r in mutate.opus_repos() if r["id"] not in BROKEN]
        pick = [{**r, "n": [x["id"] for x in good if x["style"] == r["style"]].index(r["id"])} for r in good]
    pick = [r for i in range(7) for r in pick if [x for x in pick if x["style"] == r["style"]].index(r) == i]          # style by style in turn, so a cut-off run stays balanced
    if a.report: sys.exit(report())
    if a.before:
        with ThreadPoolExecutor(3) as pool: list(pool.map(before, pick))
    elif a.score:
        with ThreadPoolExecutor(min(a.workers, 3)) as pool: list(pool.map(score, pick))
        report()
    elif a.second:
        for c in sorted(p.parent for p in RUN.glob(f"*{'__by-' + MAINTAINER if RUN.name != 'coverage-20261125' else ''}/result.json")): second(c)
        report()
    else:
        seq.BUDGET["limit"], seq.BUDGET["session"] = a.budget, (1.0 if a.maintainer == "haiku" else 6.0)
        leaks = [str(p / n) for p in [seq.RUNS, *seq.RUNS.parents] for n in ("AGENTS.md", "CLAUDE.md") if (p / n).exists()]
        if leaks: sys.exit(f"instruction files above the run directory would reach every session: {leaks}")
        print(f"{len(pick)} sessions -> {RUN}", flush=True)
        with ThreadPoolExecutor(a.workers) as pool: list(pool.map(session, pick))
