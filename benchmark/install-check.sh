#!/bin/sh
# Does the skill install with the `skills` tool, and does an agent then load it? About 15 cents of model usage.
#
#   benchmark/install-check.sh
#
# Makes a throwaway project, installs the skill into it from this folder, and gives Claude Code one ordinary
# coding task on Haiku and one on Opus, with no mention of the skill. Each session's full record is kept in
# benchmark/install-check/<model>.jsonl; the last lines printed say whether the skill was offered and loaded.
# The tool's telemetry is switched off. The project's own path is written as /project in what is kept.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d); proj="$work/project"; mkdir -p "$proj" "$here/benchmark/install-check"
export DISABLE_TELEMETRY=1 DO_NOT_TRACK=1
cd "$proj"
printf '{"name":"project","private":true,"type":"module"}\n' > package.json
npx -y skills add "$here" --list 2>&1 | sed 's/\x1b\[[0-9;?]*[a-zA-Z]//g' | grep -v '^[│ ]*$' | sed "s|$here|<this folder>|g" > "$here/benchmark/install-check/list.txt"
npx -y skills add "$here" --skill bunnyhug -a claude-code -y > /dev/null 2>&1
cmp -s .claude/skills/bunnyhug/SKILL.md "$here/skills/bunnyhug/SKILL.md" && echo "installed: .claude/skills/bunnyhug/SKILL.md, identical to skills/bunnyhug/SKILL.md"
task='Add notes.ts: a small command-line tool that keeps notes in a JSON file. `node notes.ts add <text>` adds a note and `node notes.ts list` prints them. A note must not be empty and must be at most 500 characters. Write the code and stop.'
printf '%s\n' "$task" > "$here/benchmark/install-check/task.txt"
for m in haiku opus; do
  rm -f notes.ts notes.json
  cap=0.30; [ "$m" = opus ] && cap=1.00
  claude -p "$task" --model "claude-$m-5-5" --output-format stream-json --verbose --permission-mode acceptEdits \
    --setting-sources project,local --strict-mcp-config --max-budget-usd "$cap" < /dev/null 2>/dev/null \
    | sed "s|$(cd "$proj" && pwd -P)|/project|g; s|$proj|/project|g" > "$here/benchmark/install-check/$m.jsonl"
  cp notes.ts "$here/benchmark/install-check/notes-$m.ts" 2>/dev/null || true
done
cd "$here"; rm -rf "$work"
python3 - <<'PY'
import getpass, json, re
ME = re.compile(r"\b" + re.escape(getpass.getuser()) + r"\b")          # the login name turns up as the owner in file listings
# Keep what bears on the question and nothing about the machine: the first record of a session lists every skill,
# plugin and folder the person running this has, so it is cut down to the model, the version and whether this
# skill was among those offered. Home and temporary folders elsewhere are written as ~ and /tmp, and the login name as user.
def tidy(text): return ME.sub("user", untidy(text))
def untidy(text): return re.sub(r"(/private)?/var/folders/[^/\\\"]+/[^/\\\"]+/T", "/tmp", re.sub(r"/(Users|home)/[^/\\\" ]+", "~", text))
for m in ("haiku", "opus"):
    kept = []
    for line in open(f"benchmark/install-check/{m}.jsonl"):
        try: e = json.loads(line)
        except Exception: continue
        if e.get("type") == "system" and e.get("subtype") == "init":
            offered = [x for k in ("skills", "slash_commands") for x in (e.get(k) or []) if "bunnyhug" in str(x)]
            e = {"type": "system", "subtype": "init", "model": e.get("model"), "claude_code_version": e.get("claude_code_version"), "cwd": e.get("cwd"),
                 "permissionMode": e.get("permissionMode"), "skills": sorted(set(map(str, offered))), "note": "cut down by install-check.sh: the full record lists the machine's other skills, plugins and folders"}
        kept.append(tidy(json.dumps(e)))
    open(f"benchmark/install-check/{m}.jsonl", "w").write("\n".join(kept) + "\n")
out = []
for m in ("haiku", "opus"):
    offered = loaded = False; first = None; cost = None
    for line in open(f"benchmark/install-check/{m}.jsonl"):
        try: e = json.loads(line)
        except Exception: continue
        if e.get("type") == "system" and e.get("subtype") == "init": offered = any("bunnyhug" in str(x) for k in ("skills", "slash_commands") for x in (e.get(k) or []))
        if e.get("type") == "assistant":
            for c in e["message"].get("content", []):
                if c.get("type") == "tool_use":
                    first = first or c["name"]
                    loaded = loaded or (c["name"] == "Skill" and c["input"].get("skill") == "bunnyhug")
        if e.get("type") == "result": cost = e.get("total_cost_usd")
    out.append(f"{m}: offered to the session {offered}; loaded {loaded}; first tool call {first}; cost ${cost:.3f}")
open("benchmark/install-check/summary.txt", "w").write("\n".join(out) + "\n")
print("\n".join(out))
PY
