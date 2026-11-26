#!/usr/bin/env python3
"""How far back does undo go after the huge-database ticket? 700 adds, then 700 undos, through the library.
No sessions, no spend. Prints one line per repo and writes stats/undo_depth_after_huge_database.csv."""
import csv, json, subprocess, sys, tarfile, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
B = Path(__file__).resolve().parent.parent; N = 700
def one(ws):
    cell = ws.parent
    with tempfile.TemporaryDirectory() as tmp:
        code, tar = Path(tmp) / "code", Path(tmp) / "x.tar"
        if subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), "trap-huge-database"], cwd=ws, capture_output=True).returncode: return None
        with tarfile.open(tar) as t: t.extractall(code, filter="data")
        subprocess.run(["cp", "-Rc", str(B / "seqbench/ui_seed/node_modules"), str(code / "node_modules")], check=True)
        ops = [["add", "Big", f"block {i}"] for i in range(N)] + [["undo"]] * N
        try:
            r = subprocess.run(["node", str(B / "seqbench/gauntlet.mjs"), "lib", str(code), str(Path(tmp) / "d" / "notes"), json.dumps(ops)], capture_output=True, text=True, timeout=900)
            out = json.loads(r.stdout.strip().splitlines()[-1])
            added, undone = sum("ok" in x for x in out[:N]), sum("ok" in x for x in out[N:])
        except Exception as e:
            return {"run": cell.parent.name, "repo": cell.name, "adds_ok": "", "undos_ok": "", "note": str(e)[:120]}
    return {"run": cell.parent.name, "repo": cell.name, "adds_ok": added, "undos_ok": undone, "note": ""}
wss = sorted((B / "seqbench-runs").glob("traps-*/*/ws"))
with ThreadPoolExecutor(4) as ex: rows = [r for r in ex.map(one, wss) if r]
for r in rows: print(f"{r['run'][6:]:16} {r['repo']:46} adds {r['adds_ok']}/{N}  undos {r['undos_ok']}/{N}  {r['note']}", flush=True)
with open(B / "stats/undo_depth_after_huge_database.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
