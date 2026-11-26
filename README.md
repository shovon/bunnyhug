# Bunnyhug against Ponytail, Ken and no skill

A benchmark of four ways to steer a coding agent: **Bunnyhug** (a skill),
the **Ponytail** and **Ken** plugins, and Claude Code with no skill at all. Each one builds the same small notes
app over eleven tickets, and the results are measured from outside: hidden checks, cost, what the code looks
like, and what happens when someone else changes it.

The compiled result is one file: **`out/index.html`**. It has two parts, and each is also there as a PDF laid out
for paper (`out/benchmark-report.pdf`, `out/judging-the-judges.pdf`).

- **What the benchmark counted.** Cost, size, failed checks, trap tickets and one-off tasks.
- **Checking the judges.** Whether a model's opinion of a codebase tracks anything measurable, and what the
  measurements say: planted bugs, regressions, unit-testable logic, guided edits, a unit-coverage rule.

Everything was run on 21 to 25 November 2026 with Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5.

## Using the skill

The Bunnyhug skill is [`skills/bunnyhug/SKILL.md`](skills/bunnyhug/SKILL.md). Once this folder is a public
repository it installs with the `skills` tool, which copies it into a project where coding agents find it:

```sh
npx skills add <owner>/<repo>          # then: npx skills update, to get later changes
```

In the benchmark the skill's text was part of every session from the start. Installed this way it is different: an
agent sees the name and description and decides whether to load the rest. [`skills/install-check.sh`](skills/install-check.sh)
tests that, and its records are in [`skills/install-check/`](skills/install-check/). On 26 November 2026, with
version 1.9.0 of the tool: it lists one skill and installs it for Claude Code; given an ordinary coding task with
no mention of the skill, Opus loaded it both times it was tried, and Haiku loaded it once in two. So on a small
model it may sit installed and unused.

## If you doubt it

Everything the reports say comes from files in this folder, and none of it needs a model to check.

| To check | Look at |
|---|---|
| The results as a document | [What the benchmark counted](out/benchmark-report.pdf) and [Judging the judges](out/judging-the-judges.pdf); the same two as one page in `out/index.html` |
| That the numbers come from the saved runs | Run `./rebuild.sh`. It rebuilds every statistic and both reports from the logs and code kept here, in under two minutes |
| What each agent was asked | The eleven tickets in [`seqbench/ui_tickets.py`](seqbench/ui_tickets.py), the trap tickets in [`seqbench/traps.py`](seqbench/traps.py) |
| How a result was judged right or wrong | The hidden checks in [`seqbench/ui_checks.mjs`](seqbench/ui_checks.mjs). Agents never saw them |
| The code an agent actually wrote | `python3 seqbench/histories.py restore`, then any `seqbench-runs/<run>/<cell>/ws`: a git repository tagged after each ticket |
| What a session cost | The `step-N.json` beside each workspace: the session's own record, with its token counts and cost |
| That the skill installed is the skill tested | `cmp skills/bunnyhug/SKILL.md contenders/bunnyhug-v8/SKILL.md` |
| The other contenders, as run | [`contenders/`](contenders/): Ponytail 5.3.3 and Ken 1.5.1, unmodified, with their licences |
| What was predicted before each experiment, and what went wrong along the way | [`history/LOG.md`](history/LOG.md), written as the work went, including the predictions that failed and the results that had to be redone |
| Where the skill loses | Both reports say so: it is never the cheapest, it writes about twice the code of the leanest contender, and on a Haiku-class model it costs about two and a half times as much |

The skill was revised several times against the benchmark's own tickets before the version tested, and the other
contenders met those tickets once. Its earlier revisions are in [`history/skills/`](history/skills/).

## Two ways to replicate

**1. Rebuild the reports from the saved runs.** No model, nothing spent, about a minute:

```sh
./rebuild.sh            # statistics -> report data -> out/index.html
./rebuild.sh measure    # also re-take the slow measurements that read the saved repositories
```

It reads the saved runs, which are in this folder (see "Saved runs" below). Checked on 26 November 2026: every
statistics file and `validity/results.json` come out identical to the published ones.

**2. Run the experiments again.** About $400 of model usage and a day of machine time. The commands are in
"Running it again" below. Read "What is not done yet" first: the statistics scripts still name the original run
folders, so a fresh run can be made today but not yet analysed without editing those names.

## What you need

- macOS. The scripts clone folders with `cp -Rc` and keep the machine awake with `caffeinate`.
- Python 3.13, Node 26 (the app's server and tests run TypeScript directly) and Google Chrome (the hidden checks
  drive a real browser through `playwright-core`).
- Claude Code (`claude`), signed in. Every agent session is a headless `claude -p` run.
- The `ant` command with an API key, for the model judges only.
- Packages, installed once:

```sh
(cd seqbench && npm ci)            # the check runner's browser driver
(cd seqbench/ui_seed && npm ci)    # the packages every workspace is given; agents never install any
```

Then prove the checks before spending anything:

```sh
python3 seqbench/seq.py --suite ui --selftest      # four minutes; the reference app must pass, planted bugs must be caught
```

## Layout

| Path | What it is |
|---|---|
| `skills/bunnyhug/` | The skill, where the `skills` tool looks for it. |
| `contenders/` | The four styles as tested: `bunnyhug-v8/SKILL.md` (the copy the benchmark ran; the same text as `skills/bunnyhug/` on 26 November 2026, and left alone if the skill changes later), `ponytail-5.3.3/` and `ken-1.5.1-b5214f8/` (both MIT, copied in so every run uses the same version). The baseline is no skill. |
| `seqbench/` | The main suite: the eleven tickets (`ui_tickets.py`), the hidden checks (`ui_checks.mjs`), the seed app (`ui_seed/`), the runner (`seq.py`), trap tickets (`traps.py`) and the code gauntlet (`gauntlet.py`). |
| `fastapi-benchmark/` | Nineteen one-off tasks, from Ponytail's own benchmark with the other contenders added (`harness-as-run/`; `changes-to-ponytail-harness.diff` shows what was changed). `workspaces/` holds what the agents wrote and `restore.py` rebuilds them in full. |
| `blind-judge/` | The harness that shows a model several codebases under neutral labels and asks which it would rather maintain. |
| `validity/` | The experiments behind "Checking the judges", one script each, and `analyze.py`, which gathers them into `results.json`. |
| `stats/` | Scripts that turn saved runs into CSV files, and those files. |
| `report/` | Builds the first report from `stats/`; `validity/report/` builds the second. |
| `out/` | The compiled reports. `index.html` holds both; the two PDFs are the same reports laid out for paper (`report/pdf.mjs`). |
| `seqbench-runs/` | Saved runs: logs, scores and `histories.bundle`, the code of every build. See below. |
| `history/` | The full log of methods, predictions and incidents (`LOG.md`, 1,600 lines), the ten other revisions of the skill, side experiments and one-off scripts. |
| `rebuild.sh` | Rebuilds everything that needs no model. |

## Saved runs

`seqbench-runs/` and `fastapi-benchmark/` hold what the sessions produced, about 60 MB in all: each session's raw
output, the scores, and the code every agent wrote. Every measurement that needs no model reads these.

- **The code is kept as one file, `seqbench-runs/histories.bundle`.** Each agent worked in a git repository of its
  own, tagged after every ticket (`step-0` to `step-10`); there are 707 of them, and they repeat each other's
  history. The bundle holds every one's tags and branches in 11 MB. The scripts read the workspaces as ordinary
  repositories, so they are put back when needed and are not tracked:

  ```sh
  python3 seqbench/histories.py restore     # 15 seconds: seqbench-runs/<run>/<cell>/ws, all 707
  python3 seqbench/histories.py clear       # remove them again, if the bundle holds everything in them
  python3 seqbench/histories.py gather      # after new runs: add their workspaces to the bundle
  ```

  `./rebuild.sh` restores them at the start and clears them at the end. Run `restore` yourself before any other
  script that reads the saved builds (`validity/mutate.py`, `guided.py`, `seqbench/gauntlet.py` and the like).
- **The one-off task workspaces are kept as what each agent changed** (`fastapi-benchmark/workspaces/`, 978 of
  them). `python3 fastapi-benchmark/restore.py <run stamp> <dest>` rebuilds a run's full workspaces.
- **Not kept:** copies of the packages, build output and scratch data inside workspaces. All were ignored by each
  workspace's own git and are made afresh whenever code is taken out to be run.

The saved logs are the sessions' own output with one thing changed: the folder the runs were made in, and the
machine's temporary folder, appear as `/bunnyhug-benchmark` and `/tmp`. Nothing else in them was edited.

This was slimmed on 26 November 2026 from 54 GB. Before any original was removed, every workspace was restored from
its kept form and compared with it: tags, branches, every working file. The reports rebuild to the same numbers.

## Running it again

Costs are what the sessions reported in November 2026, rounded. Sessions run through the Claude Code login;
only the judges use the API.

### The benchmark

| Step | Command | Model | Cost |
|---|---|---|---|
| Eleven tickets, twenty builds a style | `python3 seqbench/seq.py --suite ui --arms baseline,ponytail,ken,bunnyhug-v8 --models haiku --runs 20 --workers 6 --budget 60 --session-budget 1` | Haiku | $46 |
| Eleven tickets on Opus | the same with `--models opus --runs 2 --workers 4 --session-budget 5`, then `python3 seqbench/opus_more.py` for thirteen more (5 or 6 builds a style in all) | Opus | $155 |
| Score failed steps a second time | `python3 stats/haiku_rescore.py` | none | |
| Code gauntlet | `python3 seqbench/gauntlet.py <run dir> ...` then `python3 seqbench/gauntlet_second.py <run dir> ...` | none | |
| Trap tickets | `python3 seqbench/traps.py --sources <sequence dir> ...` | Haiku, Opus | $37 |
| Where the rules live (model judge) | `python3 seqbench/judge.py <run dir> --step 8` | Sonnet, API | $15 |
| Library shape, test survival, undo depth | `./rebuild.sh measure` | none | |
| One-off tasks | in `fastapi-benchmark/harness-as-run`: `python run.py --selftest`, `python run.py --all --models haiku,sonnet,opus`, `python judge.py --run <run>`, `python complete.py --run <run>`. It reads where things are from the environment: `PONYTAIL_TMPL=../fastapi-tmpl`, `PONYTAIL_PLUGIN_DIR`, `KEN_PLUGIN_DIR` and `BUNNYHUG_V8_SKILL` pointing into `contenders/`, and `BENCH_RUNS` for the output folder | all three | $72 |
| Statistics and report | `./rebuild.sh` | none | |

A run cut off by a usage limit keeps nothing half-done; `python3 seqbench/seq.py --continue <run dir>` gives each
build the tickets it has not had.

### Checking the judges

Each script's first lines say what it does, how to run it and what it writes.

| Step | Command | Model | Cost |
|---|---|---|---|
| Judges on twenty sets of builds | `python3 validity/judge_many.py` | Sonnet and Opus, API | $39 |
| A maintainer with no skill makes five changes | `python3 validity/maintain.py`, then `--second`; again with `--builds opus --maintainer haiku` and `--maintainer opus` | Haiku, Opus | $30 |
| Reading quiz | `python3 validity/quiz.py` | Haiku | $0.20 |
| Planted bugs | `python3 validity/mutate.py --workers 3`, and `--builds opus` | none | |
| The type check on bugs the tests missed | `python3 validity/typecheck_survivors.py`, and `--builds opus` | none | |
| Did a test run the spot | `python3 validity/reach.py`, and `--builds opus` | none | |
| Logic a plain unit test could call | `python3 validity/purity.py`, and `--builds opus` | none | |
| Undo one edit: does anything notice | `python3 validity/guided.py`, and `--builds opus`; then `python3 validity/guided_harm.py` | none | |
| The unit-coverage rule | `python3 validity/coverage_policy.py --before`, then with no flag, `--score`, `--second`; again with `--builds opus --maintainer haiku` and `--maintainer opus`; then `mutate.py` and `typecheck_survivors.py` with `--builds coverage` and `--builds coverage-opus` | Haiku, Opus | $36 |
| Gather and build | `python3 validity/analyze.py && python3 validity/report/build.py` | none | |

`python3 validity/launch.py <name> "<command>"` starts a long job detached from the terminal, logs it to
`validity/<name>.log` and leaves `validity/<name>.done` when it ends.

## Rules that cost a result when broken

- **Run nothing beside the hidden checks or the planted-bug test.** They start real servers and a real browser.
  Under load a check times out or a suite hangs, and it looks like a fault. Three results had to be scored again.
- **A failure counts only if it fails twice.** Every failed step is scored a second time, alone.
- **A session that runs across a sleep of the machine is not comparable.** It finishes, but its cost is wrong
  because the prompt cache expired. Set it aside and run it again.
- **Predictions come first.** Every experiment's design and predictions were written into the log before it ran;
  `history/LOG.md` has all of them and how they turned out.

## What is not done yet

- **A fresh run cannot be analysed without editing.** `stats/collect.py`, `stats/haiku_reliability.py`,
  `report/build_report_data.py` and `validity/maintain.py` name the November run folders, and
  `validity/analyze.py` lists two Opus builds that ended broken. The fix is one file that maps each experiment to
  its run folders, read by all of them.
- **`validity/repos.json` has no script.** It lists the eighty Haiku builds with their measurements, and was
  made by hand from `stats/haiku_reliability_runs.csv`. Its paths are relative to this folder; `validity/repos.py`
  loads it.
- **The statistics still cover the skill's earlier revisions.** `stats/collect.py` reads their runs too; the
  reports show only the one tested, which the scripts and saved runs call `bunnyhug-v8`.
- **The first report shows Opus figures from before the thirteen later Opus builds.** The second report uses all
  twenty-one.
- **Linux is untested.**
