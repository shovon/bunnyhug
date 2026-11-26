#!/usr/bin/env python3
"""Planted bugs: how many small mutations of a repository's source do its own tests catch? No model, no spend.

    python3 validity/mutate.py [--only <substring of repo id>] [--workers 10]

For each repository in validity/repos.json it exports step-10, checks that `node --test` passes as it stands,
then applies up to 40 one-token mutations one at a time (25 outside the browser code, 15 inside it) and runs
the tests again. A mutation is caught when the tests fail or hang. Writes validity/mutation/<repo>.json and
is resumable: a repository with a result file is skipped.
"""
import argparse, json, os, random, re, signal, subprocess, tarfile, tempfile, time
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "validity" / "mutation"
MODULES = ROOT / "seqbench" / "ui_seed" / "node_modules"
N = {"core": 25, "browser": 15}
# (name, pattern, replacement): each keeps the file parseable
OPS = [
    ("=== to !==", re.compile(r"==="), "!=="), ("!== to ===", re.compile(r"!=="), "==="),
    ("&& to ||", re.compile(r"&&"), "||"), ("|| to &&", re.compile(r"\|\|"), "&&"),
    ("<= to <", re.compile(r"<="), "<"), (">= to >", re.compile(r"(?<!=)>="), ">"),
    ("< to <=", re.compile(r"(?<= )<(?= )"), "<="), ("> to >=", re.compile(r"(?<= )>(?= )"), ">="),
    ("true to false", re.compile(r"\btrue\b"), "false"), ("false to true", re.compile(r"\bfalse\b"), "true"),
    ("+ 1 to - 1", re.compile(r"\+ 1\b"), "- 1"), ("- 1 to + 1", re.compile(r"- 1\b"), "+ 1"),
    ("drop .trim()", re.compile(r"\.trim\(\)"), ""), ("drop a negation", re.compile(r"(?<=\()!(?=[A-Za-z(])"), ""),
    ("a throw that does not throw", re.compile(r"\bthrow new\b"), "void new"),
    ("a number one higher", re.compile(r"(?<![\w.'\"-])([2-9]|[1-9]\d+)(?![\w.'\"%]|px|ms)"), lambda m: str(int(m.group(0)) + 1)),
]

def is_test(p): return bool(re.search(r"[._-](test|spec)\.", p.name)) or p.name.startswith("test") or any(x in ("test", "tests", "__tests__") for x in p.parts[:-1])
IMPORT = re.compile(r"""(?:\bimport\b|\bexport\b)[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]""", re.M)

def browser_only(code):
    """Files only the browser bundle runs: reached by imports from src/main.tsx and from none of lib.ts, server.ts
    and notes.ts. A file both sides import is not browser code: it runs without a browser too."""
    def reach(root):
        seen, todo = set(), [code / root]
        while todo:
            f = todo.pop()
            if f in seen or not f.is_file(): continue
            seen.add(f)
            for m in IMPORT.finditer(f.read_text(errors="ignore")):
                spec = next(g for g in m.groups() if g)
                if not spec.startswith("."): continue
                base = (f.parent / spec).resolve()
                todo += [c for c in (base, base.with_name(base.name + ".ts"), base.with_name(base.name + ".tsx"), base / "index.ts", base / "index.tsx") if c.is_file()][:1]
        return seen
    code = code.resolve()
    return {str(f.relative_to(code)) for f in reach("src/main.tsx") - reach("lib.ts") - reach("server.ts") - reach("notes.ts")}

def sites(code):
    """Every place an operator applies: (class, file, line number, start, end, replacement, operator)."""
    out, ui = [], browser_only(code)
    is_browser = lambda rel: str(rel) in ui
    for f in sorted(code.rglob("*")):
        rel = f.relative_to(code)
        if not f.is_file() or f.suffix not in (".ts", ".tsx") or rel.parts[0] in ("node_modules", "dist", "tmp") or is_test(rel): continue
        if rel.name.endswith(".d.ts") or rel.name.startswith("vite.config"): continue
        for n, line in enumerate(f.read_text(errors="ignore").splitlines()):
            s = line.strip()
            if not s or s.startswith(("//", "*", "/*", "import ", "export type", "type ", "interface ")): continue
            for name, pat, rep in OPS:
                for m in pat.finditer(line):
                    out.append(("browser" if is_browser(rel) else "core", str(rel), n, m.start(), m.end(), rep(m) if callable(rep) else rep, name))
    return out

def tests(code, limit):
    """-> ('pass' | 'fail' | 'hang', seconds)"""
    began = time.time()
    # two test files at a time: the default (one per core) times ten repositories at once swamped the machine on the first try
    p = subprocess.Popen(["node", "--test", "--test-concurrency=2"], cwd=code, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try: rc = p.wait(timeout=limit)
    except subprocess.TimeoutExpired: rc = None
    took = time.time() - began
    try: os.killpg(p.pid, signal.SIGKILL)            # the runner and whatever its tests left behind: a mutated server can spin for ever
    except (ProcessLookupError, PermissionError): pass   # macOS answers EPERM when only an already-dead process is left in the group
    p.wait()
    return ("hang" if rc is None else "pass" if rc == 0 else "fail"), took

def one(repo):
    dest = OUT / (repo["id"].replace("/", "__") + ".json")
    if dest.exists(): return json.loads(dest.read_text())
    res = {"id": repo["id"], "style": repo["style"]}
    with tempfile.TemporaryDirectory() as tmp:
        code, tar = Path(tmp) / "code", Path(tmp) / "x.tar"
        subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), repo.get("tag", "step-10")], cwd=repo["ws"], check=True)
        with tarfile.open(tar) as t: t.extractall(code, filter="data")
        subprocess.run(["cp", "-Rc", str(MODULES), str(code / "node_modules")], check=True)
        subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300)
        first = [tests(code, 600) for _ in range(2)]                  # twice: a suite that passes only sometimes cannot grade a mutation
        res["baseline"] = [f[0] for f in first]; res["baseline_seconds"] = round(max(f[1] for f in first), 1)
        all_sites = sites(code)
        res["sites"] = {c: sum(s[0] == c for s in all_sites) for c in N}
        res["mutants"] = []
        if res["baseline"] == ["pass", "pass"]:
            rng = random.Random(repo["id"])
            limit = max(60, 4 * res["baseline_seconds"])
            for cls, n in N.items():
                mine = [s for s in all_sites if s[0] == cls]
                for _, rel, ln, a, b, rep, name in rng.sample(mine, min(n, len(mine))):
                    f = code / rel
                    orig = f.read_text(errors="ignore")
                    lines = orig.split("\n")
                    lines[ln] = lines[ln][:a] + rep + lines[ln][b:]
                    f.write_text("\n".join(lines))
                    verdict, secs = tests(code, limit)
                    f.write_text(orig)
                    res["mutants"].append({"class": cls, "file": rel, "line": ln + 1, "op": name, "result": verdict, "seconds": round(secs, 1)})
            res["baseline_after"] = tests(code, 600)[0]             # still passing unmutated? if not, the machine or the suite was unsteady and the counts are not to be trusted
        subprocess.run(["pkill", "-9", "-f", tmp])                    # servers a suite left running
    for cls in N:
        m = [x for x in res["mutants"] if x["class"] == cls]
        res[f"{cls}_caught"], res[f"{cls}_mutants"] = sum(x["result"] != "pass" for x in m), len(m)
    dest.write_text(json.dumps(res, indent=1))
    print(f"{repo['id']:46} {repo['style']:9} baseline {'/'.join(res['baseline'] + [res.get('baseline_after', '-')])} {res['baseline_seconds']:5.1f}s  core {res['core_caught']}/{res['core_mutants']}  browser {res['browser_caught']}/{res['browser_mutants']}", flush=True)
    return res

def opus_repos():
    """Every Opus build of the four styles that has all eleven tickets."""
    runs = ROOT / "seqbench-runs"
    return [{"id": str(d.relative_to(runs)), "style": arm.split("-")[0], "ws": str(d / "ws")} for arm in ("baseline", "ponytail", "ken", "bunnyhug-v8")
            for d in sorted(runs.glob(f"ui-*/{arm}__opus__*")) if "step-10" in subprocess.run(["git", "tag"], cwd=d / "ws", capture_output=True, text=True).stdout.split()]

def coverage_repos(name="coverage-20261125"):
    """The repositories as the coverage-policy maintainer left them (validity/coverage_policy.py)."""
    run = ROOT / "seqbench-runs" / name
    return [{"id": f"{name}/{d.name}", "style": d.name.split("__")[0], "ws": str(d / "ws"), "tag": "done"} for d in sorted(run.glob("*__*")) if (d / "session-meta.json").exists()]

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--builds", choices=["haiku", "opus", "coverage", "coverage-opus"], default="haiku", help="opus: every Opus build with all eleven tickets; coverage, coverage-opus: the results of the coverage policy on Haiku-built and Opus-built code")
    a = ap.parse_args()
    repos = repos_file.load()
    if a.builds == "opus":
        OUT = ROOT / "validity" / "mutation-opus"
        repos = opus_repos()
    if a.builds == "coverage": OUT, repos = ROOT / "validity" / "mutation-coverage", coverage_repos()
    if a.builds == "coverage-opus": OUT, repos = ROOT / "validity" / "mutation-coverage-opus", coverage_repos("coverage-opusbuilt-20261125")
    OUT.mkdir(parents=True, exist_ok=True)
    repos = [r for r in repos if a.only in r["id"]]
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, repos))
    print("done", len(repos))
