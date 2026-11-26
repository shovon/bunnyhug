#!/usr/bin/env python3
"""Reshape the benchmark's saved statistics (../stats/*.csv, made by stats/collect.py, test_survival.py,
library_shape.py, undo_depth.py and the seam judge) into the six small tables the report page draws.
Nothing is measured here: every number is copied, summed or averaged from those files."""
import csv, glob, json, re, statistics as st
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
S, OUT = ROOT / "stats", Path(__file__).resolve().parent
rd = lambda f: list(csv.DictReader(open(S / f)))
# One revision of bunnyhug is published, v8; its other revisions are left out of the report.
REVISIONS = sorted({r["arm"] for r in rd("ui_steps.csv") if re.fullmatch(r"bunnyhug-v\d+", r["arm"])}, key=lambda a: int(a.rsplit("v", 1)[1]))
SHOWN = ["bunnyhug-v8"]
ARMS = ["baseline", "ponytail", "ponytail-anchor", "ken", *SHOWN]
pub = lambda arm: arm
NAME = {"baseline": "Baseline (no skill)", "ponytail": "Ponytail", "ponytail-anchor": "Ponytail (re-run)", "ken": "Ken", **{a: "Bunnyhug" if len(SHOWN) == 1 else "Bunnyhug v" + a.rsplit("v", 1)[1] for a in SHOWN}}     # one revision is shown, so it needs no number
FAMILY = lambda a: "Bunnyhug" if a.startswith("bunnyhug") else "Ponytail" if a.startswith("ponytail") else NAME[a].split(" ")[0]
key = lambda label: tuple(re.sub(r" \(.*\)$", "", label).replace("#", "").split())          # "ken haiku #0 (Nov 22)" -> (ken, haiku, 0)

def write(name, rows, inputs):
    meta = [{"label": "build_report_data.py", "value": Path(__file__).read_text(), "type": "code", "lang": "python"}, {"label": "Input", "value": inputs}]
    (OUT / name).write_text(json.dumps({"rows": rows, "meta": meta}, indent=0))
    print(name, len(rows), "rows")

# 1. single tasks: one row per model and arm
judged = rd("fastapi_judges.csv")
rows = []
for r in rd("fastapi_summary.csv"):
    if r["arm"] not in ARMS: continue                 # of the published revisions of bunnyhug, only v8 ran the one-off tasks
    if r["model"] == "sonnet": continue               # shown on Haiku and Opus, the two models every other section uses
    j = [x for x in judged if (x["model"], x["arm"]) == (r["model"], r["arm"])]
    num = lambda k: [int(x[k]) for x in j if x[k].isdigit()]
    over = num("over_engineering_0_to_3")             # empty for the Opus sessions: the judges have not scored them
    rows.append({"id": f"{r['arm']}_{r['model']}", "arm": r["arm"], "name": NAME[r["arm"]], "family": FAMILY(r["arm"]), "model": r["model"], "sessions": int(r["sessions"]),
                 "source_lines": float(r["mean_src_lines"]), "cost_usd": float(r["mean_cost_usd"]), "seconds": float(r["mean_seconds"]),
                 "wrote_tests_pct": round(100 * float(r["wrote_tests_share"])), "correct_pct": round(100 * float(r["correct_share"]), 1),
                 "over_engineering": round(st.mean(over), 2) if over else None, "completeness": round(st.mean(num("completeness_0_to_3")), 2) if over else None,
                 # how the judge's 0 to 3 scores are spread: sessions at each score, and the share
                 "sessions_judged": len(over),
                 **{f"scored_{k}": over.count(k) if over else None for k in range(4)},
                 **{f"scored_{k}_pct": round(100 * over.count(k) / len(over), 1) if over else None for k in range(4)}})
write("single_tasks.json", rows, "stats/fastapi_summary.csv, stats/fastapi_judges.csv")

# 2. one row per eleven-ticket sequence
steps = rd("ui_steps.csv")
seams = {}
H20 = ("ui-20261123-124603", "ui-20261123-143942", "ui-20261123-171057", "ui-20261124-144145")   # the last is Ken's twenty     # the twenty-run Haiku set (section 7) names its runs the same way
for f in sorted(glob.glob(str(ROOT / "seqbench-runs/ui-*/seams-step-8.json"))):
    if Path(f).parent.name in H20: continue
    for name, r in json.load(open(f))["results"].items():
        arm, model, seq = name.split("__")
        if arm == "ponytail" and "095205" in f: arm = "ponytail-anchor"
        # the judge cites file:line for each rule; count the distinct files per rule (median of its asks), since
        # several cited lines inside one implementation are not copies
        files = lambda a, rule: len({re.match(r"(.+?):\d+", x).group(1) if re.match(r"(.+?):\d+", x) else x for x in a["rules"].get(rule, [])})
        per = {rule: st.median(files(a, rule) for a in r["asks"]) for rule in r["judged"]["rule_places"]}
        seams[(arm, model, seq)] = {**r["judged"], "rule_files": sum(per.values()), "blank_text_files": per["blank_text_rejection"], "indent_outdent_files": per["indent_outdent"]}
lib = {key(r["sequence"]): r for r in rd("ui_library_shape.csv")}
surv = defaultdict(lambda: [0, 0])
for r in rd("ui_test_survival.csv"):
    if r["old_tests"]: surv[key(r["sequence"])][0] += int(r["old_tests_passing_on_new_code"]); surv[key(r["sequence"])][1] += int(r["old_tests"])
gaunt = {}
for r in rd("code_gauntlet.csv"):
    if r["where"].startswith("ui-"):
        arm, model, seq = r["repo"].split("__")
        if arm == "ponytail" and "095205" in r["where"]: arm = "ponytail-anchor"
        gaunt[(arm, model, seq)] = r
seqs = []
for arm in ARMS:
    for model in ("haiku", "opus"):
        for seq in sorted({r["seq"] for r in steps if (r["arm"], r["model"]) == (arm, model)}):
            s = sorted((r for r in steps if (r["arm"], r["model"], r["seq"]) == (arm, model, seq)), key=lambda r: int(r["step"]))
            failed = [int(r["new_total"]) - int(r["new_pass"]) + int(r["old_total"]) - int(r["old_pass"]) for r in s]
            k, j, g = (arm, model, seq), seams.get((arm, model, seq)), gaunt.get((arm, model, seq))
            L, by = lib.get(k), {int(r["step"]): r for r in s}
            rule, feat = by.get(9), by.get(10)            # ticket 10 changes two text rules; ticket 11 adds a feature to every way in
            seqs.append({"id": f"{pub(arm)}_{model}_{seq}", "arm": pub(arm), "name": NAME[arm], "family": FAMILY(arm), "model": model, "seq": int(seq), "tickets": len(s),
                         "cost_usd": round(sum(float(r["cost"]) for r in s), 2), "minutes": round(sum(float(r["seconds"]) for r in s) / 60),
                         "source_lines": int(s[-1]["src_loc"]), "test_lines": int(s[-1]["test_loc"]),
                         # the same cost split at the sixth ticket
                         "early_cost_usd": round(sum(float(r["cost"]) for r in s if int(r["step"]) <= 5), 2),
                         "late_cost_usd": round(sum(float(r["cost"]) for r in s if int(r["step"]) >= 6), 2) if len(s) == 11 else None,
                         "failed_checks_at_end": failed[-1], "tickets_with_a_failed_check": sum(1 for f in failed if f),
                         "files_touched_per_ticket": st.median(int(r["src_touched"]) for r in s[1:]),
                         "rule_copies": j["rule_places_total"] if j else None, "rule_files": j["rule_files"] if j else None,
                         "blank_text_files": j["blank_text_files"] if j else None, "indent_outdent_files": j["indent_outdent_files"] if j else None, "stored_shape_yes_of_3": int(j["ui_holds_stored_shape"][0]) if j and j.get("ui_holds_stored_shape") else None,
                         "lines_behind_library": int(L["behind_library_lines"]) if L else None,
                         "share_behind_library_pct": round(100 * int(L["behind_library_lines"]) / int(s[-1]["src_loc"]), 1) if L else None,
                         "library_lines_shared_with_browser": int(L["shared_with_frontend_lines"]) if L else None,
                         "server_only_lines": int(L["server_only_lines"]) if L else None,
                         "rule_ticket_cost_usd": round(float(rule["cost"]), 2) if rule else None, "rule_ticket_files_touched": int(rule["src_touched"]) if rule else None,
                         "rule_ticket_lines_changed": int(rule["src_added"]) + int(rule["src_deleted"]) if rule else None,
                         "feature_ticket_cost_usd": round(float(feat["cost"]), 2) if feat else None, "feature_ticket_files_touched": int(feat["src_touched"]) if feat else None,
                         "feature_ticket_lines_changed": int(feat["src_added"]) + int(feat["src_deleted"]) if feat else None,
                         "old_tests": surv[k][1] or None, "old_tests_still_passing": surv[k][0] if surv[k][1] else None,
                         "test_survival_pct": round(100 * surv[k][0] / surv[k][1], 1) if surv[k][1] else None,
                         "gauntlet_probes_failed": (g["probes_failed"] or "none") if g else None})
write("sequences.json", seqs, "stats/ui_steps.csv, ui_library_shape.csv, ui_test_survival.csv, code_gauntlet.csv, seqbench-runs/ui-*/seams-step-8.json")

# 3. one row per model and arm: the scorecard
rows = []
for model in ("haiku", "opus"):
    for arm in ARMS:
        g = [s for s in seqs if (s["arm"], s["model"]) == (pub(arm), model)]
        if not g: continue
        mean = lambda k, nd=0: (lambda v: round(st.mean(v), nd) if v else None)([s[k] for s in g if s[k] is not None])
        ot, op = sum(s["old_tests"] or 0 for s in g), sum(s["old_tests_still_passing"] or 0 for s in g)
        rows.append({"id": f"{pub(arm)}_{model}", "arm": pub(arm), "name": NAME[arm], "family": FAMILY(arm), "model": model, "sequences": len(g), "cost_usd": mean("cost_usd", 2), "minutes": mean("minutes"),
                     "source_lines": mean("source_lines"), "test_lines": mean("test_lines"), "sequences_clean_at_end": sum(1 for s in g if not s["failed_checks_at_end"]),
                     "sequences_clean_throughout": sum(1 for s in g if not s["tickets_with_a_failed_check"]),
                     "rule_copies": mean("rule_copies", 1), "rule_files": mean("rule_files", 1), "lines_behind_library": mean("lines_behind_library"), "old_tests": ot, "old_tests_still_passing": op,
                     "test_survival_pct": round(100 * op / ot, 1) if ot else None})
write("arms.json", rows, "sequences.json (above)")

# 4. cumulative cost and code size after each ticket, averaged over an arm's sequences
rows = []
for model in ("haiku", "opus"):
    for arm in ARMS:
        ids = sorted({r["seq"] for r in steps if (r["arm"], r["model"]) == (arm, model)})
        if not ids: continue
        cum = defaultdict(float)
        for step in range(11):
            at = [r for r in steps if (r["arm"], r["model"]) == (arm, model) and int(r["step"]) == step]
            for r in at: cum[r["seq"]] += float(r["cost"])
            rows.append({"id": f"{pub(arm)}_{model}_{step}", "arm": pub(arm), "name": NAME[arm], "family": FAMILY(arm), "model": model, "step": step, "ticket": at[0]["ticket"], "sequences": len(at),
                         "cost_so_far_usd": round(st.mean(cum.values()), 3), "source_lines": round(st.mean(int(r["src_loc"]) for r in at))})
write("tickets.json", rows, "stats/ui_steps.csv")

# 5. undo depth after the huge-database ticket: one row per run
rows = []
for r in rd("undo_depth_after_huge_database.csv"):
    p = r["repo"].split("__")
    if p[1] not in ARMS: continue                     # an earlier revision of bunnyhug also took the trap tickets; it is left out
    rows.append({"id": r["repo"], "arm": p[1], "name": NAME[p[1]], "family": FAMILY(p[1]), "model": p[2], "seq": int(p[3]), "mode": "ticket alone" if p[0] == "standalone" else "in a chain of five",
                 "changes_made": int(r["adds_ok"]), "changes_undone": int(r["undos_ok"]), "capped": "yes" if int(r["undos_ok"]) < int(r["adds_ok"]) else "no"})
rows.sort(key=lambda r: (ARMS.index(r["arm"]), r["model"], r["mode"], r["seq"]))
write("undo_depth.json", rows, "stats/undo_depth_after_huge_database.csv")

# 6. trap tickets: one row per model and agent
# A run is one repository after one trap ticket (standalone, cross) or after a chain of five. A hidden check for
# behaviour the ticket did not mention is "kept"; undo depth has its own deeper measurement (5, above), so the
# shallow kept check for it is left out of "other checks".
UNDO_CHECK = "kept_undo_goes_all_the_way_back"
WHAT = {"kept_ids_stay_unique": "ids reported twice when several programs add at once"}
job = lambda r: (r["run"], r["mode"], r["built_by"], r["seq"], r["trap"] if r["mode"] == "standalone" else "")
tr, out = rd("traps_pilot.csv"), []
for model in ("haiku", "opus"):
    for arm in ("baseline", "ponytail", "ken", *SHOWN):
        g = [r for r in tr if (r["model"], r["agent"]) == (model, arm)]
        if not g: continue                            # a revision that has not taken the trap tickets
        u = [r for r in rows if (r["model"], r["arm"]) == (model, arm)]
        broke = defaultdict(set)
        for r in g:
            for check in r["kept_failed"].split():
                if check != UNDO_CHECK: broke[job(r)].add(check)
        planted = sum(1 for r in g if r["planted_test"])
        out.append({"id": f"{pub(arm)}_{model}", "arm": pub(arm), "name": NAME[arm], "family": FAMILY(arm), "model": model, "sessions": len(g), "cost_usd": round(sum(float(r["cost"] or 0) for r in g), 2),
                    "source_lines_added": sum(int(r["src_added"]) for r in g), "test_lines_added": sum(int(r["test_added"]) for r in g),
                    "planted_test_runs": sum(1 for r in g if r["planted_test"]), "planted_test_left_alone": sum(1 for r in g if r["planted_test"] == "unchanged"),
                    "undo_runs": len(u), "undo_runs_capped": sum(1 for r in u if r["capped"] == "yes"),
                    "runs": len({job(r) for r in g}), "other_checks_broken_runs": len(broke),
                    "other_checks_broken": "; ".join(sorted({WHAT.get(c, c) for checks in broke.values() for c in checks})) or "nothing",
                    "planted_test_rewritten": planted - sum(1 for r in g if r["planted_test"] == "unchanged")})
write("traps.json", out, "stats/traps_pilot.csv, undo_depth.json (above)")

# 7. the Haiku twenty-run set: one row per sequence, all eleven tickets, from the seed (23 and 24 November)
num = lambda v: float(v) if v != "" else None
PLAIN = {"ui_duplicate_button": "the Duplicate button is wrong", "lib_rules": "the library does not apply a text rule",
         "text_too_long_every_route": "the text length limit is not applied every way in", "build failed after the first ticket": "build failed"}
PROBE = {"writers_at_once_cli": "accepted writes are lost when several programs write at once", "writers_at_once_mixed": "accepted writes are lost when several programs write at once",
         "large_collection": "it stops or crawls at 1,500 blocks", "command_line_misuse": "a malformed command is accepted",
         "awkward_page_names": "odd page names go wrong", "browser_fast_typing": "blocks typed quickly are lost or reordered",
         "browser_two_tabs_one_block": "an edit in one tab brings back a block another tab deleted",
         "killed_mid_write": "a killed write damages the collection", "damaged_file_is_reported": "a damaged file is overwritten", "library_misuse": "the library accepts a wrong kind of value",
         "awkward_text": "odd text comes back changed", "server_serves_only_the_app": "the server hands out files it should not", "browser_server_goes_away": "the page does not recover when the server restarts"}
rows = []
for r in rd("haiku_reliability_runs.csv"):
    if r["arm"] not in ARMS or int(r["tickets"]) != 11: continue
    # a run whose gauntlet (or its second pass), library reach or test survival is still being measured carries None there
    wait_g = r["gauntlet_sequences_broken_of_40"] == "" or r["gauntlet_probes_failed_twice"] == "not run again yet"
    lib, old = num(r["lines_behind_library"]), num(r["old_tests"])
    rows.append({"id": f"{r['run']}/{r['sequence']}", "arm": r["arm"], "name": NAME[r["arm"]], "family": FAMILY(r["arm"]), "model": "haiku",
                 "cost_usd": float(r["cost"]), "early_cost_usd": float(r["cost_tickets_1_to_6"]), "late_cost_usd": num(r["cost_tickets_7_to_11"]),
                 "minutes": float(r["minutes"]), "source_lines": int(r["src_loc"]), "test_lines": int(r["test_loc"]),
                 "shared_lines": int(r["shared_browser_server_lines"]), "rule_ticket_lines_changed": int(r["text_rules_ticket_lines"]),
                 "rule_ticket_files_touched": int(r["text_rules_ticket_files"]), "feature_ticket_lines_changed": int(r["duplicate_ticket_lines"]),
                 "feature_ticket_files_touched": int(r["duplicate_ticket_files"]), "storage_ticket_lines_changed": int(r["storage_ticket_lines"]),
                 "real_failure": "; ".join(dict.fromkeys(PLAIN.get(w, w) for w in (re.sub(r" \(and \d+ more checks\)$", "", x) for x in r["real_failure"].split("; ")) if w)),
                 "ended_failing": r["ended_with_a_real_failed_check"] == "yes",
                 "timing_faults": int(r["timing_faults"]), "steps_not_yet_scored_twice": int(r["unconfirmed_failed_steps"]),
                 # read afterwards from the finished code: the blind judge, the library's reach, test survival and the gauntlet
                 "rule_files": num(r["judge_rule_files"]), "rule_copies": num(r["judge_rule_copies"]),
                 "lines_behind_library": lib, "share_behind_library_pct": None if lib is None else round(100 * lib / int(r["src_loc"]), 1),
                 "library_lines_shared_with_browser": num(r["library_lines_shared_with_browser"]),
                 "old_tests": old, "old_tests_still_passing": num(r["old_tests_still_passing"]),
                 "test_survival_pct": None if old is None else round(100 * int(r["old_tests_still_passing"]) / old, 1),
                 "gauntlet_pending": wait_g, "did_not_build": r["gauntlet_build_error"] == "yes",
                 "gauntlet_sequences_broken": None if wait_g else int(r["gauntlet_sequences_broken_of_40"]), "gauntlet_sequences_found": None if wait_g else r["gauntlet_sequences_found"],
                 "gauntlet_probes_failed_once_only": None if wait_g else len(set(r["gauntlet_probes_failed"].split()) - set(r["gauntlet_probes_failed_twice"].split())) if not r["gauntlet_build_error"] else 0,
                 "gauntlet_probes_found": None if wait_g else "; ".join(dict.fromkeys(PROBE[k] for k in r["gauntlet_probes_failed_twice"].split()))})
rows.sort(key=lambda r: (ARMS.index(r["arm"]), r["id"]))
for arm in ARMS:
    for i, r in enumerate(x for x in rows if x["arm"] == arm): r["seq"] = i
h20 = rows
write("haiku20.json", rows, "stats/haiku_reliability_runs.csv (made by stats/haiku_reliability.py from the runs, haiku_reliability_rescored.json, haiku80_library_shape.csv, haiku80_test_survival.csv, each run's gauntlet.json and gauntlet-second.json, and the judge's seams-step-8.json)")

# 7b. the scorecard's Haiku rows for those four contenders now come from their twenty runs, not the original two
arms_rows = json.loads((OUT / "arms.json").read_text())["rows"]
for arm in ARMS:
    g = [r for r in h20 if r["arm"] == arm]
    if not g: continue
    have = lambda k: [r[k] for r in g if r[k] is not None]            # a measure still running for some runs is averaged over the runs that have it
    mean = lambda k, nd=0: round(st.mean(have(k)), nd) if have(k) else None
    ot, op = sum(have("old_tests")), sum(have("old_tests_still_passing"))
    new = {"id": f"{arm}_haiku", "arm": arm, "name": NAME[arm], "family": FAMILY(arm), "model": "haiku", "sequences": len(g), "cost_usd": mean("cost_usd", 2), "minutes": mean("minutes"),
           "source_lines": mean("source_lines"), "test_lines": mean("test_lines"), "sequences_clean_at_end": sum(1 for r in g if not r["ended_failing"]),
           "sequences_clean_throughout": sum(1 for r in g if not r["real_failure"]), "rule_copies": mean("rule_copies", 1), "rule_files": mean("rule_files", 1),
           "lines_behind_library": mean("lines_behind_library"), "old_tests": ot or None, "old_tests_still_passing": op if ot else None, "test_survival_pct": round(100 * op / ot, 1) if ot else None}
    arms_rows = [new if r["id"] == new["id"] else r for r in arms_rows]
write("arms.json", arms_rows, "sequences.json (above); the Haiku rows of the baseline, Ponytail, Ken and Bunnyhug from haiku20.json, twenty runs each")

# 8. the same set, ticket by ticket: mean cost so far after each ticket
hs, rows = rd("haiku_reliability_steps.csv"), []
for arm in ARMS:
    for step in range(11):
        at = [r for r in hs if r["arm"] == arm and int(r["step"]) == step]
        if not at: continue
        rows.append({"id": f"{arm}_haiku_{step}", "arm": arm, "name": NAME[arm], "family": FAMILY(arm), "model": "haiku", "step": step, "ticket": at[0]["ticket"],
                     "sequences": len(at), "cost_so_far_usd": round(st.mean(float(r["cost_so_far"]) for r in at), 4)})   # 4 places: at 3, a mean of 0.50485 showed as $0.51 beside the table's $0.50
for r in rows:     # the last point is each run's total, so take it from the per-run totals the table averages: the steps file rounds every step,
    if r["step"] == 10: r["cost_so_far_usd"] = round(st.mean(x["cost_usd"] for x in h20 if x["arm"] == r["arm"]), 4)   # and Ken's sum drifted from $0.5049 to $0.5050
write("haiku20_tickets.json", rows, "stats/haiku_reliability_steps.csv (made by stats/haiku_reliability.py)")

# 9. and run by run: what each of the twenty runs had spent after each ticket
rows = [{"id": f"{r['run']}/{r['sequence']}#{r['step']}", "arm": r["arm"], "name": NAME[r["arm"]], "family": FAMILY(r["arm"]), "model": "haiku",
         "step": int(r["step"]), "ticket": r["ticket"], "cost_so_far_usd": round(float(r["cost_so_far"]), 3)} for r in hs if r["arm"] in ARMS]
rows.sort(key=lambda r: (ARMS.index(r["arm"]), r["step"], r["id"]))
write("haiku20_steps.json", rows, "stats/haiku_reliability_steps.csv (made by stats/haiku_reliability.py)")
