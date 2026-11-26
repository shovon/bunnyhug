#!/bin/sh
# Nineteen one-off tasks on Opus, two runs each, four contenders (README, 2026-11-24). Waits for Ken's Haiku sessions.
B=~/bunnyhug-benchmark; R=$B/fastapi-benchmark/opus-runs
until [ -e $B/seqbench-runs/ken-haiku20.done ]; do sleep 30; done
cd $B/fastapi-benchmark/harness-as-run
export BENCH_RUNS=$R PONYTAIL_TMPL=$B/fastapi-benchmark/fastapi-tmpl KEN_PLUGIN_DIR=$B/contenders/ken-1.5.1-b5214f8 BUNNYHUG_V8_SKILL=$B/bunnyhug-SKILL-v8-neutral-examples.md
TASKS=tmpl-fe-datepicker,tmpl-fe-colorpicker,tmpl-fe-command,tmpl-fe-dropzone,tmpl-fe-wizard,tmpl-fe-rating,tmpl-be-duplicate,tmpl-be-search,tmpl-be-count,tmpl-be-archive,tmpl-be-bulkdelete,tmpl-be-csv,safe-path,critic-email,rate-limit,sql-user,auth-token,csv-sum,cache
# spending watcher: the harness has no cap. Stops the orchestrator once the sessions pass $80; sessions in flight finish.
( while sleep 60; do
    d=$(ls -d $R/2026*/ 2>/dev/null | tail -1); [ -n "$d" ] && [ -e $d/results.json ] || continue
    over=$(python3 -c "import json,sys; print(int(sum((r.get('cost') or 0) for r in json.load(open('$d/results.json'))['results'])>80))")
    [ "$over" = 1 ] && { echo "over \$80: stopping" >> $R/opus-full.log; pkill -f "run.py --task tmpl-fe-datepicker,tmpl-fe-colorpicker.* --models opus --runs 2"; break; }
  done ) &
W=$!
python3 run.py --task $TASKS --arms baseline,ponytail,ken,bunnyhug-v8 --models opus --runs 2 --workers 4 < /dev/null > $R/opus-full.log 2>&1
kill $W 2>/dev/null
touch $R/opus-sessions.done
d=$(ls -d $R/2026*/ | tail -1)
python3 judge.py --run $d < /dev/null > $R/opus-judge.log 2>&1
python3 complete.py --run $d < /dev/null > $R/opus-complete.log 2>&1
touch $R/opus-oneoff.done
