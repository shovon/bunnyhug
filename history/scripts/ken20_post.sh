#!/bin/sh
# After Ken's twenty Haiku runs (README, 2026-11-24): the same analyses the other 80 runs had.
# Does nothing unless all 20 sequences finished all eleven tickets. Only the judge spends (about $3 to $5).
B=~/bunnyhug-benchmark; L=$B/seqbench-runs
until [ -e $L/ken-haiku20.done ]; do sleep 60; done
d=$(sed -n 's/.*sessions -> .*\/\(ui-[0-9]*-[0-9]*\).*/\1/p' $L/ken-haiku20.log | head -1)
n=$(python3 -c "
import json,glob
print(sum(len(json.load(open(f)))==11 for f in glob.glob('$L/$d/ken__haiku__*/results.json')))")
echo "run $d: $n of 20 sequences have all eleven tickets"
if [ "$n" != 20 ]; then echo "incomplete: analyses not started"; touch $L/ken20-post.done; exit 0; fi
cd $B && python3 stats/haiku_rescore.py > $L/ken20-rescore.log 2>&1
cd $B/seqbench && python3 judge.py ../seqbench-runs/$d --step 8 < /dev/null > $L/ken20-judge.log 2>&1
python3 gauntlet.py ../seqbench-runs/$d --arms ken --step 10 > $L/ken20-gauntlet.log 2>&1
python3 gauntlet_second.py ../seqbench-runs/$d > $L/ken20-gauntlet-second.log 2>&1
cd $B && SURVIVAL_RUNS="[[\"haiku\", \"$d\", \" (h20k)\"]]" SURVIVAL_OUT=$B/stats/ken20_test_survival.csv python3 stats/test_survival.py > $L/ken20-survival.log 2>&1
LIBSHAPE_RUNS="[[\"haiku\",\"$d\",\"h20k\"]]" LIBSHAPE_OUT=ken20_library_shape.csv python3 stats/library_shape.py > $B/stats/ken20_library_shape.log 2>&1
touch $L/ken20-post.done
