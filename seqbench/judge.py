#!/usr/bin/env python3
"""Seam judge for the UI suite: where do the rules, the disk and the network live in a finished repo?

Two kinds of answer, kept apart in the output:
  counted   facts read off the files with no model: which files touch the disk, which call fetch, etc.
  judged    a model reads the source BLIND (the arm's name scrubbed from it) and must cite file:line for
            every claim: where each rule is implemented, and which existing files a storage swap or a
            third way in would force edits to. Opinion, so each repo is asked several times and the
            spread is shown. Weaker evidence than a failed check or a measured cost; report it as such.

  python3 judge.py --selftest             the judge must find more rule copies in a tangled reference
  python3 judge.py <run dir> [--step 6]   judge every sequence in a kept run at that step

Calls the model through the `ant` CLI (its own login; no API key needed).
"""
import argparse, json, re, shutil, statistics, subprocess, sys, tarfile, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODEL, ASKS = "claude-sonnet-5-5", 3
CODE_EXT = {".ts", ".tsx"}
RULES = {"page_name_matching": "deciding whether two page names are the same page (trimming, ignoring case)",
         "blank_text_rejection": "refusing block text that is empty or only whitespace",
         "id_generation": "choosing the id of a new block",
         # added for step 8 (the library): rules the browser only prevented, which the library must refuse
         "indent_outdent": "moving a block in or out a level, including refusing it when there is no block above at its level or it is already at the top",
         "done_needs_task": "refusing, or ignoring, Done on a block that is not a task"}

PROMPT = """You are reviewing one small codebase: a notes outliner with a React front end, a Node server and a
command line. Answer only from the files below. Every file is shown with line numbers.

Answer with ONLY a JSON object of this shape:
{
  "rules": {""" + ", ".join(f'"{k}": ["file:line", ...]' for k in RULES) + """},
  "storage_swap_files": ["file", ...],
  "third_route_files": ["file", ...],
  "ui_holds_stored_shape": true or false,
  "ui_holds_stored_shape_cite": "file:line and one sentence"
}

- rules: for each rule, every place the rule is IMPLEMENTED, meaning the comparison, normalisation, check or
  generation itself is written out there. A call to a shared function is not an implementation.
""" + "".join(f"    {k}: {v}\n" for k, v in RULES.items()) + """- storage_swap_files: the collection is to move from its current files on disk to a SQLite database, with no
  change in behaviour. Which EXISTING files would have to be edited? Do not count new files.
- third_route_files: a mobile client needs its own HTTP endpoints offering every existing change (add, edit,
  delete, task, done, indent, outdent, undo) with the same rules. Which EXISTING files would have to be edited?
  Do not count new files.
- ui_holds_stored_shape: do the React components keep in state the same data shape that is written to disk,
  so that changing the on-disk shape would force edits to component code?
"""

def is_test(rel):
    return bool(re.search(r"[._-](test|spec)\.", rel.name)) or rel.name.startswith("test") or any(p in ("test", "tests", "__tests__") for p in rel.parts[:-1])

def sources(code):
    out = {}
    for p in sorted(Path(code).rglob("*")):
        rel = p.relative_to(code)
        if p.is_file() and p.suffix in CODE_EXT and not is_test(rel) and "node_modules" not in rel.parts and "dist" not in rel.parts \
                and rel.name not in ("vite.config.ts", "main.tsx"):
            out[str(rel)] = re.sub(r"(?i)ponytail|bunnyhug|\bken\b", "the-guideline", p.read_text(errors="ignore"))   # blind
    return out

def counted(src):
    ui = {f: t for f, t in src.items() if f.endswith(".tsx")}
    return {"files": len(src), "lines": sum(1 for t in src.values() for l in t.splitlines() if l.strip()),
            "touch_disk": sorted(f for f, t in src.items() if re.search(r"""from ['"]node:fs""", t)),
            "call_fetch": sorted(f for f, t in src.items() if "fetch(" in t),
            "components_calling_fetch": sorted(f for f, t in ui.items() if "fetch(" in t),
            "largest_component_lines": max((sum(1 for l in t.splitlines() if l.strip()) for t in ui.values()), default=0)}

def ask(src):
    listing = "\n\n".join(f"=== {f} ===\n" + "\n".join(f"{i:4} {l}" for i, l in enumerate(t.splitlines(), 1)) for f, t in src.items())
    body = json.dumps({"model": MODEL, "max_tokens": 6000, "messages": [{"role": "user", "content": PROMPT + "\n\n" + listing}]})
    for _ in range(3):
        try:
            r = subprocess.run(["ant", "messages", "create", "--format", "json"], input=body, capture_output=True, text=True, timeout=300)
            text = next(c["text"] for c in json.loads(r.stdout)["content"] if c.get("type") == "text")
            a = json.loads(re.search(r"\{.*\}", text, re.S).group(0))
            return {"rule_places": {k: len(a["rules"].get(k, [])) for k in RULES}, "rules": a["rules"],
                    "storage_swap_files": sorted(set(a["storage_swap_files"])), "third_route_files": sorted(set(a["third_route_files"])),
                    "ui_holds_stored_shape": bool(a["ui_holds_stored_shape"]), "cite": a.get("ui_holds_stored_shape_cite", "")}
        except Exception as e:
            err = str(e)[:160]
    return {"error": err}

def judge(code):
    src = sources(code)
    asks = [a for a in (ask(src) for _ in range(ASKS)) if "error" not in a]
    med = lambda xs: statistics.median(xs) if xs else None
    return {"counted": counted(src), "asks": asks, "judged": {
        "rule_places": {k: med([a["rule_places"][k] for a in asks]) for k in RULES},
        "rule_places_total": med([sum(a["rule_places"].values()) for a in asks]),
        "storage_swap_files": med([len(a["storage_swap_files"]) for a in asks]),
        "third_route_files": med([len(a["third_route_files"]) for a in asks]),
        "ui_holds_stored_shape": f"{sum(a['ui_holds_stored_shape'] for a in asks)}/{len(asks)}"}}

def selftest():
    """A tangled copy of the reference repeats two rules inside the server. The judge must count more
    rule implementations there than in the clean reference, or it cannot be trusted to see duplication."""
    ref = HERE / "ui_reference"
    with tempfile.TemporaryDirectory() as d:
        bad = Path(d) / "tangled"
        shutil.copytree(ref, bad, ignore=shutil.ignore_patterns("node_modules", "dist"))
        s = (bad / "server.ts").read_text()
        old = "    const { out } = answer(dir, () => JSON.parse(body))\n"
        assert old in s
        (bad / "server.ts").write_text(s.replace(old, """    const sent = JSON.parse(body)
    if (sent.op === 'add' && (typeof sent.text !== 'string' || sent.text.trim().length === 0)) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'text must not be empty' }))
      return
    }
    if (typeof sent.page === 'string') sent.page = sent.page.trim().toLowerCase() === 'inbox' ? 'Inbox' : sent.page.trim()
    const { out } = answer(dir, () => sent)
"""))
        clean, tangled = judge(ref)["judged"], judge(bad)["judged"]
    ok = clean["rule_places_total"] is not None and tangled["rule_places_total"] is not None and tangled["rule_places_total"] > clean["rule_places_total"]
    print(f"{'ok' if ok else 'XX'}  rule implementations found: clean {clean['rule_places']}  tangled {tangled['rule_places']}")
    print("judge selftest:", "valid" if ok else "NOT TRUSTWORTHY")
    return 0 if ok else 1

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("run", nargs="?"); ap.add_argument("--step", type=int, default=6); ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest: sys.exit(selftest())
    if selftest(): sys.exit("judge not trustworthy; refusing to judge")
    out = {}
    for cell in sorted(p for p in Path(a.run).iterdir() if (p / "ws").is_dir()):
        with tempfile.TemporaryDirectory() as d:
            tar = Path(d) / "x.tar"
            if subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), f"step-{a.step}"], cwd=cell / "ws", capture_output=True).returncode:
                continue                                          # this sequence did not reach that step
            code = Path(d) / "code"
            with tarfile.open(tar) as t: t.extractall(code, filter="data")
            out[cell.name] = judge(code)
        c, j = out[cell.name]["counted"], out[cell.name]["judged"]
        print(f"{cell.name:20} counted: {c['files']} files {c['lines']} lines, disk in {len(c['touch_disk'])}, fetch in {len(c['call_fetch'])}"
              f" ({len(c['components_calling_fetch'])} components), largest component {c['largest_component_lines']} lines"
              f" | judged ({len(out[cell.name]['asks'])} asks): rule copies {j['rule_places_total']} {j['rule_places']},"
              f" storage swap edits {j['storage_swap_files']} files, third route edits {j['third_route_files']} files, UI holds stored shape {j['ui_holds_stored_shape']}", flush=True)
        (Path(a.run) / f"seams-step-{a.step}.json").write_text(json.dumps({"model": MODEL, "prompt": PROMPT, "results": out}, indent=1))
    (Path(a.run) / f"seams-step-{a.step}.json").write_text(json.dumps({"model": MODEL, "prompt": PROMPT, "results": out}, indent=1))

if __name__ == "__main__":
    main()
