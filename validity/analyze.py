#!/usr/bin/env python3
"""Put the four experiments together: validity/results.json for the report page, and a printed summary. No spend.

    python3 validity/analyze.py

Reads validity/repos.json, validity/judge/raw.jsonl, validity/mutation/*.json and the maintain and quiz run
folders. Any part that has not finished is left out and marked pending.
"""
import json, statistics as st
import repos as repos_file
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
V = ROOT / "validity"
STYLES = ["baseline", "ponytail", "ken", "bunnyhug"]
NAME = {"baseline": "Baseline (no skill)", "ponytail": "Ponytail", "ken": "Ken", "bunnyhug": "Bunnyhug"}
CRITERIA = ["readability", "structure", "simplicity", "robustness", "changeability", "tests", "overall"]
LABELS = "ABCD"
SONNET, OPUS = "claude-sonnet-5-5", "claude-opus-5-5"
TICKETS = ["shorter-ids", "huge-database", "blank-in-browser", "tidy-pages", "count"]
mean = lambda xs: st.mean(xs) if xs else None
r2 = lambda x, n=2: None if x is None else round(x, n)

def ranks(xs):
    order = sorted(range(len(xs)), key=lambda i: xs[i]); out = [0.0] * len(xs); i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]: j += 1
        for k in range(i, j + 1): out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out

def spearman(pairs):
    pairs = [(a, b) for a, b in pairs if a is not None and b is not None]
    if len(pairs) < 8: return None, len(pairs)
    x, y = ranks([p[0] for p in pairs]), ranks([p[1] for p in pairs])
    mx, my = mean(x), mean(y)
    den = (sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y)) ** 0.5
    return (sum((a - mx) * (b - my) for a, b in zip(x, y)) / den if den else None), len(pairs)

num = lambda v: float(v) if v not in ("", None) else None
repos = repos_file.load()
R = {r["id"]: r for r in repos}
for r in repos:
    r["src_loc"], r["test_loc"] = num(r["src_loc"]), num(r["test_loc"])
    r["rule_lines"], r["feature_lines"] = num(r["text_rules_ticket_lines"]), num(r["duplicate_ticket_lines"])
    r["rule_files"], r["behind"] = num(r["judge_rule_files"]), num(r["lines_behind_library"])
    r["behind_share"] = 100 * r["behind"] / r["src_loc"] if r["behind"] is not None and r["src_loc"] else None
    r["survival"] = 100 * num(r["old_tests_still_passing"]) / num(r["old_tests"]) if num(r["old_tests"]) else None
    r["faulty"] = not r["clean"]
out = {"names": NAME, "styles": STYLES, "criteria": CRITERIA, "pending": []}

# ---- 1. the judges ----------------------------------------------------------------------------
raw = [json.loads(l) for l in (V / "judge" / "raw.jsonl").read_text().splitlines()] if (V / "judge" / "raw.jsonl").exists() else []
asks = {}
for row in raw:
    if "answer" in row: asks[(row["id"], row["model"])] = row              # a re-ask after an error replaces the error
planned = sum(len(p["models"]) for p in json.loads((V / "judge" / "plan.json").read_text()))
if len(asks) < planned: out["pending"].append(f"judges: {len(asks)} of {planned} asks answered")
seen = defaultdict(list)                                                     # repo id -> every time a judge scored it
for (pid, model), row in asks.items():
    a = row["answer"]
    for i, rid in enumerate(row["order"]):
        seen[rid].append({"kind": row["kind"], "model": model, "prompt": pid, "label": LABELS[i], "rank": a["ranking"].index(LABELS[i]) + 1, **{c: a["scores"][LABELS[i]][c] for c in CRITERIA}})
for r in repos:                                                             # mixed prompts: two scores a build; same-style prompts: one
    for c in CRITERIA:
        r["j_" + c] = mean([s[c] for s in seen[r["id"]] if s["kind"] == "mixed"])
        r["js_" + c] = mean([s[c] for s in seen[r["id"]] if s["kind"] == "same"])
    r["same_prompt"] = next((s["prompt"] for s in seen[r["id"]] if s["kind"] == "same"), None)
    r["j_asks"] = len(seen[r["id"]])
judges = {}
for model in (SONNET, OPUS, "both"):
    rows = [row for (pid, m), row in asks.items() if row["kind"] == "mixed" and model in (m, "both")]
    if not rows: continue
    per, seat = {s: defaultdict(list) for s in STYLES}, defaultdict(list)
    for row in rows:
        a = row["answer"]
        for i, s in enumerate(row["styles"]):
            rank = a["ranking"].index(LABELS[i]) + 1
            per[s]["rank"].append(rank); seat[LABELS[i]].append(rank == 1)
            for c in CRITERIA: per[s][c].append(a["scores"][LABELS[i]][c])
    judges[model] = {"asks": len(rows), "first_by_label": {l: sum(v) for l, v in sorted(seat.items())},
                     "styles": {s: {"first": per[s]["rank"].count(1), "last": per[s]["rank"].count(4), "mean_rank": r2(mean(per[s]["rank"])),
                                    "ranks": [per[s]["rank"].count(k) for k in (1, 2, 3, 4)], **{c: r2(mean(per[s][c]), 1) for c in CRITERIA}} for s in STYLES}}
out["judges"] = judges
out["post"] = {"asks": 16, "styles": {"bunnyhug": {"first": 13, "mean_rank": 1.19}, "baseline": {"first": 1, "mean_rank": 2.19}, "ken": {"first": 2, "mean_rank": 2.75}, "ponytail": {"first": 0, "mean_rank": 3.88}}}

# robustness against measured faults, inside prompts where style cannot explain a score
same = [row for (pid, m), row in asks.items() if row["kind"] == "same"]
def auc(crit, bad=lambda r: r["faulty"], rows=same):
    wins = pairs = 0
    for row in rows:
        sc = [(row["answer"]["scores"][LABELS[i]][crit], bad(R[rid])) for i, rid in enumerate(row["order"])]
        for a, abad in sc:
            for b, bbad in sc:
                if not abad and bbad: pairs += 1; wins += 1 if a > b else 0.5 if a == b else 0
    return (wins / pairs if pairs else None), pairs
out["robustness"] = {"same": dict(zip(("auc", "pairs"), auc("robustness"))), "overall_same": dict(zip(("auc", "pairs"), auc("overall"))),
                     "by_style": {s: dict(zip(("auc", "pairs"), auc("robustness", rows=[r for r in same if r["styles"][0] == s]))) for s in STYLES},
                     "mixed_mean": {s: {"clean": r2(mean([x["robustness"] for r in repos if r["style"] == s and r["clean"] for x in seen[r["id"]] if x["kind"] == "mixed"]), 2),
                                        "faulty": r2(mean([x["robustness"] for r in repos if r["style"] == s and r["faulty"] for x in seen[r["id"]] if x["kind"] == "mixed"]), 2),
                                        "n_clean": sum(r["clean"] for r in repos if r["style"] == s), "n_faulty": sum(r["faulty"] for r in repos if r["style"] == s)} for s in STYLES}}

# ---- 3. planted bugs --------------------------------------------------------------------------
mut = {}
for f in sorted((V / "mutation").glob("*.json")) if (V / "mutation").exists() else []:
    m = json.loads(f.read_text()); mut[m["id"]] = m
if len(mut) < 80: out["pending"].append(f"planted bugs: {len(mut)} of 80 repositories done")
for r in repos:
    m = mut.get(r["id"])
    ok = bool(m) and m["baseline"] == ["pass", "pass"] and m.get("baseline_after") == "pass"
    r["mut_ok"] = ok if m else None
    r["core_catch"] = 100 * m["core_caught"] / m["core_mutants"] if ok and m["core_mutants"] else None
    r["browser_catch"] = 100 * m["browser_caught"] / m["browser_mutants"] if ok and m["browser_mutants"] else None
    r["all_catch"] = (r["core_catch"] * m["sites"]["core"] + r["browser_catch"] * m["sites"]["browser"]) / (m["sites"]["core"] + m["sites"]["browser"]) if ok and r["core_catch"] is not None and r["browser_catch"] is not None else None
out["mutation"] = {s: {"repos": sum(1 for r in repos if r["style"] == s and r["mut_ok"]), "unsteady": sum(1 for r in repos if r["style"] == s and r["mut_ok"] is False),
                       **{k: r2(mean([r[k] for r in repos if r["style"] == s and r[k] is not None]), 1) for k in ("core_catch", "browser_catch", "all_catch")},
                       "test_loc": r2(mean([r["test_loc"] for r in repos if r["style"] == s]), 0)} for s in STYLES}

# tests or the type check: validity/typecheck_survivors.py ran `tsc -b` on every planted bug the tests let pass.
# A repository that does not type-check as it stands gains nothing from the type check.
def typed(folder):
    return {t["id"]: t for t in (json.loads(f.read_text()) for f in sorted((V / folder).glob("*.json")))} if (V / folder).exists() else {}
def with_types(m, t, cls):
    gain = sum(x["type_error"] for x in t["survivors"] if x["class"] == cls) if t and t["typechecks"] else 0
    return 100 * (m[f"{cls}_caught"] + gain) / m[f"{cls}_mutants"] if m[f"{cls}_mutants"] else None
tc = typed("typecheck")
if len(tc) < 80: out["pending"].append(f"type check on unnoticed bugs: {len(tc)} of 80 repositories done")
for r in repos:
    m, t = mut.get(r["id"]), tc.get(r["id"])
    for cls in ("core", "browser"): r[f"{cls}_catch_t"] = with_types(m, t, cls) if r["mut_ok"] and t else None
for s in STYLES:
    out["mutation"][s].update({k: r2(mean([r[k] for r in repos if r["style"] == s and r[k] is not None]), 1) for k in ("core_catch_t", "browser_catch_t")})
    out["mutation"][s]["typed_repos"] = sum(1 for r in repos if r["style"] == s and r["core_catch_t"] is not None)
    out["mutation"][s]["no_typecheck"] = sum(1 for r in repos if r["style"] == s and r["mut_ok"] and tc.get(r["id"]) and not tc[r["id"]]["typechecks"])

out["typed_caught"] = sum(x["type_error"] for r in repos if r["mut_ok"] and tc.get(r["id"]) and tc[r["id"]]["typechecks"] for x in tc[r["id"]]["survivors"])
# the same on Opus-built repositories (validity/mutate.py --builds opus)
omut, otc = typed("mutation-opus"), typed("typecheck-opus")
orows = [{"id": m["id"], "style": m["style"], "ok": m["baseline"] == ["pass", "pass"] and m.get("baseline_after") == "pass",
          **({f"{c}_catch": 100 * m[f"{c}_caught"] / m[f"{c}_mutants"] for c in ("core", "browser")} if m.get("core_mutants") else {}),
          **({f"{c}_catch_t": with_types(m, otc[m["id"]], c) for c in ("core", "browser")} if m.get("core_mutants") and m["id"] in otc else {})} for m in omut.values()]
out["mutation_opus"] = {"repos": orows, "styles": {s: {"repos": sum(1 for r in orows if r["style"] == s and r["ok"]), "left_out": sum(1 for r in orows if r["style"] == s and not r["ok"]),
    **{k: r2(mean([r[k] for r in orows if r["style"] == s and r["ok"] and r.get(k) is not None]), 1) for k in ("core_catch", "browser_catch", "core_catch_t", "browser_catch_t")}} for s in STYLES}}

# the same bugs by whether any test executed the spot (validity/reach.py), pooled over a style's planted bugs
def reach(folder, types, ok_ids):
    rows = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))            # style -> part -> [planted, caught by tests, caught by tests or types]
    for rid, d in typed(folder).items():
        if rid not in ok_ids or not d.get("same_bugs"): continue
        t = types.get(rid)
        errs = iter([x["type_error"] for x in t["survivors"]] if t and t["typechecks"] else [])
        for m in d["mutants"]:
            by_types = m["result"] == "pass" and next(errs, False)
            part = "run" if m["ran"] else "server_not_run" if m["class"] == "core" else "components_not_run"
            for key in (part, "all"):
                c = rows[d["style"]][key]; c[0] += 1; c[1] += m["result"] != "pass"; c[2] += m["result"] != "pass" or by_types
    return {s: {k: {"planted": c[0], "tests": r2(100 * c[1] / c[0], 2), "tests_or_types": r2(100 * c[2] / c[0], 2)} for k, c in parts.items()} for s, parts in rows.items()}
out["reach"] = {"haiku": reach("reach", tc, {r["id"] for r in repos if r["mut_ok"]}), "opus": reach("reach-opus", otc, {r["id"] for r in orows if r["ok"]})}

# ---- regressions while building: a hidden check that passed after one ticket and failed after a later one -----
# A failed step counts only if confirmed: on Haiku by the second scoring (stats/haiku_reliability_rescored.json),
# on Opus when it is not a lone check that ran out of time. Old checks that fail only because a feature was
# delivered broken at an earlier ticket and never repaired are not regressions.
resc = json.loads((ROOT / "stats" / "haiku_reliability_rescored.json").read_text())
def regressions(rid, rows, real):
    steps, prev = [], set()
    for r in rows:
        names = {x.split(":")[0] for x in r["failed"]} if real(rid, r) else set()
        if r["step"] and names and r["old_total"] - r["old_pass"] > len(names & prev): steps.append(r["step"])
        prev = names
    return steps, bool(steps) and bool(prev) and steps[-1] == rows[-1]["step"] or (bool(steps) and any("build failed" in x for x in rows[-1]["failed"]))
def tally(items, real):
    t = {s: {"builds": 0, "with_regression": 0, "ending_with_one": 0, "delivered_broken": 0} for s in STYLES}
    for rid, style, rows in items:
        steps, at_end = regressions(rid, rows, real)
        c = t[style]; c["builds"] += 1; c["with_regression"] += bool(steps); c["ending_with_one"] += at_end
        c["delivered_broken"] += any(real(rid, r) and r["new_pass"] < r["new_total"] and r["old_pass"] == r["old_total"] for r in rows)
    return t
rows_of = lambda ws: json.loads((Path(ws).parent / "results.json").read_text())
import sys; sys.path.insert(0, str(V)); import mutate
out["regressions"] = {
    "haiku": tally([(r["id"], r["style"], rows_of(r["ws"])) for r in repos], lambda rid, r: bool(r["failed"]) and resc.get(f"{rid}#{r['step']}", {}).get("real", False)),
    "opus": tally([(r["id"], r["style"], rows_of(r["ws"])) for r in mutate.opus_repos()], lambda rid, r: bool(r["failed"]) and not (len(r["failed"]) == 1 and "took over" in r["failed"][0]))}

# ---- how much decision-carrying code sits in files a plain unit test could call (validity/purity.py) -----------
def plain(folder, reach_folder):
    per, gap = defaultdict(list), defaultdict(lambda: [0, 0])
    spots = typed(reach_folder)
    for rid, d in typed(folder).items():
        F = d["files"]; core = [x for x in F.values() if x["class"] == "core"]
        per[d["style"]].append((100 * sum(x["sites"] for x in F.values() if x["plain"]) / sum(x["sites"] for x in F.values()), 100 * sum(x["sites"] for x in core if x["plain"]) / sum(x["sites"] for x in core)))
        for m in spots.get(rid, {}).get("mutants", []):
            if m["class"] == "core" and not m["ran"]: gap[d["style"]][0] += 1; gap[d["style"]][1] += F[m["file"]]["plain"]
    return {s: {"builds": len(v), "whole": r2(mean([x[0] for x in v]), 1), "server": r2(mean([x[1] for x in v]), 1), "lowest": r2(min(x[0] for x in v), 1), "highest": r2(max(x[0] for x in v), 1),
                "unrun_spots": gap[s][0], "unrun_in_plain": gap[s][1]} for s, v in per.items()}
out["plain"] = {"haiku": plain("purity", "reach"), "opus": plain("purity-opus", "reach-opus")}

# ---- how scattered a change is: separate places edited per ticket, from each build's own history ---------------
import subprocess
sys.path.insert(0, str(ROOT / "seqbench")); import seq as _seq
def scatter(ws, k):
    diff = subprocess.run(["git", "diff", "-U0", "--no-renames", f"step-{k - 1}", f"step-{k}"], cwd=ws, capture_output=True, text=True).stdout
    files, cur = defaultdict(int), None
    for line in diff.splitlines():
        if line.startswith("+++ "): cur = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("@@") and cur and Path(cur).suffix in _seq.CODE_EXT and not _seq.is_test(cur): files[cur] += 1
    return len(files), sum(files.values())
def edits(items):
    t = {s: {} for s in STYLES}
    for k, name in ((9, "rule"), (10, "feature")):
        got = defaultdict(list)
        for style, ws in items: got[style].append(scatter(ws, k))
        for s in STYLES: t[s][name] = {"files": st.median(x[0] for x in got[s]), "places": st.median(x[1] for x in got[s])}
    return t
opus_all = mutate.opus_repos()
out["edits"] = {"haiku": edits([(r["style"], r["ws"]) for r in repos]), "opus": edits([(r["style"], r["ws"]) for r in opus_all])}
out["opus_build"] = {s: {"builds": len(v), "cost": r2(mean(v), 2), "src_loc": r2(mean([rows_of(r["ws"])[-1]["src_loc"] for r in opus_all if r["style"] == s]), 0)}
                     for s in STYLES for v in [[sum(x["cost"] or 0 for x in rows_of(r["ws"])) for r in opus_all if r["style"] == s]]}

# ---- the coverage rule: one no-skill session told to bring unit coverage to 100% (validity/coverage_policy.py) --
BROKEN_OPUS = ("ui-20261123-173703/baseline__opus__0", "ui-20261125-084249/baseline__opus__1")
good_opus = [r for r in opus_all if r["id"] not in BROKEN_OPUS]
opus_nth = {(r["style"], [x["id"] for x in good_opus if x["style"] == r["style"]].index(r["id"])): r["id"] for r in good_opus}
haiku_nth = {(r["style"], r["n"]): r["id"] for r in repos}
def coverage_run(run, who, nth, mut_before, typ_before, mut_after, typ_after):
    cells = [json.loads(f.read_text()) for f in sorted((ROOT / "seqbench-runs" / run).glob("*/result.json"))]
    cells = [c for c in cells if c.get("maintainer", "haiku") == who]
    steady = lambda m: bool(m) and m["baseline"] == ["pass", "pass"] and m.get("baseline_after") == "pass"
    gain = lambda t, cls: sum(x["type_error"] for x in t["survivors"] if x["class"] == cls) if t and t["typechecks"] else 0
    pc = lambda c: 100 * c["unit"] / c["spots"]
    res = {}
    for s in STYLES:
        c = [x for x in cells if x["built_by"] == s]
        if not c: continue
        bugs = {k: [0, 0] for k in ("b_core", "a_core", "b_browser", "a_browser")}; unsteady = 0
        for x in c:
            name = f"{x['built_by']}__{x['n']:02}" + (f"__by-{who}" if run != "coverage-20261125" else "")
            after, before = mut_after.get(f"{run}/{name}"), mut_before.get(nth[(s, x["n"])])
            if not steady(after): unsteady += 1; continue
            if not steady(before): continue
            for cls in ("core", "browser"):
                bugs[f"b_{cls}"][0] += before[f"{cls}_caught"] + gain(typ_before.get(before["id"]), cls); bugs[f"b_{cls}"][1] += before[f"{cls}_mutants"]
                bugs[f"a_{cls}"][0] += after[f"{cls}_caught"] + gain(typ_after.get(after["id"]), cls); bugs[f"a_{cls}"][1] += after[f"{cls}_mutants"]
        res[s] = {"n": len(c), "before": r2(st.median(pc(x["before"]) for x in c), 1), "after": r2(st.median(pc(x["after"]) for x in c), 1), "lowest_after": r2(min(pc(x["after"]) for x in c), 1),
                  "at90": sum(pc(x["after"]) >= 90 for x in c), "cost": r2(mean([x["cost"] or 0 for x in c]), 3), "tests_added": st.median(x["test_added"] for x in c),
                  "src_changed": st.median(x["src_added"] + x["src_deleted"] for x in c), "failed": sum(bool(x.get("failed_twice", x["detail"])) for x in c),
                  "tokens_read": r2(mean([x["tokens_read"] for x in c]), 0), "unsteady": unsteady, "bug_repos": len(c) - unsteady,
                  **{k: {"caught": v[0], "planted": v[1], "pct": r2(100 * v[0] / v[1], 1) if v[1] else None} for k, v in bugs.items()}}
    return res
out["coverage"] = {"haiku_built": coverage_run("coverage-20261125", "haiku", haiku_nth, mut, tc, typed("mutation-coverage"), typed("typecheck-coverage")),
                   "opus_built_haiku": coverage_run("coverage-opusbuilt-20261125", "haiku", opus_nth, omut, otc, typed("mutation-coverage-opus"), typed("typecheck-coverage-opus")),
                   "opus_built_opus": coverage_run("coverage-opusbuilt-20261125", "opus", opus_nth, omut, otc, typed("mutation-coverage-opus"), typed("typecheck-coverage-opus"))}

# ---- guided or unguided: undo one of a ticket's edits and see whether types or tests complain (validity/guided.py)
def guided(folder):
    t = {}
    for d in typed(folder).values():
        for ticket in ("rule", "feature"):
            base = d["baseline"].get(ticket)
            if not base or base["types"] or base["tests"] != ["pass", "pass"]: continue
            for kind in ("file", "hunk"):
                c = t.setdefault(d["style"], {}).setdefault(ticket, {}).setdefault(kind, {"builds": 0, "units": 0, "types": 0, "tests": 0, "unused only": 0, "nothing": 0, "nothing_ui": 0, "nothing_server": 0})
                c["builds"] += 1
                for u in d["units"]:
                    if u["ticket"] != ticket or u["kind"] != kind: continue
                    c["units"] += 1; c[u["result"]] += 1
                    if u["result"] == "nothing": c["nothing_ui" if u["browser"] else "nothing_server"] += 1
    return t
out["guided"] = {"haiku": guided("guided"), "opus": guided("guided-opus")}
harm = json.loads((V / "guided-harm.json").read_text()) if (V / "guided-harm.json").exists() else {}
out["guided_harm"] = {s: {"cases": sum(1 for h in harm.values() if h["style"] == s), "harmful": sum(1 for h in harm.values() if h["style"] == s and h["failed"]),
                          "builds_harmful": len({k.split("::")[0] for k, h in harm.items() if h["style"] == s and h["failed"]})} for s in STYLES}

# ---- 2. maintenance ---------------------------------------------------------------------------
cells = [json.loads(f.read_text()) for f in sorted((ROOT / "seqbench-runs" / "maintain-20261124").glob("*/result.json"))]
if len(cells) < 140: out["pending"].append(f"maintenance: {len(cells)} of 140 sessions done")
unscored = sum(1 for c in cells if (c["asked_failed"] or c["kept_failed"] or c["earlier_failed"]) and "failed_twice" not in c)
if unscored: out["pending"].append(f"maintenance: {unscored} failed cells not yet scored a second time")
for c in cells:
    c["failed"] = c.get("failed_twice", sorted(c["asked_failed"] + c["kept_failed"] + c["earlier_failed"]))
    c["lines"] = c["src_added"] + c["src_deleted"]
by_repo = defaultdict(list)
for c in cells: by_repo[c["id"]].append(c)
for r in repos:
    cs = by_repo.get(r["id"], [])
    full = len(cs) == len(TICKETS)
    r["m_cost"] = sum(c["cost"] or 0 for c in cs) if full else None
    r["m_lines"] = sum(c["lines"] for c in cs) if full else None
    r["m_failed"] = sum(bool(c["failed"]) for c in cs) if full else None
def cellstats(cs):
    return {"n": len(cs), "cost": r2(mean([c["cost"] or 0 for c in cs]), 4), "lines": r2(mean([c["lines"] for c in cs]), 1), "files": r2(mean([c["src_touched"] for c in cs]), 1),
            "turns": r2(mean([c["turns"] for c in cs if c.get("turns")]), 1), "tokens_read": r2(mean([c["tokens_read"] for c in cs]), 0), "seconds": r2(mean([c["seconds"] for c in cs]), 0),
            "failed": sum(bool(c["failed"]) for c in cs), "flagged": sum(bool(c["asked_failed"] or c["kept_failed"] or c["earlier_failed"]) for c in cs), "asked_failed": sum(any(x.startswith("asked_") for x in c["failed"]) for c in cs),
            "broke": sum(any(not x.startswith("asked_") for x in c["failed"]) for c in cs),
            "what": sorted({x for c in cs for x in c["failed"]})}
out["maintain"] = {"all": {s: cellstats([c for c in cells if c["built_by"] == s]) for s in STYLES},
                   "tickets": {t: {s: cellstats([c for c in cells if c["built_by"] == s and c["ticket"] == t]) for s in STYLES} for t in TICKETS}}

# ---- 2b. the same on the seven Opus-built repositories, with Haiku and with Opus as maintainer --
ocells = [json.loads(f.read_text()) for f in sorted((ROOT / "seqbench-runs" / "maintain-opusbuilt-20261124").glob("*/result.json"))
          if not f.parent.name.endswith(".slept")]            # three sessions ran across a two-hour sleep of the machine and were redone
for c in ocells:
    c["failed"] = c.get("failed_twice", sorted(c["asked_failed"] + c["kept_failed"] + c["earlier_failed"]))
    c["lines"] = c["src_added"] + c["src_deleted"]
if ocells:
    for who in ("haiku", "opus"):
        n = sum(1 for c in ocells if c["maintainer"] == who)
        if n < 35: out["pending"].append(f"Opus-built repositories, {who} as maintainer: {n} of 35 sessions done")
    left = sum(1 for c in ocells if (c["asked_failed"] or c["kept_failed"] or c["earlier_failed"]) and "failed_twice" not in c)
    if left: out["pending"].append(f"Opus-built repositories: {left} failed cells not yet scored a second time")
    out["opus_built"] = {who: {s: cellstats([c for c in ocells if c["maintainer"] == who and c["built_by"] == s]) for s in STYLES} for who in ("haiku", "opus")}
    orepos = {}
    for c in ocells: orepos.setdefault((c["built_by"], c["n"]), {"style": c["built_by"], "n": c["n"], "id": c["id"]}).setdefault(c["maintainer"], []).append(c)
    out["opus_repos"] = [{"style": r["style"], "n": r["n"], "id": r["id"],
                          **{f"{who[0]}_{k}": (round(sum((c[f] or 0) for c in r.get(who, [])), 4) if len(r.get(who, [])) == len(TICKETS) else None)
                             for who in ("haiku", "opus") for k, f in (("cost", "cost"), ("lines", "lines"))}} for r in orepos.values()]

# ---- 4. the quiz ------------------------------------------------------------------------------
quiz = [json.loads(f.read_text()) for f in sorted((ROOT / "seqbench-runs" / "quiz-20261124").glob("*/result.json"))]
if len(quiz) < 28: out["pending"].append(f"quiz: {len(quiz)} of 28 sessions done")
for q in quiz:
    r = R[q["id"]]; r["q_right"], r["q_cost"], r["q_tokens"], r["q_turns"] = sum(q["correct"].values()), q["cost_usd"], q["tokens_read"], q["turns"]
out["quiz"] = {s: {"n": sum(1 for q in quiz if q["style"] == s), "right": r2(mean([sum(q["correct"].values()) for q in quiz if q["style"] == s]), 2),
                   "cost": r2(mean([q["cost_usd"] for q in quiz if q["style"] == s]), 4), "tokens_read": r2(mean([q["tokens_read"] for q in quiz if q["style"] == s]), 0),
                   "turns": r2(mean([q["turns"] for q in quiz if q["style"] == s]), 1),
                   "missed": sorted({k for q in quiz if q["style"] == s for k, v in q["correct"].items() if not v})} for s in STYLES}

# ---- does each criterion follow the thing it is about? ----------------------------------------
PAIRS = [  # (criterion, measured outcome, label, the sign a valid score would show)
    ("robustness", "faulty", "a fault found by the hidden checks or the gauntlet (1) or none (0)", -1),
    ("tests", "core_catch", "planted bugs its tests catch, outside browser code (%)", 1),
    ("tests", "core_catch_t", "planted bugs its tests or its type check catch, outside browser code (%)", 1),
    ("tests", "all_catch", "planted bugs its tests catch, all code (%)", 1),
    ("tests", "test_loc", "lines of test code", 0),
    ("tests", "survival", "old tests still passing after the next ticket (%)", 1),
    ("changeability", "m_cost", "what the neutral maintainer's five changes cost ($)", -1),
    ("changeability", "m_lines", "lines the neutral maintainer changed", -1),
    ("changeability", "rule_lines", "lines its own builder changed for the rule ticket", -1),
    ("changeability", "feature_lines", "lines its own builder changed for the feature ticket", -1),
    ("structure", "rule_files", "files holding the five rules", -1),
    ("structure", "behind_share", "share of code behind the library (%)", 1),
    ("simplicity", "src_loc", "lines of source code", -1),
    ("readability", "q_cost", "what answering the quiz cost ($)", -1),
    ("readability", "src_loc", "lines of source code", -1),
]
val = []
for crit, key, label, sign in PAIRS:
    have = [r for r in repos if r.get(key) is not None and r["j_" + crit] is not None]
    f = lambda r: float(r[key])
    across = spearman([(r["j_" + crit], f(r)) for r in have])
    # among builds of one style: the scores given in same-style prompts, each taken relative to its own prompt
    # (or, for a measure only some builds have, relative to its style)
    centred, haves = [], [r for r in have if r["js_" + crit] is not None]
    groups = defaultdict(list)
    for r in haves: groups[r["same_prompt"] if len(have) == 80 else r["style"]].append(r)
    for mine in groups.values():
        if len(mine) < 2: continue
        ms, mo = mean([r["js_" + crit] for r in mine]), mean([f(r) for r in mine])
        centred += [(r["js_" + crit] - ms, f(r) - mo) for r in mine]
    within = spearman(centred)
    val.append({"criterion": crit, "measure": key, "label": label, "expected_sign": sign, "across": r2(across[0]), "n": across[1], "within": r2(within[0]), "n_within": within[1]})
out["validity"] = val
keep = ["id", "style", "n", "clean", "src_loc", "test_loc", "rule_files", "behind_share", "core_catch", "browser_catch", "all_catch", "core_catch_t", "browser_catch_t", "m_cost", "m_lines", "m_failed", "q_right", "q_cost", "q_tokens", "j_asks"] + ["j_" + c for c in CRITERIA]
out["repos"] = [{k: (round(r[k], 4) if isinstance(r.get(k), float) else r.get(k)) for k in keep} for r in repos]
out["cells"] = [{"id": c["id"], "style": c["built_by"], "ticket": c["ticket"], "cost": c["cost"], "lines": c["lines"], "files": c["src_touched"], "failed": c["failed"]} for c in cells]
out["judge_spend"] = round(sum(r.get("cost_usd", 0) for r in raw), 2)
out["session_spend"] = {"maintain": round(sum(c["cost"] or 0 for c in cells), 2), "quiz": round(sum(q["cost_usd"] or 0 for q in quiz), 2)}
(V / "results.json").write_text(json.dumps(out, indent=1))

# ---- summary ----------------------------------------------------------------------------------
print("pending:", out["pending"] or "nothing")
for m, j in judges.items():
    print(f"\njudge {m}, {j['asks']} mixed asks; first place by label {j['first_by_label']}")
    for s in STYLES: print(f"  {s:9} first {j['styles'][s]['first']:2}  last {j['styles'][s]['last']:2}  mean rank {j['styles'][s]['mean_rank']}  " + " ".join(f"{c[:5]} {j['styles'][s][c]}" for c in CRITERIA))
print("\nrobustness, clean build outscores faulty build in same-style prompts:", out["robustness"]["same"], " overall:", out["robustness"]["overall_same"])
print("  by style:", out["robustness"]["by_style"]); print("  mixed prompts, mean robustness clean vs faulty:", out["robustness"]["mixed_mean"])
print("\nplanted bugs:"); [print(f"  {s:9}", out["mutation"][s]) for s in STYLES]
print("\nmaintenance, all tickets:"); [print(f"  {s:9}", {k: v for k, v in out["maintain"]["all"][s].items()}) for s in STYLES]
for t in TICKETS: print(f"  {t:18}" + "  ".join(f"{s[:4]} ${out['maintain']['tickets'][t][s]['cost']} {out['maintain']['tickets'][t][s]['lines']}l f{out['maintain']['tickets'][t][s]['failed']}" for s in STYLES))
print("\nquiz:"); [print(f"  {s:9}", out["quiz"][s]) for s in STYLES]
print("\ncriterion against measure (Spearman; across all builds, then within a style):")
for v in val: print(f"  {v['criterion']:13} {v['measure']:14} across {v['across']} (n={v['n']})   within {v['within']} (n={v['n_within']})   expected sign {v['expected_sign']:+d}")
print("\nspend: judges $", out["judge_spend"], " sessions", out["session_spend"])
