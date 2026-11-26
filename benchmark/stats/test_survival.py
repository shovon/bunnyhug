#!/usr/bin/env python3
"""Do an arm's own tests survive the next change? Measured from the kept repos; no model, no spend.

    python3 stats/test_survival.py            (run from ~/bunnyhug-benchmark; takes several minutes)
    SURVIVAL_ONLY=bunnyhug-v4 python3 stats/test_survival.py     only sequences whose name contains that; the rest are kept

For every sequence and every step k >= 1 it takes the code as it stood AFTER step k, puts back the
test files exactly as they stood BEFORE it (after step k-1), and runs them. A test that passes
survived the change untouched. A test that fails had to be rewritten or deleted for the arm to get
its suite green again. Also runs each step's own tests on its own code, to show the suite was green
to begin with.

This is the author's hypothesis in measurable form: small blocks composed at the root should let
tests survive change; code that mixes policy into what is tested should not.
"""
import csv, json, os, re, shutil, subprocess, tarfile, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNS = [("haiku", "ui-20261121-165541", ""), ("opus", "ui-20261121-212647", ""), ("haiku", "ui-20261122-095205", " (Nov 22)"), ("opus", "ui-20261122-111636", " (Nov 22)"),
        ("haiku", "ui-20261122-124417", " (Nov 22)"), ("opus", "ui-20261122-124417", " (Nov 22)"),
        ("haiku", "ui-20261122-143551", " (Nov 22)"), ("opus", "ui-20261122-143551", " (Nov 22)"),
        ("haiku", "ui-20261122-202815", " (Nov 22)"), ("opus", "ui-20261122-202815", " (Nov 22)"),
        ("haiku", "ui-20261122-230841", " (Nov 22)"), ("opus", "ui-20261122-230841", " (Nov 22)"), ("haiku", "ui-20261122-235531", " (Nov 22)"), ("opus", "ui-20261122-235531", " (Nov 22)"),
        ("haiku", "ui-20261123-003341", " (Nov 23)"), ("opus", "ui-20261123-003340", " (Nov 23)"), ("haiku", "ui-20261123-005527", " (Nov 23)"), ("opus", "ui-20261123-005527", " (Nov 23)"),
        ("haiku", "ui-20261123-095558", " (Nov 23)"), ("opus", "ui-20261123-094032", " (Nov 23)")]
# SURVIVAL_RUNS='[["haiku", "ui-...", " (tag)"], ...]' measures those folders instead, naming each sequence with its tag
# (sequence numbers repeat across folders); SURVIVAL_OUT=<file> writes there instead of ui_test_survival.csv.
OTHER = os.environ.get("SURVIVAL_RUNS")
if OTHER: RUNS = [tuple(x) for x in json.loads(OTHER)]
MODULES = ROOT / "seqbench" / "ui_seed" / "node_modules"

def git(ws, *a): return subprocess.run(["git", *a], cwd=ws, capture_output=True, text=True).stdout
def is_test(p): return bool(re.search(r"[._-](test|spec)\.", p.split("/")[-1])) or p.split("/")[0] in ("test", "tests", "__tests__") or p.split("/")[-1].startswith("test")

def export(ws, tag, dest):
    dest.mkdir(parents=True)
    tar = dest / "x.tar"
    subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), tag], cwd=ws, check=True)
    with tarfile.open(tar) as t: t.extractall(dest, filter="data")
    tar.unlink()

def run_tests(code):
    """-> (tests, passed) as node's own runner counts them, or (None, None) if nothing ran."""
    subprocess.run(["cp", "-Rc", str(MODULES), str(code / "node_modules")])
    subprocess.run(["npm", "run", "build"], cwd=code, capture_output=True, timeout=300)
    try: out = subprocess.run(["node", "--test", "--test-reporter=tap"], cwd=code, capture_output=True, text=True, timeout=600).stdout
    except subprocess.TimeoutExpired: return None, None
    n = lambda k: next((int(m.group(1)) for m in [re.search(rf"^# {k} (\d+)", out, re.M)] if m), None)
    return n("tests"), n("pass")

def one(job):
    name, ws, k = job
    with tempfile.TemporaryDirectory() as tmp:
        new, old = Path(tmp) / "new", Path(tmp) / "old"
        export(ws, f"step-{k}", new); export(ws, f"step-{k - 1}", old)
        own_tests, own_pass = run_tests(new)                               # this step's suite on its own code
        shutil.rmtree(new / "node_modules", ignore_errors=True); shutil.rmtree(new / "dist", ignore_errors=True)
        for p in [p for p in new.rglob("*") if p.is_file() and is_test(str(p.relative_to(new)))]: p.unlink()   # drop the new tests
        old_files = [p for p in old.rglob("*") if p.is_file() and is_test(str(p.relative_to(old)))]
        for p in old_files:                                                 # put the old ones back, unedited
            dest = new / p.relative_to(old); dest.parent.mkdir(parents=True, exist_ok=True); shutil.copy(p, dest)
        tests, passed = run_tests(new) if old_files else (0, 0)
    subprocess.run(["pkill", "-9", "-f", tmp])       # servers and test workers an arm's own tests left running
    removed = sum(int(l.split("\t")[1]) for l in git(ws, "diff", "--numstat", "--no-renames", f"step-{k - 1}", f"step-{k}").splitlines()
                  if l.split("\t")[0] != "-" and is_test(l.split("\t")[2]) and l.split("\t")[2].endswith((".ts", ".tsx")))
    return {"sequence": name, "step": k, "old_tests": tests, "old_tests_passing_on_new_code": passed,
            "survival": None if not tests else round(passed / tests, 3), "test_lines_removed_by_the_arm": removed,
            "own_tests": own_tests, "own_tests_passing": own_pass}

jobs = []
for model, run, tag in RUNS:
    for cell in sorted((ROOT / "seqbench-runs" / run).glob(f"*__{model}__*")):
        arm, _, seq = cell.name.split("__")
        name = f"{'ponytail-anchor' if (arm, tag) == ('ponytail', ' (Nov 22)') else arm} {model} #{seq}" + (tag if OTHER else "")
        done = [int(t.split("-")[1]) for t in git(cell / "ws", "tag").split() if t.startswith("step-")]
        if not done: continue                           # a sequence that never started
        last = max(done)
        jobs += [(name, cell / "ws", k) for k in range(1, last + 1)]
only, out = os.environ.get("SURVIVAL_ONLY"), Path(os.environ.get("SURVIVAL_OUT") or ROOT / "stats" / "ui_test_survival.csv")
if only: jobs = [j for j in jobs if any(o in j[0] for o in only.split(","))]
with ThreadPoolExecutor(5) as pool: rows = list(pool.map(one, jobs))
if only and out.exists():                            # keep what was measured before for the other sequences
    names = {r["sequence"] for r in rows}
    with open(out) as f: rows = [r | {"step": int(r["step"])} for r in csv.DictReader(f) if r["sequence"] not in names] + rows
with open(out, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
steps = sorted({r["step"] for r in rows})
print(f"{'sequence':28} " + " ".join(f"{'s' + str(k):>9}" for k in steps) + "   (old tests still passing / old tests, after each step)")
for name in dict.fromkeys(r["sequence"] for r in rows):
    cells = {r["step"]: r for r in rows if r["sequence"] == name}
    print(f"{name:28} " + " ".join(f"{(str(cells[k]['old_tests_passing_on_new_code']) + '/' + str(cells[k]['old_tests'])) if k in cells and cells[k]['old_tests'] is not None else '-':>9}" for k in steps))
