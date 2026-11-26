#!/usr/bin/env python3
"""Kept as a record; it will not run as it stands. When it ran, the starting commits were held in a repository,
workspaces/seeds.git, which has since been turned into the file workspaces/seeds.bundle and restore.py changed to match.

One-time tool (2026-11-26): reduce the one-off-task workspaces to what each agent changed, and prove each one
can be rebuilt exactly before the original is let go. See fastapi-benchmark/restore.py for what is kept and how.

    python3 history/scripts/slim_workspaces.py <folder of full runs: <stamp>/<cell>/...> [--only <stamp>] [--limit N]

For every cell: keep it under fastapi-benchmark/workspaces/<stamp>/<cell>/, restore it into a temporary folder, and
compare that with the original: the same files with the same bytes and modes, the same starting commit, and the
same text from `git diff --cached HEAD`, which is what the judges read. Prints one line per failure and a tally.
"""
import filecmp, json, os, shutil, subprocess, sys, tempfile, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "fastapi-benchmark"))
import restore as R

LOCK, CACHE = threading.Lock(), {}

def same(a, b):
    if a.is_symlink() or b.is_symlink(): return a.is_symlink() and b.is_symlink() and os.readlink(a) == os.readlink(b)
    return a.is_file() and b.is_file() and (os.stat(a).st_mode & 0o111) == (os.stat(b).st_mode & 0o111) and filecmp.cmp(a, b, shallow=False)

def seed_of(src, tmp):
    """A checkout of the commit this workspace started from, made the way restore.py makes it; one per commit."""
    head = R.git(src, "rev-parse", "HEAD").strip()
    with LOCK:
        if head not in CACHE:
            if subprocess.run(["git", "show-ref", "--verify", "-q", f"refs/seeds/{head}"], cwd=R.SEEDS).returncode:
                R.git(R.SEEDS, "fetch", "-q", str(src), f"HEAD:refs/seeds/{head}")
            d = Path(tmp) / f"seed-{head}"; R.seed_checkout(d, head); CACHE[head] = d
    return head, CACHE[head]

def slim(src, kept, tmp):
    shutil.rmtree(kept, ignore_errors=True); kept.mkdir(parents=True)
    have = list(R.walk(src))
    if (src / ".git").exists():
        head, seed = seed_of(src, tmp)
        given = set(R.walk(seed))
        for rel in have:
            if rel not in given or not same(src / rel, seed / rel): R.put(src / rel, kept / rel)
        (kept / "_slim.json").write_text(json.dumps({"seed": head, "deleted": sorted(given - set(have))}, indent=1))
    else:
        for rel in have: R.put(src / rel, kept / rel)

def judged(ws):
    R.git(ws, "add", "-A")
    return R.git(ws, "diff", "--cached", "HEAD")

def check(src, kept, tmp):
    back = Path(tempfile.mkdtemp(dir=tmp))
    R.restore_cell(kept, back)
    a, b = set(R.walk(src)), set(R.walk(back))
    if a != b: return f"file lists differ: only in original {sorted(a - b)[:3]}, only in restored {sorted(b - a)[:3]}"
    bad = [rel for rel in a if not same(src / rel, back / rel)]
    if bad: return f"{len(bad)} files differ, e.g. {bad[:3]}"
    if (src / ".git").exists():
        if R.git(src, "rev-parse", "HEAD") != R.git(back, "rev-parse", "HEAD"): return "starting commit differs"
        if judged(src) != judged(back): return "the diff the judges read differs"
    shutil.rmtree(back, ignore_errors=True)
    return None

def one(job):
    src, kept, tmp = job
    try:
        slim(src, kept, tmp)
        return src, check(src, kept, tmp)
    except Exception as e:
        return src, f"error: {e}"

if __name__ == "__main__":
    full = Path(sys.argv[1]).resolve()
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else ""
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    R.KEPT.mkdir(exist_ok=True)
    if not R.SEEDS.exists(): R.git(R.KEPT, "init", "-q", "--bare", str(R.SEEDS))
    with tempfile.TemporaryDirectory() as tmp:
        jobs = [(c, R.KEPT / run.name / c.name, tmp) for run in sorted(full.iterdir()) if run.is_dir() and only in run.name
                for c in sorted(run.iterdir()) if c.is_dir() and len(c.name.split("__")) == 4][:limit]
        with ThreadPoolExecutor(6) as pool: results = list(pool.map(one, jobs))
    failed = [(s, why) for s, why in results if why]
    for s, why in failed: print("FAILED", s.parent.name + "/" + s.name, "-", why)
    print(f"{len(results)} cells kept and checked, {len(failed)} failed; seeds: {len(CACHE)} distinct starting commits")
    sys.exit(1 if failed else 0)
