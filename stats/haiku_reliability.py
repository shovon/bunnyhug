#!/usr/bin/env python3
"""One row per sequence of the Haiku reliability run (80 sequences from the seed, first run to ticket 6 and
then continued to ticket 11): cost, size, time, the code the browser and the server both import, how big
three later changes were, any real failed check, and the three analyses run afterwards on the finished code
(blind judge at the library ticket, the gauntlet, and whether each ticket's tests still pass on the next ticket's code).
A failed step counts only if a second scoring failed too (haiku_reliability_rescored.json);
a failed step with no second scoring yet is reported as 'unconfirmed'. No sessions, no spend."""
import csv, glob, json, os, re, subprocess
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
L = ROOT / "seqbench-runs"
RUNS = ["ui-20261123-124603"] + [m.group(1) for f in ("haiku-reliability-2.log", "haiku-reliability-3.log", "ken-haiku20.log") if (L / f).exists()
                                 for m in [re.search(r"sessions -> \S+/(ui-\d+-\d+)", (L / f).read_text())] if m]
RESCORED = json.loads((ROOT / "stats" / "haiku_reliability_rescored.json").read_text())
sh = lambda *a: subprocess.run(a, capture_output=True, text=True).stdout

def shared_lines(ws, tag="step-5"):
    """Non-blank lines in source files reached by imports from both the browser entry and the server, command line or library."""
    files = {f for f in sh("git", "-C", ws, "ls-tree", "-r", "--name-only", tag).split("\n")
             if f.endswith((".ts", ".tsx")) and "test" not in f and "vite" not in f and not f.endswith(".d.ts")}
    src = {f: sh("git", "-C", ws, "show", tag + ":" + f) for f in files}
    def deps(f):
        out = set()
        for m in re.finditer(r"""(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]|import\s+['"](\.[^'"]+)['"]""", src[f]):
            if re.match(r"import\s+type\b", m.group(0)): continue
            p = os.path.normpath(os.path.join(os.path.dirname(f), m.group(1) or m.group(2)))
            for c in (p, p + ".ts", p + ".tsx", p + "/index.ts", re.sub(r"\.js$", ".ts", p), re.sub(r"\.jsx?$", ".tsx", p)):
                if c in files: out.add(c); break
        return out
    def reach(entries):
        seen, todo = set(), [e for e in entries if e in files]
        while todo:
            f = todo.pop()
            if f not in seen: seen.add(f); todo += list(deps(f))
        return seen
    return sum(sum(1 for l in src[f].splitlines() if l.strip()) for f in reach(["src/main.tsx", "src/main.ts"]) & reach(["server.ts", "notes.ts", "lib.ts"]))

# the analyses run on the finished repos (seqbench/judge.py --step 8, seqbench/gauntlet.py, stats/test_survival.py)
import statistics as st
from collections import defaultdict
SEAMS = {run: json.loads((L / run / "seams-step-8.json").read_text())["results"] if (L / run / "seams-step-8.json").exists() else {} for run in RUNS}
TAG, SURV = dict(zip(RUNS, ("h20a", "h20b", "h20c", "h20k"))), defaultdict(lambda: [0, 0])
for f in ("haiku80_test_survival.csv", "ken20_test_survival.csv"):         # ken20_*: Ken's twenty runs, measured separately
    for r in (csv.DictReader(open(ROOT / "stats" / f)) if (ROOT / "stats" / f).exists() else []):
        if r["old_tests"]: SURV[r["sequence"]][0] += int(r["old_tests_passing_on_new_code"]); SURV[r["sequence"]][1] += int(r["old_tests"])
LIB = {r["sequence"]: r for f in ("haiku80_library_shape.csv", "ken20_library_shape.csv") if (ROOT / "stats" / f).exists() for r in csv.DictReader(open(ROOT / "stats" / f))}
def plain_break(x):
    """One broken random sequence in plain words, from the operation it first went wrong at."""
    op, why, e, a = x["op"]["op"], x["why"], x.get("expected"), x.get("actual")
    if isinstance(e, dict) and e.get("pages") != a.get("pages") and sorted(e["pages"]) == sorted(a["pages"]): return "the library lists pages out of alphabetical order"
    if why.startswith("refused"): return f"the library refuses {'to duplicate a block' if op == 'duplicate' else 'an ' + op + ' it should allow'}"
    if why.startswith("accepted") and op == "edit" and not x["op"].get("text", "x").strip(): return "the library accepts blank text"
    if op == "duplicate": return "duplicating through the library gives the wrong blocks"
    return f"{op} by {x['op']['route']}: {why}"
def analyses(run, cell):
    name, o = Path(cell).name, {}
    arm, _, seq = name.split("__")
    j = SEAMS[run].get(name)
    if j and j["asks"]:   # (no asks: the judge was cut off before reading this one) distinct files the judge cites per rule (median of its three readings), as in report/build_report_data.py
        files = lambda a, rule: len({re.match(r"(.+?):\d+", x).group(1) if re.match(r"(.+?):\d+", x) else x for x in a["rules"].get(rule, [])})
        o["judge_rule_files"] = sum(st.median(files(a, rule) for a in j["asks"]) for rule in j["judged"]["rule_places"])
        o["judge_rule_copies"] = j["judged"]["rule_places_total"]
        o["judge_browser_holds_stored_shape_of_3"] = int(j["judged"]["ui_holds_stored_shape"][0])
    else: o.update(judge_rule_files="", judge_rule_copies="", judge_browser_holds_stored_shape_of_3="")
    g = Path(cell) / "gauntlet.json"
    if g.exists():
        g = json.loads(g.read_text())
        o["gauntlet_sequences_broken_of_40"] = g["sequences"]["broke"]
        o["gauntlet_first_break"] = "; ".join(dict.fromkeys(f"{x['op']['op']} by {x['op']['route']}: {x['why']}" for x in g["sequences"]["first"]))
        o["gauntlet_sequences_found"] = "; ".join(dict.fromkeys(plain_break(x) for x in g["sequences"]["first"]))
        o["gauntlet_probes_failed"] = " ".join(k for k, v in g["probes"].items() if not v["pass"])
        o["gauntlet_build_error"] = "yes" if g.get("build") else ""
    else: o.update(gauntlet_sequences_broken_of_40="", gauntlet_first_break="", gauntlet_sequences_found="", gauntlet_probes_failed="", gauntlet_build_error="")
    # a probe counts only if it failed again when run a second time alone (seqbench/gauntlet_second.py); a repo whose
    # build failed is not run again, and its probes are left out because its server never started
    g2 = Path(cell) / "gauntlet-second.json"
    if o["gauntlet_build_error"]: o["gauntlet_probes_failed_twice"] = ""
    elif not o["gauntlet_probes_failed"]: o["gauntlet_probes_failed_twice"] = ""
    elif g2.exists(): o["gauntlet_probes_failed_twice"] = " ".join(k for k in o["gauntlet_probes_failed"].split() if not json.loads(g2.read_text())["probes"][k]["pass"])
    else: o["gauntlet_probes_failed_twice"] = "not run again yet"
    lib = LIB.get(f"{arm} haiku #{seq} ({TAG[run]})", {})      # stats/library_shape.py, at the library ticket
    o["lines_behind_library"], o["library_lines_shared_with_browser"] = lib.get("behind_library_lines", ""), lib.get("shared_with_frontend_lines", "")
    passing, old = SURV.get(f"{arm} haiku #{seq} ({TAG[run]})", [0, 0])
    o["old_tests"], o["old_tests_still_passing"] = old or "", passing if old else ""
    return o

out, steps = [], []
for run in RUNS:
    for cell in sorted(glob.glob(str(L / run / "*__haiku__*"))):
        rf = Path(cell) / "results.json"
        rows = json.loads(rf.read_text()) if rf.exists() else []
        if len(rows) < 6: continue
        full = len(rows) == 11
        arm, _, seq = Path(cell).name.split("__")
        real, timing, unconfirmed, so_far = [], 0, 0, 0.0
        for r in rows:
            so_far += r["cost"] or 0
            steps.append({"run": run, "sequence": Path(cell).name, "arm": arm, "step": r["step"], "ticket": r["ticket"], "cost": round(r["cost"] or 0, 4), "cost_so_far": round(so_far, 4)})
        ended_failing = ""
        for r in rows:
            if not r["failed"]: continue
            v = RESCORED.get(f"{run}/{Path(cell).name}#{r['step']}")
            if v is None: unconfirmed += 1
            elif v["real"]:
                real.append(v["what"])
                if full and r["step"] == 10: ended_failing = "yes"
            else: timing += 1
        lines = lambda k: rows[k]["src_added"] + rows[k]["src_deleted"]
        last = rows[-1]
        out.append({"run": run, "sequence": Path(cell).name, "arm": arm, "tickets": len(rows), "cost": round(sum(r["cost"] or 0 for r in rows), 3),
                    "cost_tickets_1_to_6": round(sum(r["cost"] or 0 for r in rows[:6]), 3), "cost_tickets_7_to_11": round(sum(r["cost"] or 0 for r in rows[6:]), 3) if full else "",
                    "minutes": round(sum(r["seconds"] for r in rows) / 60, 1), "src_loc": last["src_loc"], "test_loc": last["test_loc"],
                    "src_files": last["src_files"], "src_loc_at_library_ticket": rows[8]["src_loc"] if full else "", "shared_browser_server_lines": shared_lines(cell + "/ws", f"step-{last['step']}"),
                    "page_names_ticket_lines": lines(3), "undo_ticket_lines": lines(5),
                    "storage_ticket_lines": lines(7) if full else "", "text_rules_ticket_lines": lines(9) if full else "", "text_rules_ticket_files": rows[9]["src_touched"] if full else "",
                    "duplicate_ticket_lines": lines(10) if full else "", "duplicate_ticket_files": rows[10]["src_touched"] if full else "",
                    "real_failure": "; ".join(dict.fromkeys(real)), "ended_with_a_real_failed_check": ended_failing, "timing_faults": timing, "unconfirmed_failed_steps": unconfirmed,
                    **(analyses(run, cell) if full else {})})
with open(ROOT / "stats" / "haiku_reliability_runs.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)
with open(ROOT / "stats" / "haiku_reliability_steps.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(steps[0])); w.writeheader(); w.writerows(steps)
for arm in ("baseline", "ponytail", "ken", "bunnyhug-v8", "bunnyhug-v9"):
    g = [r for r in out if r["arm"] == arm]
    print(f"{arm:12} runs {len(g):2}  with a real failure {sum(1 for r in g if r['real_failure'])}  ending with one {sum(1 for r in g if r['ended_with_a_real_failed_check'])}  timing faults {sum(r['timing_faults'] for r in g)}  steps not yet scored twice {sum(r['unconfirmed_failed_steps'] for r in g)}")
