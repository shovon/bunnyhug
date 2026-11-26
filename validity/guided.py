#!/usr/bin/env python3
"""If one of a ticket's edits were skipped, would the type check or the tests complain? No model, no spend.

    python3 validity/guided.py [--builds haiku|opus] [--only <substring>] [--workers 3]

For tickets 10 and 11 of each build: undo the ticket's source changes one at a time (a whole file, then each hunk)
and run `tsc -b`, then the build's own tests. Writes validity/guided[-opus]/<repo>.json; resumable.
Design and predictions: README.md, "Guided or unguided".
"""
import argparse, json, re, subprocess, tarfile, tempfile
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import mutate

V = Path(__file__).resolve().parent
import sys; sys.path.insert(0, str(V.parent / "seqbench")); import seq
UNUSED = {"6133", "6192", "6196", "6198", "6138"}
TICKETS = {9: "rule", 10: "feature"}

def tsc(code):
    try: r = subprocess.run(["node_modules/.bin/tsc", "-b"], cwd=code, capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired: return ["timeout"]
    return sorted(set(re.findall(r"error TS(\d+)", r.stdout + r.stderr))) if r.returncode else []

def verdict(code, limit):
    codes = tsc(code)
    if codes and not set(codes) <= UNUSED: return "types", codes
    how, _ = mutate.tests(code, limit)
    return ("tests" if how != "pass" else "unused only" if codes else "nothing"), codes

def git(ws, *args): return subprocess.run(["git", *args], cwd=ws, capture_output=True, text=True).stdout

def one(job):
    repo, out = job
    dest = out / (repo["id"].replace("/", "__") + ".json")
    if dest.exists(): return
    res = {"id": repo["id"], "style": repo["style"], "baseline": {}, "units": []}
    with tempfile.TemporaryDirectory() as tmp:
        for k, ticket in TICKETS.items():                         # each ticket's edits are undone on the tree as that ticket left it
            a, b = f"step-{k - 1}", f"step-{k}"
            code, tar = (Path(tmp) / f"code{k}").resolve(), Path(tmp) / f"x{k}.tar"
            subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), b], cwd=repo["ws"], check=True)
            with tarfile.open(tar) as t: t.extractall(code, filter="data")
            subprocess.run(["cp", "-Rc", str(mutate.MODULES), str(code / "node_modules")], check=True)
            subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300)
            first = [mutate.tests(code, 600) for _ in range(2)]
            res["baseline"][ticket] = {"types": tsc(code), "tests": [f[0] for f in first]}
            if res["baseline"][ticket]["types"] or res["baseline"][ticket]["tests"] != ["pass", "pass"]: continue
            limit, ui = max(60, 4 * max(f[1] for f in first)), mutate.browser_only(code)
            def run(kind, rel, status, lines, apply):
                f = code / rel
                before = f.read_bytes() if f.exists() else None
                if apply(f) is False: return
                how, codes = verdict(code, limit)
                if before is None: f.unlink(missing_ok=True)
                else: f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(before)
                res["units"].append({"ticket": ticket, "kind": kind, "file": rel, "status": status, "lines": lines, "browser": rel in ui or rel.endswith(".tsx"), "result": how, "codes": codes})
            for line in git(repo["ws"], "diff", "--name-status", "--no-renames", a, b).splitlines():
                status, rel = line.split("\t")
                if Path(rel).suffix not in seq.CODE_EXT or seq.is_test(rel): continue
                old = subprocess.run(["git", "show", f"{a}:{rel}"], cwd=repo["ws"], capture_output=True).stdout if status != "A" else None
                def whole(f, old=old):
                    if old is None: f.unlink()
                    else: f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(old)
                text = git(repo["ws"], "diff", "-U0", "--no-renames", a, b, "--", rel)
                head, *hunks = re.split(r"(?m)^(?=@@ )", text)
                run("file", rel, status, sum(1 for l in text.splitlines() if l[:1] in "+-" and not l.startswith(("+++", "---"))), whole)
                if status != "M": continue
                for h in hunks:
                    body = [l[1:].strip() for l in h.splitlines()[1:] if l[:1] in "+-"]
                    if all(not l or l.startswith(("//", "*", "/*")) for l in body): continue
                    patch = Path(tmp) / "one.patch"; patch.write_text(head + h)
                    def undo(f, patch=patch):
                        return subprocess.run(["git", "apply", "-R", "--unidiff-zero", "--whitespace=nowarn", str(patch)], cwd=code, capture_output=True).returncode == 0
                    run("hunk", rel, status, len(body), undo)
        subprocess.run(["pkill", "-9", "-f", tmp])
    dest.write_text(json.dumps(res, indent=1))
    u = res["units"]
    print(f"{repo['id']:46} {repo['style']:9} " + "  ".join(f"{t} {kind}s: " + "/".join(str(sum(x['result'] == r for x in u if x['ticket'] == t and x['kind'] == kind)) for r in ("types", "tests", "unused only", "nothing"))
          for t in TICKETS.values() for kind in ("file", "hunk")), flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--builds", choices=["haiku", "opus"], default="haiku"); ap.add_argument("--only", default=""); ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    repos = mutate.opus_repos() if a.builds == "opus" else repos_file.load()
    out = V / ("guided-opus" if a.builds == "opus" else "guided"); out.mkdir(exist_ok=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, [(r, out) for r in repos if a.only in r["id"]]))
    print("done")
