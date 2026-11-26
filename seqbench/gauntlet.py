#!/usr/bin/env python3
"""Run the gauntlet (gauntlet.mjs, GAUNTLET.md) on kept sequences at their last step. No sessions, no spend.

    python3 gauntlet.py <run dir> [<run dir> ...] [--arms ponytail,baseline,bunnyhug-v4] [--step 10]

Writes <sequence>/gauntlet.json and prints one line per sequence.
"""
import argparse, json, os, subprocess, tarfile, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent

def one(cell, step):
    with tempfile.TemporaryDirectory() as tmp:
        code, tar = Path(tmp) / "code", Path(tmp) / "x.tar"
        if subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), f"step-{step}"], cwd=cell / "ws", capture_output=True).returncode: return None
        with tarfile.open(tar) as t: t.extractall(code, filter="data")
        subprocess.run(["cp", "-Rc", str(HERE / "ui_seed" / "node_modules"), str(code / "node_modules")], check=True)
        try:
            r = subprocess.run(["node", str(HERE / "gauntlet.mjs"), "run", str(code), str(HERE / "gauntlet-sequences.json")], capture_output=True, text=True, timeout=3600)
            return json.loads(r.stdout.strip().splitlines()[-1])
        except Exception as e:
            return {"crashed": str(e)[:200], "sequences": {"total": 0, "broke": 0, "first": []}, "probes": {}}

ap = argparse.ArgumentParser()
ap.add_argument("runs", nargs="+"); ap.add_argument("--arms", default="ponytail,baseline,bunnyhug-v4"); ap.add_argument("--step", type=int, default=10)
a = ap.parse_args()
for run in a.runs:
    for cell in sorted(p for p in Path(run).iterdir() if (p / "ws").is_dir() and p.name.split("__")[0] in a.arms.split(",")):
        res = one(cell, a.step)
        if res is None: continue
        if os.environ.get("GAUNTLET_ONLY") and (cell / "gauntlet.json").exists():     # re-running some probes: keep the rest
            old = json.loads((cell / "gauntlet.json").read_text())
            old["probes"].update(res["probes"]); res = old
        (cell / "gauntlet.json").write_text(json.dumps(res, indent=1))
        failed = [k for k, v in res["probes"].items() if not v["pass"]]
        print(f"{Path(run).name[3:]:16} {cell.name:26} sequences broken {res['sequences']['broke']:2}/{res['sequences']['total']}  probes failed {len(failed)}/{len(res['probes'])}: {', '.join(failed) or '-'}", flush=True)
