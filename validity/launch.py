#!/usr/bin/env python3
"""Start a long job detached from the terminal, so it outlives the session that started it.

    python3 validity/launch.py <name> <shell command>      logs to validity/<name>.log, touches validity/<name>.done at the end
"""
import subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
name, cmd = sys.argv[1], sys.argv[2]
script = f"cd {HERE.parent} && ({cmd}) > validity/{name}.log 2>&1; echo \"exit $?\" >> validity/{name}.log; touch validity/{name}.done"
(HERE / f"{name}.done").unlink(missing_ok=True)
p = subprocess.Popen(["caffeinate", "-is", "sh", "-c", script], start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
print("started", name, "pid", p.pid)
