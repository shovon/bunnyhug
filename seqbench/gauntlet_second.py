#!/usr/bin/env python3
"""Run each failed gauntlet probe a second time, alone, on the same finished code. A probe counts as a real
fault only if it fails both times (the same rule as the second scoring of the hidden checks).
Repos whose build failed are skipped: their server never started, so their browser probes say nothing new.

    python3 gauntlet_second.py <run dir> [<run dir> ...]

Writes <sequence>/gauntlet-second.json (only the probes run again). No sessions, no spend."""
import json, os, subprocess, sys, tarfile, tempfile
from pathlib import Path
HERE = Path(__file__).resolve().parent
for run in sys.argv[1:]:
    for cell in sorted(p for p in Path(run).iterdir() if (p / "gauntlet.json").exists()):
        first = json.loads((cell / "gauntlet.json").read_text())
        failed = [k for k, v in first["probes"].items() if not v["pass"]]
        if not failed or first.get("build") or (cell / "gauntlet-second.json").exists(): continue
        with tempfile.TemporaryDirectory() as tmp:
            code, tar = Path(tmp) / "code", Path(tmp) / "x.tar"
            subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), "step-10"], cwd=cell / "ws", check=True)
            with tarfile.open(tar) as t: t.extractall(code, filter="data")
            subprocess.run(["cp", "-Rc", str(HERE / "ui_seed" / "node_modules"), str(code / "node_modules")], check=True)
            r = subprocess.run(["node", str(HERE / "gauntlet.mjs"), "run", str(code), str(HERE / "gauntlet-sequences.json")], capture_output=True, text=True,
                               timeout=3600, env={**os.environ, "GAUNTLET_ONLY": ",".join(failed)})
            res = json.loads(r.stdout.strip().splitlines()[-1])
        (cell / "gauntlet-second.json").write_text(json.dumps(res, indent=1))
        again = [k for k in failed if not res["probes"][k]["pass"]]
        print(f"{Path(run).name[3:]:16} {cell.name:26} failed first {', '.join(failed)}  | failed again: {', '.join(again) or '-'}", flush=True)
