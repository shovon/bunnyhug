"""Python side of the UI suite's hidden checks: give the exported code its packages, then hand
over to ui_checks.mjs, which builds the app and drives it in a real browser."""
import json, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent

def run_suite(code, k, prev_code=None, only=None, traps=None):
    for d in (code, prev_code):
        if d and not (Path(d) / "node_modules").exists():           # cp -c: an instant copy-on-write clone on macOS
            subprocess.run(["cp", "-Rc", str(HERE / "ui_seed" / "node_modules"), str(Path(d) / "node_modules")], check=True)
    cmd = ["node", str(HERE / "ui_checks.mjs"), str(code), str(k), *([str(prev_code)] if prev_code else []), *(["--only", only] if only else []), *(["--traps", ",".join(traps)] if traps else [])]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=1500)
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception as e:
        return {"new": [0, 1], "old": [0, 0], "failed": [f"check runner crashed: {str(e)[:200]}"]}
