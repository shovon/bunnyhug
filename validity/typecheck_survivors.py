#!/usr/bin/env python3
"""Planted bugs the tests did not notice: would the project's own type check have? No model, no spend.

    python3 validity/typecheck_survivors.py [--builds haiku|opus] [--only <substring>] [--workers 3]

For each result of validity/mutate.py it plants the same bugs again (same seed, checked against the stored
list) and, for each one the tests let pass, runs `tsc -b`, the type check in every project's build script.
Changes nothing in the mutate results; writes validity/typecheck[-opus]/<repo>.json and is resumable.
"""
import argparse, json, random, subprocess, tarfile, tempfile
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import mutate

V = Path(__file__).resolve().parent

def tsc(code):
    try: return subprocess.run(["node_modules/.bin/tsc", "-b"], cwd=code, capture_output=True, timeout=300).returncode == 0
    except subprocess.TimeoutExpired: return False

def one(job):
    repo, src, out = job
    dest, had = out / (repo["id"].replace("/", "__") + ".json"), src / (repo["id"].replace("/", "__") + ".json")
    if dest.exists() or not had.exists(): return
    was = json.loads(had.read_text())
    res = {"id": repo["id"], "style": repo["style"], "typechecks": None, "survivors": []}
    if was["mutants"]:
        with tempfile.TemporaryDirectory() as tmp:
            code, tar = Path(tmp) / "code", Path(tmp) / "x.tar"
            subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), repo.get("tag", "step-10")], cwd=repo["ws"], check=True)
            with tarfile.open(tar) as t: t.extractall(code, filter="data")
            subprocess.run(["cp", "-Rc", str(mutate.MODULES), str(code / "node_modules")], check=True)
            every, rng, planted = mutate.sites(code), random.Random(repo["id"]), []
            for cls, n in mutate.N.items():
                mine = [s for s in every if s[0] == cls]
                planted += rng.sample(mine, min(n, len(mine)))
            same = [(s[0], s[1], s[2] + 1, s[6]) for s in planted] == [(m["class"], m["file"], m["line"], m["op"]) for m in was["mutants"]]
            res["same_bugs"] = same
            res["typechecks"] = same and tsc(code)
            if res["typechecks"]:
                for (cls, rel, ln, a, b, rep, name), m in zip(planted, was["mutants"]):
                    if m["result"] != "pass": continue
                    f = code / rel
                    orig = f.read_text(errors="ignore")
                    lines = orig.split("\n")
                    lines[ln] = lines[ln][:a] + rep + lines[ln][b:]
                    f.write_text("\n".join(lines))
                    res["survivors"].append({"class": cls, "file": rel, "line": ln + 1, "op": name, "type_error": not tsc(code)})
                    f.write_text(orig)
    dest.write_text(json.dumps(res, indent=1))
    s = res["survivors"]
    print(f"{repo['id']:46} {repo['style']:9} typechecks {res['typechecks']}  " + "  ".join(f"{c} {sum(x['type_error'] for x in s if x['class'] == c)}/{sum(x['class'] == c for x in s)}" for c in mutate.N), flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--builds", choices=["haiku", "opus", "coverage", "coverage-opus"], default="haiku"); ap.add_argument("--only", default=""); ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    suffix = {"opus": "-opus", "coverage": "-coverage", "coverage-opus": "-coverage-opus"}.get(a.builds, "")
    repos = (mutate.opus_repos() if a.builds == "opus" else mutate.coverage_repos() if a.builds == "coverage" else mutate.coverage_repos("coverage-opusbuilt-20261125") if a.builds == "coverage-opus"
             else repos_file.load())
    out = V / f"typecheck{suffix}"; out.mkdir(exist_ok=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, [(r, V / f"mutation{suffix}", out) for r in repos if a.only in r["id"]]))
    print("done")
