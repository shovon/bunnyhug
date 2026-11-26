# Picking this work up again

Written 2026-11-24, when the Claude Code session was moved out of a temp folder.

## Resume the same conversation

```sh
cd ~/bunnyhug-benchmark
claude --resume 9db5b61e-3788-4e3b-80a6-b97053f69c6b
```

The transcript is in `~/.claude/projects/-bunnyhug-benchmark/`. It is a hard link to
the one under the old temp-folder project, so both names are the same file. If the resume does not
find it, recreate the old folder and resume from there:

```sh
mkdir -p /tmp/tmp.toIUmiwVSN
cd /tmp/tmp.toIUmiwVSN && claude --resume 9db5b61e-3788-4e3b-80a6-b97053f69c6b
```

## If starting a fresh conversation instead

- `README.md` holds every method, pre-registered prediction and result, in order.
- The published report is https://claude.ai/artifact/EEoFsP4apmj4pNijXfBoS6. Its page source is
  `report/index.html`, its data files are `report/*.json`, built by `report/build_report_data.py`.
- Per-run figures for the 80 Haiku runs: `stats/haiku_reliability_runs.csv`.
- The report shows only Bunnyhug v8 and v9 against Ponytail, Ken and the baseline. Drawing-board
  runs (v10 and the targeted tests) stay out of it.

## Where the temp-folder things went

- `temp-workdir-copy/`: the whole old working folder (early harness copies, the first FastAPI
  runs, a pbnotes checkout). Everything that matters was already elsewhere in this folder; this is
  a safety copy and can be deleted.
- `session-scratch/`: the session's scratch files. `session-scratch/preview/` is the page preview
  tooling: `python3 rebuild.py && node clip9.mjs "$PWD"` rebuilds `light.html` from `report/` and
  takes screenshots at 1180 and 400 px.

## State on 2026-11-24, evening

- The report shows Bunnyhug v8, Ponytail, Ken and the baseline. v9 was removed at the author's request.
- Ken has twenty Haiku runs like the other three (`seqbench-runs/ui-20261124-144145`), fully analysed.
- The one-off tasks are shown on Haiku and Opus (`fastapi-benchmark/opus-runs/`, two runs per task); Sonnet is off the page.
- The judges call the API through the `ant` CLI. Its account has a spending limit, which was hit and raised on 2026-11-24.
- The one-off harness now runs from `fastapi-benchmark/harness-as-run`; `temp-workdir-copy/` is not needed by anything.

## The blog post

- The report was added as an appendix to the draft post
  `~/projects/blog.salrahman.com/src/posts/which-codebase-would-an-llm-rather-maintain.md` on 2026-11-24.
  The post stays Markdown: prose and tables are plain Markdown (frozen copies of the report's numbers), and
  each chart is a `<figure class="bb-chart" data-draw="...">` line drawn by
  `public/bunnyhug-benchmark/charts.js` from `data.json` there.
- `python3 report/blog_export.py` regenerates `charts.js` and `data.json` from `report/`. `charts.css` and
  `d3.min.js` (7.9.0, hash checked against cdnjs) in that folder are kept by hand.
- On 2026-11-25 the verdict page ("Judging the Judges") was added to the same post as a second appendix,
  "## Appendix: checking the judges", after the first. `python3 validity/analyze.py && python3 validity/report/build.py
  && python3 validity/report/blog_export.py` regenerates it: it walks the built page (`validity/report/blog_walk.mjs`),
  writes prose and numeric tables as Markdown, turns the three prose tables into lists, rewords the sentences that
  speak of "the post" and "the author", writes `verdict.js` and `verdict.json` beside `charts.js`, and replaces
  everything from that heading to the end of the post. Hand edits below that heading are lost on re-export;
  the last export is kept as `validity/report/blog-appendix.md`. The lollipop chart's styles are at the end of
  `charts.css`. The author calls the middle artifact (Blind Judge Verdict) biased and does not want it in the post.
- The first appendix still shows the Opus figures from before the thirteen builds of 25 November.
- The author asked for every mention of "v8" to be removed from the post (2026-11-25). Both exporters now do it:
  `report/blog_export.py` and `validity/report/blog_export.py` write "Bunnyhug" for "Bunnyhug v8" and `bunnyhug` for
  the `bunnyhug-v8` ids, and stop if a "v8" is left. The first appendix's hand-kept Markdown was edited to match.
  The two notes that Bunnyhug is at its eighth revision, tuned on these tickets, are kept in words.
- The author committed the post and its chart files as `e83da19` on 25 November, before the v8 removal. The
  removal is uncommitted (post, `charts.js`, `data.json`, `verdict.json`). Commit only when asked.
- To check the post without touching the author's running `astro dev`: build with a config in the scratchpad that
  imports the real one and overrides `outDir` and `cacheDir` (`--config` takes a path relative to the blog root).

## The judge-validity experiments (started 2026-11-24, evening)

Four experiments on the 80 Haiku builds, plus a small one on the seven Opus-built repositories. Design,
predictions and results so far are in `README.md` under "Do the blind judges' scores mean anything?". Code and
results are in `validity/`; the results page is https://claude.ai/artifact/Crytf1sCGSvm3bXS1AP65D, built by
`python3 validity/analyze.py && python3 validity/report/build.py` into `validity/report/judging-the-judges.html`.

State on 2026-11-25, 01:35: everything is finished and nothing is running. Judges (60 asks), reading quiz
(28 sessions), neutral maintainer on Haiku-built code (140 sessions), on Opus-built code with Haiku and with
Opus maintaining (35 each), and planted bugs on all 80 repositories. Results and the verdict table are at the
end of `README.md`; the page is at version 6.

To rebuild the page after any change: `python3 validity/analyze.py && python3 validity/report/build.py`, then
republish `validity/report/judging-the-judges.html` to the same artifact.

Things learned the hard way:

- `validity/mutate.py` must not run beside sessions, and no more than three repositories at a time: each test
  file starts servers of its own, and six at once took the load past 75.
- Sessions that run across a sleep of the machine finish, but their cost is not comparable (the prompt cache
  expires). Set them aside and run them again.
- The API account behind `ant` has a spending limit; it was hit again on 2026-11-24 and raised by the author.

## 25 November: Opus builds, the type check, coverage, plain files, regressions (finished 11:45)

Nothing is running. Results and predictions P8 to P20 are at the end of `README.md`; the page is at version 9.

- Thirteen more Opus builds are in `seqbench-runs/ui-20261125-084249` (2 baseline, 4 Ponytail, 4 Ken, 3 Bunnyhug v8),
  so there are 21 Opus builds of the four styles. `seqbench/opus_more.py --resume <run dir>` finishes a cut-off run.
- New scripts in `validity/`, all model-free: `mutate.py --builds opus` (planted bugs, `mutation-opus/`),
  `typecheck_survivors.py` (runs `tsc -b` on bugs the tests let pass, `typecheck[-opus]/`), `reach.py` (did any test
  execute the spot, `reach[-opus]/`), `purity.py` (code in files a plain unit test could call, `purity[-opus]/`).
  `analyze.py` reads all of them; `report/build.py` writes the page.
- The planted-bug test first ignored the type check and so put Bunnyhug last. The author caught this. Every
  planted-bug figure should be quoted as "tests or type check".
- The skill was not changed. A possible trial (handlers replying through a typed status union) is described in the
  conversation but not started.
- Sessions use the claude.ai login; the 5-hour limit cut the builds off once on 25 November.

Things learned the hard way, added: run nothing beside the planted-bug test or the hidden checks, not even a
type-check pass. Two results were disturbed that way on 25 November and had to be scored again.

## The coverage policy (25 November, afternoon): finished 17:05, nothing running

One no-skill session a repository, told to bring unit-test coverage to 100%: 28 Haiku-built repositories with Haiku
maintaining ($5.18), and 19 Opus-built ones with Haiku ($4.58) and with Opus ($25.83). Design, results, incidents
and predictions P21 to P30 are in `README.md` under "The coverage policy". Code: `validity/coverage_policy.py`
(`--builds`, `--maintainer`, `--before`, `--score`, `--second`, `--report`). Cells:
`seqbench-runs/coverage-20261125/` and `coverage-opusbuilt-20261125/`. Planted bugs afterwards:
`validity/mutation-coverage[-opus]/`, `typecheck-coverage[-opus]/`. `analyze.py` reads all of it (`coverage`), and
the page (version 11) has the section "The coverage rule" and "When would Bunnyhug be worth what it costs?".

Short version: the rule is not cheaper to meet in Bunnyhug's code (2 times Ponytail's cost on Haiku, 1.3 times on
Opus), though its code needs the least restructuring; afterwards the three skills catch about the same bugs.

## Guided or unguided edits (25 November, evening): finished 19:35, nothing running

`validity/guided.py` undid each of a ticket's edits in turn on all 101 builds; `validity/guided_harm.py` then ran
the hidden checks on the 14 unnoticed server-side whole-file undos of the rule ticket (Opus builds). Results,
predictions P31 to P35 and one incident are in `README.md` under "Guided or unguided". On the page (version 13) as
"Scattered edits: guided or unguided?". Short version: Bunnyhug's single edits are the best guarded of the four
styles (first on both models and both tickets), Ponytail's the least; whole way-in files rolled back go unnoticed
most often in Bunnyhug's code, but only 2 of 9 such cases changed behaviour, both in one build that left an old
parser beside its replacement.

Another Claude conversation reviewed this thread for the author and suggested a skill change: each way in maps
every operation to a handler or a declared `unsupported(reason)`, checked exhaustively. Not adopted; the author
and I agreed to see the harm check first. Its other suggestion (way-in files never validate) is already in v8.

## Not started, waiting on a go-ahead

- A neutral maintainer asked to bring unit-test coverage to 100% in each repository (about $5 to $10 on Haiku): the direct test of the plain-files figure.
- The neutral maintainer (about $45 with Opus) and the blind judges (about $15 on the API account) on the thirteen new Opus repositories.
- The benchmark report (EEoFsP4...) and the blog appendix still show the Opus figures from before the thirteen new builds.
- Two more runs per task of the one-off tasks on Opus (about $35), only if the contenders look too close to call.
- A held-out app.
- The three later Opus baseline repos (`seqbench-runs/ui-20261123-173703`) have been through the
  gauntlet but not the blind judge, library-shape or test-survival measurements.
