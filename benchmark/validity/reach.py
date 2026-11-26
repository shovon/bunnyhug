#!/usr/bin/env python3
"""Planted bugs, re-cut: did any test execute the spot the bug was planted in? No model, no spend.

    python3 validity/reach.py [--builds haiku|opus] [--only <substring>] [--workers 1]

Runs each repository's unmodified suite once with V8 coverage on (it follows the processes the tests start),
plants the same bugs again by seed (checked against the stored list) and records for each whether the exact
character the bug changes was executed. Writes validity/reach[-opus]/<repo>.json; resumable.
"""
import argparse, json, os, random, signal, subprocess, tarfile, tempfile
import repos as repos_file
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote
import mutate

V = Path(__file__).resolve().parent
# a server the tests stop with a signal would die before writing its coverage
FLUSH = "import v8 from 'node:v8'\nfor (const s of ['SIGTERM', 'SIGINT']) process.prependListener(s, () => { v8.takeCoverage(); process.exit(s === 'SIGTERM' ? 143 : 130) })\n"

def coverage(code, tmp):
    """{file relative to code: one list of (start, end, count) per process that loaded it}"""
    cov, flush = Path(tmp) / "cov", Path(tmp) / "flush.mjs"
    flush.write_text(FLUSH)
    env = {**os.environ, "NODE_V8_COVERAGE": str(cov), "NODE_OPTIONS": f"--import {flush}"}
    p = subprocess.Popen(["node", "--test", "--test-concurrency=2"], cwd=code, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try: rc = p.wait(timeout=600)
    except subprocess.TimeoutExpired: rc = None
    try: os.killpg(p.pid, signal.SIGTERM)
    except ProcessLookupError: pass
    root, seen = str(code.resolve()) + "/", defaultdict(list)
    for f in cov.glob("*.json") if cov.exists() else []:
        try: scripts = json.loads(f.read_text()).get("result", [])
        except Exception: continue
        for s in scripts:
            path = unquote(s["url"])[7:] if s["url"].startswith("file://") else ""
            if path.startswith(root) and "/node_modules/" not in path:
                seen[path[len(root):]].append([(r["startOffset"], r["endOffset"], r["count"]) for fn in s["functions"] for r in fn["ranges"]])
    return rc, seen

def ran(processes, offset):
    """The innermost recorded range around the offset decides, in any one process."""
    for ranges in processes:
        inner = min((r for r in ranges if r[0] <= offset < r[1]), key=lambda r: r[1] - r[0], default=None)
        if inner and inner[2] > 0: return True
    return False

def one(job):
    repo, src, out = job
    dest, had = out / (repo["id"].replace("/", "__") + ".json"), src / (repo["id"].replace("/", "__") + ".json")
    if dest.exists() or not had.exists(): return
    was = json.loads(had.read_text())
    res = {"id": repo["id"], "style": repo["style"], "suite": None, "mutants": []}
    if was["mutants"]:
        with tempfile.TemporaryDirectory() as tmp:
            code, tar = (Path(tmp) / "code").resolve(), Path(tmp) / "x.tar"
            subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), "step-10"], cwd=repo["ws"], check=True)
            with tarfile.open(tar) as t: t.extractall(code, filter="data")
            subprocess.run(["cp", "-Rc", str(mutate.MODULES), str(code / "node_modules")], check=True)
            subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300)
            every, rng, planted = mutate.sites(code), random.Random(repo["id"]), []
            for cls, n in mutate.N.items():
                mine = [s for s in every if s[0] == cls]
                planted += rng.sample(mine, min(n, len(mine)))
            res["same_bugs"] = [(s[0], s[1], s[2] + 1, s[6]) for s in planted] == [(m["class"], m["file"], m["line"], m["op"]) for m in was["mutants"]]
            rc, seen = coverage(code, tmp)
            res["suite"] = "pass" if rc == 0 else "hang" if rc is None else "fail"
            res["files_loaded"] = len(seen)
            for (cls, rel, ln, a, b, rep, name), m in zip(planted, was["mutants"]):
                text = (code / rel).read_text(errors="ignore").split("\n")
                offset = sum(len(l) + 1 for l in text[:ln]) + a
                res["mutants"].append({"class": cls, "file": rel, "line": ln + 1, "op": name, "result": m["result"], "ran": ran(seen.get(rel, []), offset)})
            subprocess.run(["pkill", "-9", "-f", tmp])
    dest.write_text(json.dumps(res, indent=1))
    ms = res["mutants"]
    print(f"{repo['id']:46} {repo['style']:9} suite {res['suite']}  " + "  ".join(f"{c}: ran {sum(m['ran'] for m in ms if m['class'] == c)}/{sum(m['class'] == c for m in ms)}" for c in mutate.N)
          + f"  caught by a failing test on a spot that did not run: {sum(m['result'] == 'fail' and not m['ran'] for m in ms)}", flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--builds", choices=["haiku", "opus"], default="haiku"); ap.add_argument("--only", default=""); ap.add_argument("--workers", type=int, default=1)
    a = ap.parse_args()
    suffix = "-opus" if a.builds == "opus" else ""
    repos = mutate.opus_repos() if a.builds == "opus" else repos_file.load()
    out = V / f"reach{suffix}"; out.mkdir(exist_ok=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, [(r, V / f"mutation{suffix}", out) for r in repos if a.only in r["id"]]))
    print("done")
