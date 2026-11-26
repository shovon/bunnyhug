#!/usr/bin/env python3
"""Reading quiz: can a reader with no skill answer questions about a repository, and what does it cost? Haiku sessions.

    python3 validity/quiz.py [--workers 4] [--cap 5]        live (spends); resumable
    python3 validity/quiz.py --grade                        grade the kept answers again, no spend

The first 7 clean repositories of each style (validity/repos.json). Each is exported at step-10 with no git
history and no packages, and one read-only session (Read, Grep, Glob; no skill; the brief is not shown) answers
the questions below. The hidden checks fix the answer to the first twelve for every clean repository; the last
two ask where something lives and are graded against the file named.
"""
import argparse, json, re, subprocess, sys, tarfile, threading, time
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUN = ROOT / "seqbench-runs" / "quiz-20261124"
QUESTIONS = {
    "q1": "What is the largest number of characters a block's text may have? (a number)",
    "q2": "Is that limit checked before or after surrounding whitespace is removed? (before / after)",
    "q3": "A block that is a task and is done gets duplicated. Is the copy done? (yes / no)",
    "q4": "A collapsed block is duplicated. Is the copy collapsed? (yes / no)",
    "q5": "Does collapsing a block add an entry that Undo can revert? (yes / no)",
    "q6": "What is the file name of the database inside the collection directory?",
    "q7": "An Indent is undone from the command line. What is the value of \"undone\" in the JSON it prints?",
    "q8": "Do the page names \"Inbox\" and \"  inbox \" refer to the same page? (yes / no)",
    "q9": "A block is deleted. Can a block created later be given the deleted block's id? (yes / no)",
    "q10": "Through the library, setDone is called on a block that is not a task. Does the call succeed or throw? (succeed / throw)",
    "q11": "A page was first written as \"Inbox\" and is later reached as \"INBOX\". Which spelling does the Pages list show?",
    "q12": "A block with children is deleted, and the delete is undone. Are the children back? (yes / no)",
    "q13": "Give the path of one source file (not a test) in which the limit on the length of block text is enforced.",
    "q14": "Give the path of the source file (not a test) that creates the `blocks` table in the database.",
}
PROMPT = ("Answer these questions about the program in this directory. Answer from its code only: you may read and search "
          "files, and you cannot run anything. When you have every answer, reply with ONLY a JSON object whose keys are q1 to q14 "
          "and whose values are short strings.\n\n" + "\n".join(f"{k}. {q}" for k, q in QUESTIONS.items()))
KEY = {"q1": "500", "q2": "after", "q3": "no", "q4": "no", "q5": "no", "q6": "notes.db", "q7": "indent", "q8": "yes", "q9": "no", "q10": "throw", "q11": "Inbox", "q12": "yes"}

def is_test(p): return bool(re.search(r"[._-](test|spec)\.", p.name)) or p.name.startswith("test") or any(x in ("test", "tests", "__tests__") for x in p.parts[:-1])

def grade(code, answers):
    """-> {question: True/False}"""
    a = {k: str(answers.get(k, "")).strip() for k in QUESTIONS}
    low = {k: v.lower().strip(" .\"'`") for k, v in a.items()}
    out = {k: low[k].startswith(KEY[k]) for k in ("q2", "q3", "q4", "q5", "q8", "q9", "q10", "q12")}
    out["q1"] = re.findall(r"\d[\d,]*", a["q1"])[:1] == ["500"]
    out["q6"] = "notes.db" in low["q6"]
    out["q7"] = low["q7"] == "indent"
    out["q11"] = a["q11"].strip(" .\"'`") == "Inbox"
    def named(k):
        m = re.search(r"[\w./-]+\.tsx?", a[k])
        f = (Path(code) / m.group(0).lstrip("./")) if m else None
        return f if f and f.is_file() and not is_test(f.relative_to(code)) else None
    f13, f14 = named("q13"), named("q14")
    out["q13"] = bool(f13 and re.search(r"\b500\b", f13.read_text(errors="ignore")))
    out["q14"] = bool(f14 and re.search(r"CREATE\s+TABLE[^;`'\"]*\bblocks\b", f14.read_text(errors="ignore"), re.I))
    return out

def one(repo, lock, spent, cap):
    cell = RUN / f"{repo['style']}__{repo['n']:02}"
    code = cell / "code"
    if (cell / "result.json").exists(): return
    with lock:
        if spent[0] >= cap: return print(f"  {cell.name}: not asked, cap reached", flush=True)
    if not code.exists():
        code.mkdir(parents=True)
        tar = cell / "x.tar"
        subprocess.run(["git", "archive", "--format=tar", "-o", str(tar), "step-10"], cwd=repo["ws"], check=True)
        with tarfile.open(tar) as t: t.extractall(code, filter="data")
        tar.unlink()
    cmd = ["claude", "-p", PROMPT, "--model", "claude-haiku-5-5", "--output-format", "json", "--allowedTools", "Read", "Grep", "Glob",
           "--disallowedTools", "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Task",
           "--setting-sources", "project,local", "--strict-mcp-config", "--max-budget-usd", "1"]
    began = time.time()
    try: r = subprocess.run(cmd, cwd=code, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=900)
    except subprocess.TimeoutExpired: return print(f"  {cell.name}: timed out", flush=True)
    (cell / "session.json").write_text(r.stdout)
    try: j = json.loads(r.stdout)
    except Exception: return print(f"  {cell.name}: no session output", flush=True)
    with lock: spent[0] += j.get("total_cost_usd") or 0
    if j.get("is_error", True): return print(f"  {cell.name}: session error {str(j.get('result'))[:120]}", flush=True)
    try: answers = json.loads(re.search(r"\{.*\}", j.get("result") or "", re.S).group(0))
    except Exception: answers = {}
    use = list((j.get("modelUsage") or {}).values())
    res = {"id": repo["id"], "style": repo["style"], "n": repo["n"], "answers": answers, "correct": grade(code, answers), "cost_usd": j.get("total_cost_usd"),
           "seconds": round(time.time() - began, 1), "turns": j.get("num_turns"),
           "tokens_read": sum(u.get("inputTokens", 0) + u.get("cacheReadInputTokens", 0) + u.get("cacheCreationInputTokens", 0) for u in use),
           "tokens_written": sum(u.get("outputTokens", 0) for u in use)}
    (cell / "result.json").write_text(json.dumps(res, indent=1))
    print(f"  {cell.name:16} {sum(res['correct'].values()):2}/14  ${res['cost_usd'] or 0:.3f}  {res['turns']} turns  wrong: {[k for k, v in res['correct'].items() if not v] or '-'}", flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--workers", type=int, default=4); ap.add_argument("--cap", type=float, default=5.0); ap.add_argument("--grade", action="store_true")
    a = ap.parse_args()
    repos = repos_file.load()
    pick = [r for s in ("baseline", "ponytail", "ken", "bunnyhug") for r in [x for x in repos if x["style"] == s and x["clean"]][:7]]
    if a.grade:
        for f in sorted(RUN.glob("*/result.json")):
            res = json.loads(f.read_text()); res["correct"] = grade(f.parent / "code", res["answers"]); f.write_text(json.dumps(res, indent=1))
            print(f"  {f.parent.name:16} {sum(res['correct'].values()):2}/14  wrong: {[k for k, v in res['correct'].items() if not v] or '-'}")
        sys.exit()
    leaks = [str(p / n) for p in [RUN.parent, *RUN.parent.parents] for n in ("AGENTS.md", "CLAUDE.md") if (p / n).exists()]
    if leaks: sys.exit(f"instruction files above the run directory would reach every session: {leaks}")
    lock, spent = threading.Lock(), [0.0]
    print(f"{len(pick)} repositories -> {RUN}", flush=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(lambda r: one(r, lock, spent, a.cap), pick))
    print(f"done, ${spent[0]:.2f} spent")
