"""The eighty Haiku builds the experiments work on: validity/repos.json, with each workspace's path made whole.

The file holds paths relative to the benchmark folder, so the folder can be moved or cloned; load() returns them
as full paths, which is what the scripts hand to git.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def load():
    rows = json.loads((ROOT / "validity" / "repos.json").read_text())
    for r in rows: r["ws"] = str(ROOT / r["ws"])
    return rows
