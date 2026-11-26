#!/usr/bin/env python3
"""Judge again only the sequences of a kept run whose blind-judge answers are incomplete (fewer than
judge.ASKS asks), and merge them into the run's seams-step-N.json. Written 2026-11-24 after the API
spending limit cut Ken's twenty-run judge short.

    python3 judge_fill.py <run dir> [--step 8]
"""
import argparse, json, subprocess, tarfile, tempfile
from pathlib import Path
import judge
ap = argparse.ArgumentParser(); ap.add_argument("run"); ap.add_argument("--step", type=int, default=8)
a = ap.parse_args()
f = Path(a.run) / f"seams-step-{a.step}.json"
d = json.loads(f.read_text())
if judge.selftest(): raise SystemExit("judge not trustworthy; refusing to judge")
for cell in sorted(p for p in Path(a.run).iterdir() if (p / "ws").is_dir()):
    if len(d["results"].get(cell.name, {}).get("asks", [])) >= judge.ASKS: continue
    with tempfile.TemporaryDirectory() as t:
        tar, code = Path(t) / "x.tar", Path(t) / "code"
        if subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), f"step-{a.step}"], cwd=cell / "ws", capture_output=True).returncode: continue
        with tarfile.open(tar) as x: x.extractall(code, filter="data")
        d["results"][cell.name] = judge.judge(code)
    f.write_text(json.dumps(d, indent=1))
    print(cell.name, "asks", len(d["results"][cell.name]["asks"]), "rule copies", d["results"][cell.name]["judged"]["rule_places_total"], flush=True)
print("done;", sum(len(v.get("asks", [])) >= judge.ASKS for v in d["results"].values()), "of", len(d["results"]), "sequences fully judged")
