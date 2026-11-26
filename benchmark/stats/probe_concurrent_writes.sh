#!/bin/sh
# 20 simultaneous `add` commands against one sequence's code at one step; prints how many blocks survive.
#   stats/probe_concurrent_writes.sh seqbench-runs/ui-20261121-165541/ponytail__haiku__0 7
set -e
cell=$(cd "$1" && pwd); step=$2
work=$(mktemp -d); mkdir "$work/code"
git -C "$cell/ws" archive "step-$step" | tar -x -C "$work/code"
cd "$work/code"
for trial in 1 2 3; do
  for i in $(seq 1 20); do node notes.ts --dir "$work/data$trial" add Inbox "block $i" >/dev/null 2>&1 & done; wait
  node notes.ts --dir "$work/data$trial" list Inbox | python3 -c "import sys,json; print('kept', len(json.load(sys.stdin)['blocks']), 'of 20')"
done
rm -rf "$work"
