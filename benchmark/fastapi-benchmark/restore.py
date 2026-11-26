#!/usr/bin/env python3
"""Rebuild the full workspaces of a one-off-task run from what is kept of them. No sessions, no spend.

    python3 fastapi-benchmark/restore.py <run stamp> <dest dir>        every cell of that run, as dest/<cell>/
    python3 fastapi-benchmark/restore.py --list

`workspaces/<run stamp>/<cell>/` keeps only what the agent left that differs from what it was given: the files it
added or changed, the session's own output, and (in `_slim.json`) the files it deleted and the commit it started
from. Tasks that start from the FastAPI template were each a git repository with one commit, the template as
seeded; those commits are kept once, in the file `workspaces/seeds.bundle`. Restoring checks that commit out again, lays the
kept files over it and removes the deleted ones, which gives back the same working tree and the same commit, so
`judge.py --run <dest>`, `complete.py --run <dest>` and `run.py --rescore <dest>` see what they saw before.
Not kept: `__pycache__` and `.pytest_cache` folders.
"""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
KEPT, SEEDS = HERE / "workspaces", HERE / "workspaces" / "seeds.bundle"
JUNK = {".git", "__pycache__", ".pytest_cache"}

def git(cwd, *args):
    r = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f"git {' '.join(args)} in {cwd}: {r.stderr.strip()[:300]}")
    return r.stdout

def open_seeds(tmp):
    """The bundle opened as a repository. Fetching from the bundle file itself would unpack all of it every time."""
    repo = Path(tmp) / "seeds.git"
    git(tmp, "clone", "-q", "--mirror", str(SEEDS), str(repo))
    return repo

def seed_checkout(dest, commit, seeds):
    """The seeded repository as the agent received it: one commit, checked out."""
    Path(dest).mkdir(parents=True, exist_ok=True)
    git(dest, "init", "-q")
    git(dest, "fetch", "-q", "--no-tags", str(seeds), f"refs/seeds/{commit}")
    git(dest, "reset", "-q", "--hard", "FETCH_HEAD")

def walk(root):
    """Relative paths of every file and link under root, outside the folders that are never kept."""
    root = Path(root)
    for d, dirs, names in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in JUNK and not (Path(d) / x).is_symlink())
        for n in sorted(names + [x for x in os.listdir(d) if (Path(d) / x).is_symlink() and (Path(d) / x).is_dir()]):
            yield (Path(d) / n).relative_to(root).as_posix()

def put(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.is_symlink() or dst.exists(): dst.unlink()
    if src.is_symlink(): os.symlink(os.readlink(src), dst)
    else: shutil.copy2(src, dst)

def restore_cell(kept, dest, seeds):
    kept, dest = Path(kept), Path(dest)
    note = json.loads((kept / "_slim.json").read_text()) if (kept / "_slim.json").exists() else None
    if note: seed_checkout(dest, note["seed"], seeds)
    else: dest.mkdir(parents=True, exist_ok=True)
    for rel in walk(kept):
        if rel != "_slim.json": put(kept / rel, dest / rel)
    for rel in (note or {}).get("deleted", []):
        (dest / rel).unlink(missing_ok=True)

if __name__ == "__main__":
    if "--list" in sys.argv:
        for d in sorted(p for p in KEPT.iterdir() if p.is_dir() and p.name != "seeds.git"): print(d.name, sum(1 for c in d.iterdir() if c.is_dir()), "cells")
        sys.exit()
    if len(sys.argv) != 3: sys.exit(__doc__)
    run, dest = KEPT / sys.argv[1], Path(sys.argv[2])
    if not run.is_dir(): sys.exit(f"no kept run {run}; try --list")
    cells = sorted(c for c in run.iterdir() if c.is_dir())
    with tempfile.TemporaryDirectory() as tmp:
        seeds = open_seeds(tmp)
        for c in cells: restore_cell(c, dest / c.name, seeds)
    for f in run.iterdir():
        if f.is_file(): shutil.copy2(f, dest / f.name)
    print(f"restored {len(cells)} cells of {run.name} into {dest}")
