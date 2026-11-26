#!/usr/bin/env python3
"""Of the whole-file undos on the rule ticket that neither types nor tests noticed (server-side, Opus builds):
which ones break the benchmark's hidden checks? No model. One at a time: the hidden checks are sensitive to load.

    python3 validity/guided_harm.py      -> validity/guided-harm.json (resumable)
"""
import json, subprocess, sys, tempfile
from pathlib import Path
V = Path(__file__).resolve().parent
sys.path.insert(0, str(V.parent / "seqbench")); sys.path.insert(0, str(V))
import seq, mutate
seq.S = seq.SUITES["ui"]
OUT = V / "guided-harm.json"
done = json.loads(OUT.read_text()) if OUT.exists() else {}
for r in mutate.opus_repos():
    f = V / "guided-opus" / (r["id"].replace("/", "__") + ".json")
    if not f.exists(): continue
    for u in json.loads(f.read_text())["units"]:
        key = f"{r['id']}::{u['file']}"
        if u["ticket"] != "rule" or u["kind"] != "file" or u["result"] != "nothing" or u["browser"] or key in done: continue
        with tempfile.TemporaryDirectory() as tmp:
            code, old = seq.export(r["ws"], "step-9", Path(tmp) / "new"), seq.export(r["ws"], "step-8", Path(tmp) / "old")
            was = subprocess.run(["git", "show", f"step-8:{u['file']}"], cwd=r["ws"], capture_output=True)
            target = Path(code) / u["file"]
            if u["status"] == "A": target.unlink()
            else: target.write_bytes(was.stdout)
            score = seq.S["run_suite"](code, 9, old)
        done[key] = {"style": r["style"], "file": u["file"], "lines": u["lines"], "failed": [x.split(":")[0] for x in score["failed"]], "detail": [x[:160] for x in score["failed"]][:4]}
        OUT.write_text(json.dumps(done, indent=1))
        print(f"{r['style']:9} {r['id'].split('/')[1]:22} {u['file']:34} hidden checks failed: {done[key]['failed'] or '-'}", flush=True)
print("done", len(done))
