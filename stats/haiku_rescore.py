#!/usr/bin/env python3
"""Score a second time every step of the Haiku reliability run (all eleven tickets) that failed a hidden check
and has no second scoring yet, and record the verdict in haiku_reliability_rescored.json. A step is a real
failure only if it fails again. One at a time, because the checks are sensitive to load. No sessions, no spend."""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "seqbench"))
import seq
seq.S = seq.SUITES["ui"]
L, F = ROOT / "seqbench-runs", ROOT / "stats" / "haiku_reliability_rescored.json"
known = json.loads(F.read_text())
WHAT = {"ui_undo_shortcut": "undo shortcut ignores the first keypress", "ui_task_checkboxes": "Task box does not stick",
        "ui_indent_outdent": "indent and outdent do not work", "duplicate_every_route_agrees": "duplicating gives different results by different ways in",
        "lib_duplicate": "the library's duplicate is wrong", "cli_text_rules": "the command line does not apply the text rules"}
def what(failed):
    if any("build failed" in f for f in failed): return "build failed"
    if any("took over" in f for f in failed) and len(failed) == 1: return "a check ran out of time"
    names = list(dict.fromkeys(f.split(":")[0] for f in failed))
    return WHAT.get(names[0], names[0]) + (f" (and {len(names) - 1} more checks)" if len(names) > 1 else "")
KEN = re.search(r"sessions -> \S+/(ui-\d+-\d+)", (L / "ken-haiku20.log").read_text()) if (L / "ken-haiku20.log").exists() else None   # Ken's twenty runs
for run in ("ui-20261123-124603", "ui-20261123-143942", "ui-20261123-171057", *([KEN.group(1)] if KEN else [])):
    for cell in sorted((L / run).glob("*__haiku__*")):
        f = cell / "results.json"
        for r in (json.loads(f.read_text()) if f.exists() else []):
            key = f"{run}/{cell.name}#{r['step']}"
            if not r["failed"] or key in known: continue
            again = seq.measure(cell / "ws", r["step"])
            known[key] = {"real": bool(again["failed"]), "what": what(r["failed"]) if again["failed"] else "a check ran out of time",
                          "first": [x.split(":")[0] for x in r["failed"]], "second": [x.split(":")[0] for x in again["failed"]]}
            F.write_text(json.dumps(known, indent=1))
            print(key, "REAL" if again["failed"] else "timing", known[key]["what"], flush=True)
print("done;", sum(1 for k, v in known.items() if k != "_comment" and v["real"]), "real failed steps,", sum(1 for k, v in known.items() if k != "_comment" and not v["real"]), "timing faults")
