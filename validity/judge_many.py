#!/usr/bin/env python3
"""Ask the blog post's blind judge about many sets of builds, one ask per prompt. Spends on the API account.

    python3 validity/judge_many.py --dry-run        build and check every prompt, send nothing
    python3 validity/judge_many.py [--cap 60]       live; resumable (answered asks are kept and skipped)

Uses blind-judge/judge.py unchanged: the same prompt, criteria, scrubbing and request.
  mixed prompts   build n of every style, n = 0..19; the order shown rotates so each style holds each label 5 times.
                  Asked of both judges.
  same prompts    four builds of one style (a seeded shuffle), five prompts per style. Asked of Sonnet only.
Writes validity/judge/prompts/<id>.txt, validity/judge/plan.json and validity/judge/raw.jsonl.
"""
import argparse, json, random, sys, threading
import repos as repos_file
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "blind-judge"))
import judge

OUT = ROOT / "validity" / "judge"
STYLES = ["baseline", "ponytail", "ken", "bunnyhug"]
SONNET, OPUS = "claude-sonnet-5-5", "claude-opus-5-5"
PRICE = {SONNET: (2.0, 10.0), OPUS: (4.0, 20.0)}          # dollars per million tokens in, out (2026-11)
TASK = (ROOT / "blind-judge" / "tasks" / "notes-ui.md").read_text()

def plan():
    repos = repos_file.load()
    by = {(r["style"], r["n"]): r for r in repos}
    rotations = [STYLES[k:] + STYLES[:k] for k in range(4)] + [STYLES[::-1][k:] + STYLES[::-1][:k] for k in range(4)]
    out = []
    for n in range(20):
        out.append({"id": f"mixed-{n:02}", "kind": "mixed", "models": [SONNET, OPUS], "order": [by[(s, n)]["id"] for s in rotations[n % 8]]})
    for s in STYLES:
        ns = list(range(20)); random.Random(f"same-{s}").shuffle(ns)
        for g in range(5):
            out.append({"id": f"same-{s}-{g}", "kind": "same", "models": [SONNET], "order": [by[(s, n)]["id"] for n in ns[4 * g:4 * g + 4]]})
    return out, {r["id"]: r for r in repos}

def prompt_for(p, repos):
    """The prompt for one plan entry. Candidates are named c0..c3 here; the judge sees A..D."""
    names = [f"c{i}" for i in range(len(p["order"]))]
    cands = {name: judge.load(repos[rid]["ws"]) for name, rid in zip(names, p["order"])}
    words = STYLES + ["bunnyhug-v8"] + [w for rid in p["order"] for w in judge.path_words(repos[rid]["ws"])]
    blinded, _ = judge.blind(cands, words)
    text = judge.build_prompt(TASK, names, blinded)
    leak = judge.scrubber(words)[0].search(text)
    if leak: sys.exit(f"not blind: {leak.group(0)!r} is still in prompt {p['id']}")
    return text

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--dry-run", action="store_true"); ap.add_argument("--cap", type=float, default=60.0)
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    plans, repos = plan()
    (OUT / "prompts").mkdir(parents=True, exist_ok=True)
    (OUT / "plan.json").write_text(json.dumps(plans, indent=1))
    seats = {s: [0] * 4 for s in STYLES}
    for p in plans:
        if p["kind"] == "mixed":
            for i, rid in enumerate(p["order"]): seats[repos[rid]["style"]][i] += 1
    print("mixed prompts, times each style holds labels A B C D:", seats)
    used = [rid for p in plans if p["kind"] == "same" for rid in p["order"]]
    assert len(used) == len(set(used)) == 80, "every build must be in exactly one same-style prompt"
    sizes = {}
    for p in plans:
        f = OUT / "prompts" / f"{p['id']}.txt"
        if not f.exists(): f.write_text(prompt_for(p, repos))
        sizes[p["id"]] = f.stat().st_size
    asks = [(p, m) for p in plans for m in p["models"]]
    est = sum(sizes[p["id"]] / 3.3 / 1e6 * PRICE[m][0] + 0.008 * PRICE[m][1] for p, m in asks)
    print(f"{len(plans)} prompts, {len(asks)} asks, prompts {min(sizes.values()) // 1000}k to {max(sizes.values()) // 1000}k characters; rough cost ${est:.0f}")
    if a.dry_run: return print("dry run: nothing sent")
    raw = OUT / "raw.jsonl"
    done = {(r["id"], r["model"]) for r in map(json.loads, raw.read_text().splitlines()) if "answer" in r} if raw.exists() else set()
    todo = [(p, m) for p, m in asks if (p["id"], m) not in done]
    print(f"{len(done)} answered already, {len(todo)} to ask", flush=True)
    if judge.selftest(SONNET): sys.exit("the judge failed its self-test; nothing sent")
    lock, spent = threading.Lock(), [0.0]
    def one(job):
        p, m = job
        with lock:
            if spent[0] >= a.cap: return print(f"  {p['id']} {m}: not asked, cap ${a.cap:.0f} reached", flush=True)
        r = judge.ask(m, (OUT / "prompts" / f"{p['id']}.txt").read_text(), judge.LABELS[:len(p["order"])])
        u = r.get("usage", {})
        cost = (u.get("input_tokens", 0) * PRICE[m][0] + u.get("output_tokens", 0) * PRICE[m][1]) / 1e6
        row = {"id": p["id"], "kind": p["kind"], "model": m, "order": p["order"], "styles": [repos[x]["style"] for x in p["order"]], "cost_usd": round(cost, 4), **r}
        with lock:
            spent[0] += cost
            with open(raw, "a") as f: f.write(json.dumps(row) + "\n")
            print(f"  {p['id']:18} {m:18} " + (row["error"] if "error" in row else "ranked " + " > ".join(row["styles"][judge.LABELS.index(l)] for l in row["answer"]["ranking"]))
                  + f"   ${cost:.2f}, ${spent[0]:.2f} so far", flush=True)
    with ThreadPoolExecutor(a.workers) as pool: list(pool.map(one, todo))
    print("done")

if __name__ == "__main__":
    main()
