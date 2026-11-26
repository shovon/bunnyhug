#!/usr/bin/env python3
"""Watch a seq.py log; at the first finished step with a failed hidden check, stop that run:
the harness process and the sessions working inside the run folder, and nothing else.
    python3 stop_on_first_failure.py <log> <run dir> <pid of seq.py>"""
import os, re, signal, subprocess, sys, time
log, run, pid = sys.argv[1], sys.argv[2], int(sys.argv[3])
alive = lambda: subprocess.run(["kill", "-0", str(pid)], capture_output=True).returncode == 0
line = re.compile(r"^\s+(\S+)\s+haiku\s+#(\d+) step \d+ .*?new (\d+)/(\d+) old (\d+)/(\d+)", re.M)
while True:
    text = open(log).read() if os.path.exists(log) else ""
    bad = [m for m in line.finditer(text) if m[3] != m[4] or m[5] != m[6]]
    if bad:
        print(f"first failure: {bad[0][1]} #{bad[0][2]}; stopping the run", flush=True)
        try: os.kill(pid, signal.SIGTERM)
        except ProcessLookupError: pass
        for p in subprocess.run(["pgrep", "-f", "[c]laude -p "], capture_output=True, text=True).stdout.split():
            cwd = subprocess.run(["lsof", "-a", "-p", p, "-d", "cwd", "-Fn"], capture_output=True, text=True).stdout
            if run in cwd:
                try: os.killpg(int(p), signal.SIGTERM)
                except Exception: pass
        break
    if not alive(): print("the run ended with no failure", flush=True); break
    time.sleep(10)
