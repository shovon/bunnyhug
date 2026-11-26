#!/usr/bin/env python3
"""What does each arm's library look like after the library ticket (step 8)? Counted from the import
graph of each kept repo; no model, no spend.

    python3 stats/library_shape.py            (run from ~/bunnyhug-benchmark)

For every sequence that reached step 8 it follows imports from four entry points (lib.ts, server.ts,
the command line notes.ts, and the front end src/main.tsx) and reports:

  lib.ts lines            how big the library's own file is (thin shell, or the logic itself)
  behind the library      lines in the other files lib.ts pulls in
  shared with server/CLI  how much of that the server and the command line also run
  library-only            code only the library runs: its own file plus anything nothing else uses
  server-only             code the server runs that the library does not: HTTP plumbing, or a second
                          copy of the rules -- the counts cannot tell which, the seam judge can
  server/CLI use lib.ts   whether they are built on the library itself
  stands alone            the library pulls in no HTTP module, no React and no component file
"""
import csv, re, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNS = [("haiku", "ui-20261121-165541", ""), ("opus", "ui-20261121-212647", ""), ("haiku", "ui-20261122-095205", " (Nov 22)"), ("opus", "ui-20261122-111636", " (Nov 22)"),
        ("haiku", "ui-20261122-124417", " (Nov 22)"), ("opus", "ui-20261122-124417", " (Nov 22)"),
        ("haiku", "ui-20261122-143551", " (Nov 22)"), ("opus", "ui-20261122-143551", " (Nov 22)"),
        ("haiku", "ui-20261122-202815", " (Nov 22)"), ("opus", "ui-20261122-202815", " (Nov 22)"),
        ("haiku", "ui-20261122-230841", " (Nov 22)"), ("opus", "ui-20261122-230841", " (Nov 22)"),
        ("haiku", "ui-20261122-235531", " (Nov 22)"), ("opus", "ui-20261122-235531", " (Nov 22)"),
        ("haiku", "ui-20261123-003341", " (Nov 23)"), ("opus", "ui-20261123-003340", " (Nov 23)"), ("haiku", "ui-20261123-005527", " (Nov 23)"), ("opus", "ui-20261123-005527", " (Nov 23)"),
        ("haiku", "ui-20261123-095558", " (Nov 23)"), ("opus", "ui-20261123-094032", " (Nov 23)")]
STEP = 8
IMPORT = re.compile(r"""(?:\bimport\b|\bexport\b)[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]""", re.M)
NOT_STANDALONE = {"node:http", "http", "node:https", "react", "react-dom", "react-dom/client", "electron"}

def git(ws, *a): return subprocess.run(["git", *a], cwd=ws, capture_output=True, text=True).stdout
def is_test(p): return bool(re.search(r"[._-](test|spec)\.", p.split("/")[-1])) or p.split("/")[0] in ("test", "tests") or p.split("/")[-1].startswith("test")

def shape(ws):
    files = {f: git(ws, "show", f"step-{STEP}:{f}") for f in git(ws, "ls-tree", "-r", "--name-only", f"step-{STEP}").split("\n")
             if f.endswith((".ts", ".tsx")) and not is_test(f) and f != "vite.config.ts"}
    if "lib.ts" not in files: return None
    lines = {f: sum(1 for l in t.splitlines() if l.strip()) for f, t in files.items()}
    def resolve(frm, spec):
        base = (Path(frm).parent / spec).as_posix()
        parts = []
        for part in base.split("/"):
            if part == "..": parts and parts.pop()
            elif part not in (".", ""): parts.append(part)
        base = "/".join(parts)
        return next((c for c in (base, base + ".ts", base + ".tsx", base + "/index.ts", base + "/index.tsx") if c in files), None)
    def reach(root):
        seen, ext, todo = set(), set(), [root] if root in files else []
        while todo:
            f = todo.pop()
            if f in seen: continue
            seen.add(f)
            for m in IMPORT.finditer(files[f]):
                spec = next(g for g in m.groups() if g)
                if spec.startswith("."):
                    t = resolve(f, spec)
                    if t: todo.append(t)
                else: ext.add(spec)
        return seen, ext
    (L, Lx), (S, _), (C, _), (U, _) = reach("lib.ts"), reach("server.ts"), reach("notes.ts"), reach("src/main.tsx")
    n = lambda fs: sum(lines[f] for f in fs)
    behind = L - {"lib.ts"}
    return {"lib_ts_lines": lines["lib.ts"], "behind_library_lines": n(behind), "behind_library_files": len(behind),
            "shared_with_server_lines": n(behind & S), "shared_with_cli_lines": n(behind & C), "shared_with_frontend_lines": n(behind & U),
            "library_only_lines": n(L - S - C), "server_only_lines": n(S - L), "cli_only_lines": n(C - L),
            "server_uses_lib_ts": "lib.ts" in S, "cli_uses_lib_ts": "lib.ts" in C,
            "stands_alone": not (Lx & NOT_STANDALONE) and not any(f.endswith(".tsx") for f in L),
            "library_pulls_in": ", ".join(sorted(behind)) or "nothing"}

# another set of runs can be measured into its own file: LIBSHAPE_RUNS='[["haiku","ui-…","h20a"],…]' LIBSHAPE_OUT=name.csv (names then carry the tag)
import json, os
OUT = os.environ.get("LIBSHAPE_OUT", "ui_library_shape.csv")
if os.environ.get("LIBSHAPE_RUNS"): RUNS = [(m, r, f" ({t})") for m, r, t in json.loads(os.environ["LIBSHAPE_RUNS"])]
rows = []
for model, run, tag in RUNS:
    for cell in sorted((ROOT / "seqbench-runs" / run).glob(f"*__{model}__*")):
        if f"step-{STEP}" not in git(cell / "ws", "tag").split(): continue
        arm, _, seq = cell.name.split("__")
        s = shape(cell / "ws")
        name = f"{'ponytail-anchor' if (arm, tag) == ('ponytail', ' (Nov 22)') else arm} {model} #{seq}"
        if os.environ.get("LIBSHAPE_RUNS"): name += tag
        rows.append({"sequence": name, **(s or {"lib_ts_lines": "no lib.ts"})})
if rows:
    with open(ROOT / "stats" / OUT, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(max(rows, key=len))); w.writeheader(); w.writerows(rows)
    print(f"{'sequence':26} {'lib.ts':>6} {'behind':>7} {'shared w/ server':>17} {'shared w/ CLI':>14} {'library-only':>13} {'server-only':>12}  server/CLI use lib.ts  stands alone")
    for r in rows:
        if "behind_library_lines" not in r: print(f"{r['sequence']:26} {r['lib_ts_lines']}"); continue
        print(f"{r['sequence']:26} {r['lib_ts_lines']:6} {r['behind_library_lines']:7} {r['shared_with_server_lines']:17} {r['shared_with_cli_lines']:14} {r['library_only_lines']:13} {r['server_only_lines']:12}"
              f"  {'yes' if r['server_uses_lib_ts'] else 'no':>6} / {'yes' if r['cli_uses_lib_ts'] else 'no':<3}        {'yes' if r['stands_alone'] else 'NO'}")
