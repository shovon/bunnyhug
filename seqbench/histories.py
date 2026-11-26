#!/usr/bin/env python3
"""Every saved workspace's git history, kept as one file. No sessions, no spend.

    python3 seqbench/histories.py restore [--only <text>] [--into <dir>]    recreate the workspaces that are missing
    python3 seqbench/histories.py gather                                    add the workspaces now on disk to the file
    python3 seqbench/histories.py check                                     do the workspaces on disk match the file?
    python3 seqbench/histories.py clear                                     remove the workspaces the file fully holds

Each agent worked in `seqbench-runs/<run>/<cell>/ws`, a git repository of its own, tagged after every ticket; the
scripts read the code out of those tags. Hundreds of repositories cannot be stored inside another one, and they
repeat each other's history, so the stored form is `seqbench-runs/histories.bundle`: every workspace's tags and
branches under `refs/runs/<run>/<cell>/`, in one file of a few megabytes. `histories.json` beside it records which
branch each workspace had checked out. `restore` puts the workspaces back as ordinary repositories, which is what
the other scripts expect; they are a local copy and are ignored by git.

A workspace with uncommitted work keeps it too: `gather` commits the working tree to `refs/worktree` (nothing else
in the workspace changes) and `restore` lays it back over the checkout.
"""
import json, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RUNS = Path(os.environ.get("SEQ_RUNS", Path(__file__).resolve().parent.parent / "seqbench-runs")).resolve()
BUNDLE, HEADS = RUNS / "histories.bundle", RUNS / "histories.json"

def git(cwd, *args, env=None, ok=True):
    r = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, env={**os.environ, **(env or {})})
    if ok and r.returncode: raise RuntimeError(f"git {' '.join(args)} in {cwd}: {r.stderr.strip()[:300]}")
    return r.stdout

def on_disk(root=RUNS): return sorted(str(p.parent.parent.relative_to(root)) for p in root.glob("*/*/ws/.git"))
def refs_of(repo): return dict(reversed(l.split(" ", 1)) for l in git(repo, "for-each-ref", "--format=%(objectname) %(refname)").splitlines())
def dirty(ws): return bool(git(ws, "status", "--porcelain", "--untracked-files=all").strip())

IDENT = {"GIT_AUTHOR_NAME": "bench", "GIT_AUTHOR_EMAIL": "bench@local", "GIT_COMMITTER_NAME": "bench", "GIT_COMMITTER_EMAIL": "bench@local",
         "GIT_AUTHOR_DATE": "2026-11-26T00:00:00Z", "GIT_COMMITTER_DATE": "2026-11-26T00:00:00Z"}

def worktree_tree(ws):
    """The working tree as a git tree (tracked and untracked files, not ignored ones), through a throwaway index."""
    with tempfile.TemporaryDirectory() as tmp:
        env = {"GIT_INDEX_FILE": str(Path(tmp) / "index")}
        git(ws, "read-tree", "HEAD", env=env); git(ws, "add", "-A", env=env)
        return git(ws, "write-tree", env=env).strip()

def keep_worktree(ws):
    """Commit the working tree as it stands to refs/worktree, touching nothing else in the workspace."""
    if "refs/worktree" in refs_of(ws) and git(ws, "rev-parse", "refs/worktree^{tree}").strip() == worktree_tree(ws): return
    commit = git(ws, "commit-tree", worktree_tree(ws), "-p", "HEAD", "-m", "the working tree as it was left, uncommitted", env=IDENT).strip()
    git(ws, "update-ref", "refs/worktree", commit)

def mirror(tmp):
    """The bundle opened as a repository. Fetching from the bundle file itself would unpack all of it every time."""
    repo = Path(tmp) / "histories.git"
    if BUNDLE.exists(): git(tmp, "clone", "-q", "--mirror", str(BUNDLE), str(repo))
    else: git(tmp, "init", "-q", "--bare", str(repo))
    return repo

def gather():
    heads = json.loads(HEADS.read_text()) if HEADS.exists() else {}
    with tempfile.TemporaryDirectory() as tmp:
        repo = mirror(tmp)
        for cell in on_disk():
            ws = RUNS / cell / "ws"
            if dirty(ws): keep_worktree(ws)
            elif "refs/worktree" in refs_of(ws) and not dirty(ws): git(ws, "update-ref", "-d", "refs/worktree")
            for ref in [r for r in refs_of(repo) if r.startswith(f"refs/runs/{cell}/")]: git(repo, "update-ref", "-d", ref)       # a workspace on disk replaces what was held for it
            git(repo, "fetch", "-q", "--no-tags", str(ws), f"+refs/*:refs/runs/{cell}/*")      # --no-tags: only what the refspec names
            heads[cell] = git(ws, "symbolic-ref", "-q", "HEAD", ok=False).strip() or git(ws, "rev-parse", "HEAD").strip()
        for ref in [r for r in refs_of(repo) if not r.startswith("refs/runs/")]: git(repo, "update-ref", "-d", ref)
        git(repo, "repack", "-adq")
        git(repo, "bundle", "create", "-q", str(BUNDLE), "--all")
    HEADS.write_text(json.dumps(dict(sorted(heads.items())), indent=0))
    print(f"{len(heads)} workspaces held in {BUNDLE.name} ({BUNDLE.stat().st_size / 1e6:.1f} MB)")

def restore_one(job):
    repo, cell, head, root = job
    ws = root / cell / "ws"
    if (ws / ".git").exists(): return 0
    ws.mkdir(parents=True, exist_ok=True)
    git(ws, "init", "-q")
    git(ws, "fetch", "-q", "--no-tags", "--update-head-ok", str(repo), f"+refs/runs/{cell}/*:refs/*")
    if head.startswith("refs/"): git(ws, "symbolic-ref", "HEAD", head); git(ws, "reset", "-q", "--hard")
    else: git(ws, "checkout", "-q", "--detach", head)
    if "refs/worktree" in refs_of(ws): git(ws, "restore", "--source=refs/worktree", "--worktree", "--", ".")
    return 1

def restore(only="", root=RUNS):
    if not BUNDLE.exists(): sys.exit(f"{BUNDLE} is missing")
    heads = {c: h for c, h in json.loads(HEADS.read_text()).items() if only in c and not (root / c / "ws" / ".git").exists()}
    if not heads: return print("every workspace is already there")
    with tempfile.TemporaryDirectory() as tmp:
        repo = mirror(tmp)
        with ThreadPoolExecutor(8) as pool: made = sum(pool.map(restore_one, [(repo, c, h, Path(root)) for c, h in heads.items()]))
    print(f"restored {made} workspaces under {root}")

def held():
    """{cell: {ref: commit}} as the bundle has it."""
    out = {}
    for line in git(RUNS, "bundle", "list-heads", str(BUNDLE)).splitlines():
        sha, ref = line.split(" ", 1)
        if ref.startswith("refs/runs/"):
            run, cell, rest = ref[len("refs/runs/"):].split("/", 2)
            out.setdefault(f"{run}/{cell}", {})["refs/" + rest] = sha
    return out

def matches(cell, have, heads):
    """Is everything about this workspace in the bundle? -> None, or what is not."""
    ws = RUNS / cell / "ws"
    mine = refs_of(ws)
    if dirty(ws):
        if "refs/worktree" not in mine: return "uncommitted work not gathered"
        if git(ws, "rev-parse", "refs/worktree^{tree}").strip() != worktree_tree(ws): return "uncommitted work has changed since it was gathered"
    if mine != have.get(cell): return "its tags or branches differ from the bundle's"
    now = git(ws, "symbolic-ref", "-q", "HEAD", ok=False).strip() or git(ws, "rev-parse", "HEAD").strip()
    return None if heads.get(cell) == now else "a different branch is checked out"

def check(remove=False):
    have, heads = held() if BUNDLE.exists() else {}, json.loads(HEADS.read_text()) if HEADS.exists() else {}
    cells = on_disk(); off = [(c, why) for c in cells for why in [matches(c, have, heads)] if why]
    for c, why in off: print("  not in the bundle as it stands:", c, "-", why)
    if remove:
        gone = [c for c in cells if c not in dict(off)]
        for c in gone: shutil.rmtree(RUNS / c / "ws")
        print(f"removed {len(gone)} workspaces the bundle fully holds; kept {len(off)}")
    else:
        print(f"{len(cells)} workspaces on disk, {len(cells) - len(off)} match the bundle, {len(off)} do not; the bundle holds {len(have)}")
    return not off

if __name__ == "__main__":
    a = sys.argv[1:]
    opt = lambda name, default: a[a.index(name) + 1] if name in a else default
    if a[:1] == ["gather"]: gather()
    elif a[:1] == ["restore"]: restore(opt("--only", ""), Path(opt("--into", RUNS)).resolve())
    elif a[:1] == ["check"]: sys.exit(0 if check() else 1)
    elif a[:1] == ["clear"]: check(remove=True)
    else: sys.exit(__doc__)
