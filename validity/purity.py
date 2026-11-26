#!/usr/bin/env python3
"""How much of a repository's decision-carrying code sits in files a plain unit test could call? No model, no tests.

    python3 validity/purity.py [--builds haiku|opus]

A file needs I/O when it is .tsx, imports a package or Node built-in (type-only imports aside), uses process,
fetch, document, window, localStorage or navigator, or imports a file that needs I/O. Counts mutate.py's sites
per file. Writes validity/purity[-opus]/<repo>.json.
"""
import argparse, json, re, subprocess, tarfile, tempfile
import repos as repos_file
from collections import Counter
from pathlib import Path
import mutate

V = Path(__file__).resolve().parent
IMPORT = re.compile(r"""^\s*(?:import|export)\s+(?!type\b)[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)""", re.M)
GLOBALS = re.compile(r"\b(?:process\.|fetch\s*\(|document\.|window\.|localStorage\b|navigator\.)")

def one(repo, out):
    dest = out / (repo["id"].replace("/", "__") + ".json")
    if dest.exists(): return
    with tempfile.TemporaryDirectory() as tmp:
        code, tar = (Path(tmp) / "code").resolve(), Path(tmp) / "x.tar"
        subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), "step-10"], cwd=repo["ws"], check=True)
        with tarfile.open(tar) as t: t.extractall(code, filter="data")
        sites = Counter((s[1], s[0]) for s in mutate.sites(code))
        direct, edges = {}, {}
        def look(rel):
            if rel in direct: return
            f = code / rel
            text = f.read_text(errors="ignore")
            specs = [next(g for g in m.groups() if g) for m in IMPORT.finditer(text)]
            direct[rel] = rel.endswith(".tsx") or any(not s.startswith(".") for s in specs) or bool(GLOBALS.search(text))
            edges[rel] = []
            for s in (s for s in specs if s.startswith(".")):
                base = (f.parent / s).resolve()
                hit = next((c for c in (base, base.with_name(base.name + ".ts"), base.with_name(base.name + ".tsx"), base.with_suffix(".ts"), base.with_suffix(".tsx"), base / "index.ts", base / "index.tsx") if c.is_file()), None)
                if hit: edges[rel].append(str(hit.relative_to(code))); look(edges[rel][-1])
        for rel, _ in sites: look(rel)
        def needs_io(rel, seen=()):
            return direct[rel] or any(needs_io(n, seen + (rel,)) for n in edges[rel] if n not in seen)
        files = {rel: {"sites": n, "class": cls, "io_itself": direct[rel], "plain": not needs_io(rel)} for (rel, cls), n in sites.items()}
    dest.write_text(json.dumps({"id": repo["id"], "style": repo["style"], "files": files}, indent=1))

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--builds", choices=["haiku", "opus"], default="haiku")
    a = ap.parse_args()
    suffix = "-opus" if a.builds == "opus" else ""
    out = V / f"purity{suffix}"; out.mkdir(exist_ok=True)
    for r in (mutate.opus_repos() if a.builds == "opus" else repos_file.load()): one(r, out)
    print("done")
