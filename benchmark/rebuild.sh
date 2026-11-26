#!/bin/sh
# Rebuild every statistic and both reports from the saved runs in seqbench-runs/ and fastapi-benchmark/.
# No model is called and nothing is spent. Takes about a minute and a half. The result is out/index.html, and the
# two reports as PDFs beside it.
#
#   ./rebuild.sh            statistics, report data, both reports
#   ./rebuild.sh measure    first take again the slow measurements that read the saved repositories
#                           (library shape, test survival, undo depth: several minutes, still no model)
#
# The saved workspaces are stored as one file (seqbench-runs/histories.bundle). The measurements read them as
# ordinary repositories, so they are put back for the length of the run and removed again at the end.
# KEEP_WORKSPACES=1 leaves them in place.
set -e
cd "$(dirname "$0")"
python3 seqbench/histories.py restore
if [ "$1" = "measure" ]; then
  python3 stats/library_shape.py
  python3 stats/test_survival.py
  python3 stats/undo_depth.py
fi
python3 stats/collect.py
python3 stats/haiku_reliability.py > /dev/null
python3 report/build_report_data.py
python3 validity/analyze.py > /dev/null
python3 validity/report/build.py
mkdir -p out
python3 report/standalone.py out/benchmark-report.html
cp validity/report/judging-the-judges.html out/judging-the-judges.html
python3 report/combine.py
# the same two reports laid out for paper; skipped with a note if Chrome or seqbench's packages are missing
node report/pdf.mjs || echo "PDFs not built: report/pdf.mjs needs Google Chrome and \`npm ci\` in seqbench/"

[ -n "$KEEP_WORKSPACES" ] || python3 seqbench/histories.py clear
