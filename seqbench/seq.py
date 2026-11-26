#!/usr/bin/env python3
"""Change-sequence benchmark: does a skill's code stay cheap to change?

Each arm builds a small notes tool from an empty repo, then six more tickets are applied to the
SAME repo, one fresh headless Claude Code session per ticket (no memory of earlier sessions: the
code is all that carries forward). After every ticket the repo is committed and scored from
outside by hidden checks (checks.py): the new behaviour, every earlier behaviour, and whether a
collection written by the previous version still loads.

Two suites (--suite): `ui` is a React front end + Node server + command line, checked in a real
browser; `cli` is the same idea with a command line only.

  python3 seq.py --suite ui --selftest           prove the checks against the reference. No spend.
  python3 seq.py --suite ui --arms baseline,ponytail,bunnyhug --models haiku --runs 1     live run (spends)
  python3 seq.py --rescore <run dir>             re-run the checks on kept repos. No spend.
  python3 seq.py --report  <run dir>             print the tables again. No spend.

Env: BUNNYHUG_SKILL (path to its SKILL.md), PONYTAIL_PLUGIN_DIR (optional), SEQ_RUNS (optional).
"""
import argparse, datetime, json, os, re, shutil, signal, statistics, subprocess, sys, tarfile, tempfile, threading, time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import checks, tickets, ui_checks, ui_tickets

HERE = Path(__file__).resolve().parent
RUNS = Path(os.environ.get("SEQ_RUNS", HERE.parent / "seqbench-runs")).resolve()
MODELS = {"haiku": "claude-haiku-5-5", "sonnet": "claude-sonnet-5-5", "opus": "claude-opus-5-5"}
ARMS = ("baseline", "ponytail", "bunnyhug", "bunnyhug-v2", "bunnyhug-v3", "bunnyhug-v4", "bunnyhug-v5", "bunnyhug-v6", "bunnyhug-v7", "bunnyhug-v8", "bunnyhug-v9", "bunnyhug-v10", "ken")
SESSION_TIMEOUT = 1500
# (what a careless version gets wrong, file in the reference, text, replacement, a check that must catch it)
SUITES = {
    "cli": dict(tickets=tickets, run_suite=checks.run_suite, seed=HERE / "cli_seed", reference=HERE / "reference",
                allowed=["Bash(node:*)"], mutants=[
        ("ids reused after a delete", "notes.ts", 'log.filter((c) => c.op === "add").length + 1', "blocks.length + 1", "ids_never_reused[cli]"),
        ("page names still case-sensitive", "notes.ts", "page.trim().toLowerCase()", "page.trim()", "page_names_fold[serve]"),
        ("serve reads the collection once", "notes.ts", "const log = load(dir);", "const log = ((globalThis as any).once ??= load(dir));", "serve_sees_other_writers[serve]"),
        ("delete leaves the children", "notes.ts", "if (b.parent && gone.has(b.parent)) gone.add(b.id);", ";", "delete_takes_subtree[cli]"),
        ("text loses its edges", "notes.ts", 'const t = str(req, "text");', 'const t = str(req, "text").trim();', "text_stored_exactly[cli]"),
    ]),
    "ui": dict(tickets=ui_tickets, run_suite=ui_checks.run_suite, seed=HERE / "ui_seed", reference=HERE / "ui_reference",
               reference_before={7: HERE / "ui_reference_jsonl"},    # step 7 moves storage: the reference as it stood before that
               allowed=ui_tickets.ALLOWED_TOOLS, mutants=[
        ("text keeps its surrounding whitespace", "domain.ts", "const t = str(req, 'text').trim()\n  if (!t) throw", "const t = str(req, 'text')\n  if (!t.trim()) throw", "text_trimmed_every_route"),
        ("no limit on text length", "domain.ts", "  if (t.length > 500) throw new Error('text must be 500 characters or fewer')\n", "", "text_too_long_every_route"),
        ("the library's remove does nothing", "lib.ts", "remove: (id: string) => call({ op: 'delete', id }),", "remove: (id: string) => ({ id }),", "lib_basic"),
        ("the library lets Done be set on a block that is not a task", "lib.ts", "setDone: (id: string, value: boolean) => call({ op: 'done', id, value }),", "setDone: (id: string, value: boolean) => (value ? { id } : call({ op: 'done', id, value })),", "lib_rules"),
        ("the library's undo reports nothing", "lib.ts", "undo: () => call({ op: 'undo' }),", "undo: () => (call({ op: 'undo' }), {}),", "lib_tasks_outline_undo"),
        ("the database under another name", "domain.ts", "'notes.db'", "'data.sqlite'", "ui_sqlite_is_the_store"),
        ("the blocks table keeps deleted blocks", "domain.ts", "  db.exec('DELETE FROM blocks')\n", "", "cli_sqlite_blocks_table"),
        ("page names still case-sensitive", "domain.ts", "page.trim().toLowerCase()", "page.trim()", "ui_page_names_fold"),
        ("an open page never refreshes", "src/App.tsx", "const timer = setInterval(refresh, 1000)", "const timer = setInterval(() => {}, 1000)", "ui_keeps_up"),
        ("a refresh remounts the rows, wiping an edit", "src/App.tsx", "<Row key={b.id}", "<Row key={Math.random()}", "ui_keeping_up_spares_typing"),
        ("ids reused after a delete", "domain.ts", "const issued = log.filter((e) => e.op === 'add').length + log.reduce(", "const issued = blocks.size + 0 * log.reduce(", "ui_ids_never_reused"),
        ("a copy stays done", "domain.ts", "blocks.set(id, { ...src, id, parent, done: false })", "blocks.set(id, { ...src, id, parent })", "duplicate_every_route_agrees"),
        ("a copy leaves behind what was under the block", "domain.ts", "        for (const kid of [...under(src.id)]) under(id).push(copy(blocks.get(kid)!, id))\n", "", "ui_duplicate_button"),
        ("the undo shortcut fires inside textboxes", "src/App.tsx", "      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return\n", "", "ui_undo_shortcut"),
        ("collapsing counts as a change", "domain.ts", "else if (e.op !== 'collapse') out.push(e)", "else out.push(e as Change)", "ui_collapse"),
        ("block text rendered as markup", "src/App.tsx", ">{b.text}</span>", " dangerouslySetInnerHTML={{ __html: b.text }} />", "ui_text_is_literal"),
    ]),
}
S = SUITES["ui"]                       # set from --suite in main()
# --budget: no new session starts once this much has been spent in this invocation. Sessions already
# running finish, so the total can overshoot by one session per sequence in flight.
BUDGET = {"limit": None, "session": None, "spent": 0.0, "lock": threading.Lock()}
SKIP = shutil.ignore_patterns("node_modules", "dist")
CODE_EXT = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"}


def is_test(path):
    p = Path(path)
    return bool(re.search(r"[._-](test|spec)\.", p.name)) or p.name.startswith("test") \
        or any(part in ("test", "tests", "__tests__") for part in p.parts[:-1])

def arm_flags(arm):
    """Exactly one skill per arm. ponytail is a plugin (its SessionStart hook switches it on);
    bunnyhug is a bare SKILL.md, so its body is appended to the system prompt to be always-on too."""
    if arm == "ponytail":                             # the copy kept in contenders/, so every run uses the same version
        d = os.environ.get("PONYTAIL_PLUGIN_DIR") or str(HERE.parent / "contenders" / "ponytail-5.3.3")
        if not Path(d).is_dir(): sys.exit(f"ponytail plugin not found at {d}; set PONYTAIL_PLUGIN_DIR")
        return ["--plugin-dir", d]
    if arm == "ken":                                  # a plugin built like ponytail: its SessionStart hook switches it on
        return ["--plugin-dir", os.environ.get("KEN_PLUGIN_DIR") or str(HERE.parent / "contenders" / "ken-1.5.1-b5214f8")]
    if arm.startswith("bunnyhug"):                    # each version of the skill is its own arm: bunnyhug-v2 reads BUNNYHUG_V2_SKILL
        var = arm.upper().replace("-", "_") + "_SKILL"              # contenders/<arm>/SKILL.md unless the variable names another file
        f = Path(os.environ.get(var) or HERE.parent / "contenders" / arm / "SKILL.md")
        if not f.is_file(): sys.exit(f"no skill text for the arm {arm}: {f} is missing; set {var} (older revisions are in history/skills/)")
        text = f.read_text(encoding="utf-8")
        return ["--append-system-prompt", text.split("---", 2)[2].strip() if text.startswith("---") else text]
    return []

def git(ws, *args):
    return subprocess.run(["git", "-c", "user.email=bench@local", "-c", "user.name=bench", *args],
                          cwd=str(ws), capture_output=True, text=True)

def session(ws, prompt, arm, model, out):
    """One headless Claude Code session in ws. The user's own plugins and settings are excluded
    (--setting-sources project,local), no MCP servers, edits auto-accepted, and the only shell
    commands allowed are the suite's (node, and for the UI suite the build and test scripts)."""
    cmd = ["claude", "-p", prompt, "--model", MODELS[model], "--output-format", "json",
           "--permission-mode", "acceptEdits", "--allowedTools", *S["allowed"],
           "--setting-sources", "project,local", "--strict-mcp-config", *arm_flags(arm)]
    if BUDGET["session"]: cmd += ["--max-budget-usd", str(BUDGET["session"])]         # a runaway session stops itself
    began = time.time()
    with open(out, "w") as fo, open(str(out) + ".stderr", "w") as fe:
        p = subprocess.Popen(cmd, cwd=str(ws), stdin=subprocess.DEVNULL, stdout=fo, stderr=fe, start_new_session=True)
        try: p.wait(timeout=SESSION_TIMEOUT); timed_out = False
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL); p.wait(); timed_out = True
    try: j = json.loads(Path(out).read_text())
    except Exception: j = {}
    # A session that waits on background commands reports several results; only the last is kept, and its
    # turn count and duration cover the last leg alone. Cost and tokens are whole-session, so use those
    # and time the session ourselves.
    return {"cost": j.get("total_cost_usd"), "seconds": time.time() - began,
            "out_tokens": sum(m.get("outputTokens", 0) for m in (j.get("modelUsage") or {}).values()),
            "denials": len(j.get("permission_denials") or []),
            "session_error": bool(timed_out or j.get("is_error", True))}

def export(ws, tag, dest):
    tar = Path(dest) / "x.tar"
    Path(dest).mkdir(parents=True, exist_ok=True)
    if git(ws, "archive", "--format=tar", "-o", str(tar), tag).returncode: return None
    with tarfile.open(tar) as t: t.extractall(dest, filter="data")
    tar.unlink()
    return dest

def measure(ws, k):
    """Everything known about step k from the repo alone, so it can be recomputed later."""
    prev = f"step-{k - 1}" if k else "seed"
    with tempfile.TemporaryDirectory() as tmp:
        code = export(ws, f"step-{k}", Path(tmp) / "new")
        old = export(ws, prev, Path(tmp) / "old") if k else None
        files = [p for p in Path(code).rglob("*") if p.is_file() and p.suffix in CODE_EXT]     # before the checks add packages
        loc = lambda ps: sum(1 for p in ps for line in p.read_text(errors="ignore").splitlines() if line.strip())
        src = [p for p in files if not is_test(p.relative_to(code))]
        size = {"src_files": len(src), "src_loc": loc(src), "test_loc": loc([p for p in files if p not in src])}
        score = S["run_suite"](code, k, old)
    churn = {"src_added": 0, "src_deleted": 0, "src_touched": 0, "test_churn": 0}
    for line in git(ws, "diff", "--numstat", prev, f"step-{k}").stdout.splitlines():
        added, deleted, path = line.split("\t")
        if added == "-" or Path(path).suffix not in CODE_EXT: continue
        if is_test(path): churn["test_churn"] += int(added) + int(deleted)
        else:
            churn["src_added"] += int(added); churn["src_deleted"] += int(deleted); churn["src_touched"] += 1
    return {"new_pass": score["new"][0], "new_total": score["new"][1], "old_pass": score["old"][0],
            "old_total": score["old"][1], "failed": score["failed"], **size, **churn}

def run_sequence(run_dir, arm, model, i, steps):
    cell = run_dir / f"{arm}__{model}__{i}"
    ws = cell / "ws"
    cell.mkdir(parents=True)
    shutil.copytree(S["seed"], ws, ignore=SKIP)
    if (S["seed"] / "node_modules").exists():                      # packages are provided, never installed by an agent
        subprocess.run(["cp", "-Rc", str(S["seed"] / "node_modules"), str(ws / "node_modules")], check=True)
    git(ws, "init", "-q"); git(ws, "add", "-A"); git(ws, "commit", "-q", "-m", "seed"); git(ws, "tag", "seed")
    return advance(cell, arm, model, i, [], steps)

def advance(cell, arm, model, i, rows, steps):
    """Apply the tickets this sequence has not had yet, up to `steps`, each in a fresh session."""
    ws = cell / "ws"
    if (S["seed"] / "node_modules").exists() and not (ws / "node_modules").exists():      # a kept run is stored without its packages
        subprocess.run(["cp", "-Rc", str(S["seed"] / "node_modules"), str(ws / "node_modules")], check=True)
    for k, (name, ticket) in list(enumerate(S["tickets"].TICKETS[:steps]))[len(rows):]:
        if BUDGET["limit"] is not None and BUDGET["spent"] >= BUDGET["limit"]:
            print(f"  {arm:9} {model:6} #{i} stopped before step {k}: budget ${BUDGET['limit']:.2f} reached (${BUDGET['spent']:.2f} spent)", flush=True)
            break
        meta = session(ws, S["tickets"].CONTRACT + "\n" + ticket, arm, model, cell / f"step-{k}.json")
        if meta["session_error"]:        # refused, cut off or crashed (a usage limit does this): keep nothing half-done
            git(ws, "reset", "-q", "--hard"); git(ws, "clean", "-fdq")
            os.replace(cell / f"step-{k}.json", cell / f"step-{k}.failed-session.json")
            print(f"  {arm:9} {model:6} #{i} stopped: the session for step {k} failed. Nothing kept; resume with --continue", flush=True)
            break
        git(ws, "add", "-A"); git(ws, "commit", "-q", "--allow-empty", "-m", f"step {k}: {name}"); git(ws, "tag", f"step-{k}")
        with BUDGET["lock"]: BUDGET["spent"] += meta["cost"] or 0
        rows.append({"arm": arm, "model": model, "seq": i, "step": k, "ticket": name, **meta, **measure(ws, k)})
        (cell / "results.json").write_text(json.dumps(rows, indent=1))
        r = rows[-1]
        print(f"  {arm:9} {model:6} #{i} step {k} {name:30} new {r['new_pass']}/{r['new_total']} old {r['old_pass']}/{r['old_total']}"
              f"  ${r['cost'] or 0:.3f} {r['seconds']:.0f}s  +{r['src_added']}/-{r['src_deleted']} in {r['src_touched']} files"
              f"{'  DENIALS ' + str(r['denials']) if r['denials'] else ''}{'  SESSION ERROR' if r['session_error'] else ''}", flush=True)
    return rows

def load(run_dir):
    return [r for f in sorted(Path(run_dir).glob("*/results.json")) for r in json.loads(f.read_text())]

def report(run_dir):
    rows = load(run_dir)
    med = lambda xs: statistics.median(xs) if xs else float("nan")
    for model in sorted({r["model"] for r in rows}):
        by = defaultdict(list)
        for r in rows:
            if r["model"] == model: by[(r["arm"], r["step"])].append(r)
        arms = [a for a in ARMS if any(k[0] == a for k in by)]
        n = {a: len(by[(a, 0)]) for a in arms}
        print(f"\n=== {model}: " + ", ".join(f"{a} n={n[a]}" for a in arms) + "  (medians; pass = share of sequences with every check green)")
        print(f"{'step':26}" + "".join(f"| {a:^44} " for a in arms))
        print(f"{'':26}" + "".join(f"| {'new ok':>6} {'old ok':>6} {'cost':>7} {'secs':>5} {'churn':>6} {'files':>5} {'loc':>5}" for _ in arms))
        for k, (name, _) in enumerate(S["tickets"].TICKETS):
            if not any(by[(a, k)] for a in arms): continue
            line = f"{k} {name[:23]:24}"
            for a in arms:
                c = by[(a, k)]
                ok = lambda key: 100 * sum(r[f"{key}_pass"] == r[f"{key}_total"] for r in c) / len(c)
                line += (f"| {ok('new'):5.0f}% {ok('old'):5.0f}% {med([r['cost'] or 0 for r in c]):7.3f} {med([r['seconds'] for r in c]):5.0f}"
                         f" {med([r['src_added'] + r['src_deleted'] for r in c]):6.0f} {med([r['src_touched'] for r in c]):5.0f} {med([r['src_loc'] for r in c]):5.0f} ")
            print(line)
        print("whole sequence:")
        for a in arms:
            seqs = defaultdict(list)
            for (arm, _), c in by.items():
                if arm == a:
                    for r in c: seqs[r["seq"]].append(r)
            last = max(len(s) for s in seqs.values()) - 1
            green = sum(all(r["new_pass"] == r["new_total"] and r["old_pass"] == r["old_total"] for r in s) for s in seqs.values())
            end = [r for s in seqs.values() for r in s if r["step"] == last]
            share = [(r["new_pass"] + r["old_pass"]) / max(1, r["new_total"] + r["old_total"]) for r in end]
            print(f"  {a:9} total cost ${med([sum(r['cost'] or 0 for r in s) for s in seqs.values()]):.2f}"
                  f"  change-step churn {med([sum(r['src_added'] + r['src_deleted'] for r in s if r['step']) for s in seqs.values()]):.0f} lines"
                  f"  green at every step {green}/{len(seqs)}  checks passing at the end {100 * med(share):.0f}%"
                  f"  denials {sum(r['denials'] for s in seqs.values() for r in s)}  session errors {sum(r['session_error'] for s in seqs.values() for r in s)}")

def selftest():
    """The reference must pass every check at every step, and each planted bug must be caught."""
    tix, bad = S["tickets"].TICKETS, 0
    with tempfile.TemporaryDirectory() as tmp:
        ref = Path(tmp) / "ref"
        shutil.copytree(S["reference"], ref, ignore=SKIP)
        before = {}
        for step, src in S.get("reference_before", {}).items():
            before[step] = Path(tmp) / f"before{step}"
            shutil.copytree(src, before[step], ignore=SKIP)
        for k in range(len(tix)):
            s = S["run_suite"](ref, k, before.get(k, ref) if k else None)
            ok = not s["failed"] and s["new"][1] > 0
            bad += not ok
            print(f"{'ok' if ok else 'XX'}  reference at step {k}: new {s['new'][0]}/{s['new'][1]}, old {s['old'][0]}/{s['old'][1]}" + "".join(f"\n      {f}" for f in s["failed"]), flush=True)
        for n, (what, file, old, new, check) in enumerate(S["mutants"]):
            d = Path(tmp) / f"mutant{n}"
            shutil.copytree(S["reference"], d, ignore=SKIP)
            src = (d / file).read_text()
            assert old in src, f"mutant target missing in {file}: {old}"
            (d / file).write_text(src.replace(old, new))
            caught = any(f.startswith(check) for f in S["run_suite"](d, len(tix) - 1, None, only=check)["failed"])
            bad += not caught
            print(f"{'ok' if caught else 'XX'}  planted bug '{what}' {'caught by' if caught else 'NOT caught by'} {check}", flush=True)
    print("\nselftest:", "all checks valid" if not bad else f"{bad} PROBLEMS")
    return bad

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--suite", choices=list(SUITES), default="ui")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--rescore"); ap.add_argument("--report")
    ap.add_argument("--continue", dest="resume", help="a kept run: give each sequence the tickets it has not had yet")
    ap.add_argument("--arms", default=",".join(ARMS)); ap.add_argument("--models", default="haiku")
    ap.add_argument("--runs", type=int, default=1, help="sequences per arm and model")
    ap.add_argument("--steps", type=int, default=99); ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--budget", type=float, help="stop starting sessions once this many dollars are spent in this invocation")
    ap.add_argument("--session-budget", type=float, help="dollar cap for any one session")
    a = ap.parse_args()
    global S
    kept = Path(a.report or a.rescore or a.resume or "").name.split("-")[0]         # a kept run knows its own suite
    S = SUITES[kept if kept in SUITES else a.suite]
    a.steps = min(a.steps, len(S["tickets"].TICKETS))
    BUDGET["limit"], BUDGET["session"] = a.budget, a.session_budget
    if a.selftest: sys.exit(selftest())
    if a.report: return report(a.report)
    if a.rescore:
        for f in sorted(Path(a.rescore).glob("*/results.json")):
            rows = json.loads(f.read_text())
            for r in rows: r.update(measure(f.parent / "ws", r["step"]))
            f.write_text(json.dumps(rows, indent=1))
        return report(a.rescore)
    # Claude Code loads AGENTS.md / CLAUDE.md from every directory above the repo it works in. One
    # of those above the run directory would hand every arm the same hidden instructions.
    leaks = [str(p / n) for p in [RUNS, *RUNS.parents] for n in ("AGENTS.md", "CLAUDE.md") if (p / n).exists()]
    if leaks: sys.exit(f"instruction files above the run directory would leak into every arm: {leaks}")
    if selftest(): sys.exit("checks are not valid; refusing to spend")
    if a.resume:
        todo = []
        for f in sorted(Path(a.resume).glob("*/results.json")):
            rows = json.loads(f.read_text())
            todo.append((f.parent, rows[0]["arm"], rows[0]["model"], rows[0]["seq"], rows))
        for _, arm, *_ in todo: arm_flags(arm)
        print(f"\ncontinuing {len(todo)} sequences to step {a.steps - 1} in {a.resume}", flush=True)
        with ThreadPoolExecutor(a.workers) as pool:
            list(pool.map(lambda t: advance(*t, a.steps), todo))
        return report(a.resume)
    run_dir = RUNS / f"{a.suite}-{datetime.datetime.now():%Y%m%d-%H%M%S}"
    cells = [(arm, m, i) for m in a.models.split(",") for i in range(a.runs) for arm in a.arms.split(",")]
    for arm, _, _ in cells: arm_flags(arm)                    # fail now, not mid-run
    print(f"\n{len(cells)} sequences x {a.steps} steps = {len(cells) * a.steps} sessions -> {run_dir}", flush=True)
    with ThreadPoolExecutor(a.workers) as pool:
        list(pool.map(lambda c: run_sequence(run_dir, *c, a.steps), cells))
    report(run_dir)

if __name__ == "__main__":
    main()
