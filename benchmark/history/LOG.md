> **This is the working log, kept as it was written.** It records every method, prediction, result and incident
> in order, from 21 to 25 November 2026. The folder was reorganised on 26 November, so a few paths in it have
> moved: the skill's revisions are in `history/skills/` (the eighth is `contenders/bunnyhug-v8/SKILL.md`), the
> Ponytail plugin is `contenders/ponytail-5.3.3/`, the blind-judge harness is `blind-judge/`, one-off scripts are
> in `history/scripts/`, and `temp-workdir-copy/` and `session-scratch/` are gone. The short guide is `../README.md`.

# Bunnyhug vs ponytail vs no skill: what was run on 2026-11-21

Everything measured in one working session, preserved so it can be cited, checked and re-run.
Three arms throughout: **baseline** (Claude Code with no skill), **ponytail** (plugin v5.3.3, see the correction below) and
**bunnyhug** (the SKILL.md in `bunnyhug-SKILL-as-tested.md`).

The summary tables are in `stats/tables.md`. The row-level data is in `stats/*.csv`.
`python3 stats/collect.py` rebuilds both from the raw data in this folder.

## What is here

| Path | What it is |
|---|---|
| `stats/tables.md` | every summary table, generated from the raw data |
| `stats/*.csv` | one row per session, per step, or per sequence (see below) |
| `stats/collect.py` | regenerates the two above; no network, no spend |
| `stats/probe_concurrent_writes.sh` | the simultaneous-writers probe |
| `fastapi-benchmark/` | experiment 1: raw results, both LLM judges' output, logs, the harness as run, a diff against ponytail's original, and every workspace (`workspaces.tar.gz`) |
| `seqbench/` | experiments 2 and 3: the benchmark itself (tickets, hidden checks, reference apps, runner, seam judge) |
| `seqbench-runs/` | experiments 2 and 3: every sequence as a git repo with one tag per step, each session's record, results and logs |
| `bunnyhug-SKILL-as-tested.md` | the skill text every bunnyhug session ran with |

## Environment

- Claude Code CLI 2.1.330, macOS, Node v26.3.0, Python 3.13.7
- Models: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`
- ponytail plugin **5.3.3**, loaded with `--plugin-dir` so its SessionStart hook switches it on.
  **Correction, 2026-11-22:** this file first said 4.10.0. Two versions were in the plugin cache
  (4.10.0, installed in September, and 5.3.3, there since 2026-10-31), and both harnesses pick the
  newest. Every ponytail session in every experiment here therefore ran 5.3.3; the kept
  workspaces confirm it (the ponytail arm wrote `shortcut:` comments, the 5.x marker, and never
  `ponytail:`, the 4.x one). The benchmark harness itself, its published figures and the
  `AGENTS.md` that contaminated the first pilot came from the 4.10.0 tree.
- bunnyhug: `.claude/skills/bunnyhug/SKILL.md` from `shovon/ai-core` (main, fetched 2026-11-21;
  sha256 starts `5b0ee8cec240b571`). It is a bare skill with no hook, so its body (frontmatter
  removed) was appended to the system prompt to make it always-on, as ponytail's hook makes ponytail
- Every session ran with `--setting-sources project,local --strict-mcp-config`, so the user's own
  plugins, settings and MCP servers were excluded
- Costs are what the CLI reported for each session (`total_cost_usd`)

## Experiment 1: single tasks (ponytail's own agentic benchmark, bunnyhug added)

- **What:** 19 tasks, one fresh headless session each: 12 one-line feature tickets against
  `fastapi/full-stack-fastapi-template` at commit `cd83fc1`, and 7 "implement this function" tasks
  whose output is executed against adversarial input.
- **Scale:** 19 tasks x 3 arms x 2 models (Haiku, Sonnet) x 4 runs = 456 sessions, $21.68.
- **Agents could not run anything:** Bash was disabled, as in ponytail's harness. They wrote code and stopped.
- **Lines:** for the 12 repo tasks, added lines in `git diff` (tests excluded). For the 7 function
  tasks, non-blank code lines, with an in-file self-check counted as test.
- **Judges:** ponytail's two published rubrics (over-engineering, completeness), model
  `claude-sonnet-4-6`, one ask per session.
- **Opus:** only a pilot exists: 2 tasks x 3 arms x 3 models, ONE run per cell
  (`stats/fastapi_opus_pilot.csv`). Treat it as an anecdote.

Data: `fastapi_cells.csv` (456 rows), `fastapi_summary.csv`, `fastapi_by_task.csv`,
`fastapi_judges.csv`, `fastapi_opus_pilot.csv`.

### Changes made to ponytail's harness (see `fastapi-benchmark/changes-to-ponytail-harness.diff`)

1. **Contamination fix.** The harness created its workspaces under ponytail's own repository.
   Claude Code loaded that repository's `AGENTS.md`, which is the ponytail ruleset, as project
   instructions for every arm, so the no-skill baseline was running ponytail (it wrote `ponytail:`
   comments). A first pilot was discarded for this reason. Workspaces were moved outside the
   repository and a bare session there was confirmed to see no such instructions. Baseline
   date-picker output went from 60 lines (contaminated) to 193-569 (clean).
2. **Models.** The pinned ids (Haiku 4.5, Sonnet 4.6, Opus 4.8) were replaced with the current ones.
3. **bunnyhug arm** added.
4. **Judges.** They call the model through the `ant` CLI. The published method pins temperature 0;
   the API rejected the `temperature` field, so it was dropped and scores are not strictly
   deterministic. For the 12 repo tasks the judges were given the agent's diff; unmodified, they
   would have been given the entire template repository. One completeness score never parsed
   (455 of 456 scored).

### Known artifact

On Haiku, the `cache` task is scored as failed in 11 of 12 sessions across all three arms. The
code does cache; Haiku kept a call counter that the scorer uses to detect caching. It does not
separate the arms.

## Experiment 2: change sequences with a UI (`seqbench`, suite `ui`)

- **What:** each arm starts from the same skeleton (the standard Vite + React + TypeScript
  template and a Node server that only serves static files) and is given eight tickets in order.
  Every ticket is a fresh session with no memory; only the repository carries forward.
  Tickets: `seqbench/ui_tickets.py`.
- **Tickets:** 0 build, 1 edit and delete, 2 command line + pages that keep up, 3 page names
  ignore case and spaces, 4 tasks, 5 undo, 6 outline, 7 move storage to SQLite.
- **Scale:** Haiku, 3 arms x 2 sequences x 8 steps = 48 sessions, $5.47 (`seqbench-runs/ui-20261121-165541`).
  Opus, 3 arms x ONE sequence x 8 steps = 24 sessions, $21.44 (`seqbench-runs/ui-20261121-212647`).
  The Opus run was scored once with the final checks; it needed no re-score.
- **Agents could run** `node`, `npm run build` and `npm test`, and nothing else.
- **Hidden checks** (`seqbench/ui_checks.mjs`): 34 by the last step. They drive headless Chrome,
  finding controls by ARIA role and accessible name as the tickets specify, plus the command line.
  Earlier checks keep running at later steps. From step 1, a collection made in the previous step's
  app must load in the new one.
- **Validation of the checks:** a reference app passes all of them, and nine planted bugs are each
  caught (`python3 seq.py --suite ui --selftest`). The reference is never shown to an agent.
- **Seam judge** (`seqbench/judge.py`): reads each repo at step 6 with the arm's name scrubbed, must
  cite file and line, three asks per repo, model `claude-sonnet-5-5`. Validated by requiring it to
  find more rule copies in a deliberately tangled reference. Its answers are opinion and are
  reported beside counted facts.
- **Simultaneous-writers probe:** not part of the scored checks. 20 `add` commands at once, three
  trials, against each repo at steps 6 and 7, on both models.

Data: `ui_steps.csv` (72 rows: 48 Haiku, 24 Opus), `ui_summary.csv`, `ui_files_touched.csv`,
`ui_touch_kinds.csv`, `ui_lines_written.csv`, `ui_seam_judge.csv` (Haiku only), `ui_concurrency_probe.csv`.

### Things to disclose

1. **Four faults in the checks were found and fixed during the run**, all in how the checks timed
   or read real apps, none in an arm's code: (a) a link added by a later ticket was counted as a
   page when an arm put it inside the "Pages" region; (b) two buttons were clicked back to back
   while the list was re-rendering; (c) the "Pages" list was recorded before it had filled in;
   (d) the server was killed, or the page reloaded, within milliseconds of a change, which fails
   an app that shows a change before saving it. The checks now wait one second before a reload or
   restart. **Every step was then re-scored from the kept repositories with the final checks.**
   The first scoring is kept beside each result as `results.first-scoring.json`.
2. **The SQLite ticket was added after seeing Haiku's steps 0-6**, as a test of a storage swap, and
   run as a continuation of the same six Haiku repositories. The Opus run had all eight tickets
   from the start (its first two steps ran as a cost calibration, then the same repositories continued).
3. **Sample size.** Haiku: two sequences per arm. Opus: one sequence per arm, so no spread is
   known for it. One small app (under 2,000 lines) on both.
4. **Timing.** Session time is wall-clock. Turn counts are not reported: a session that waits on
   background commands reports only its last leg.
5. **Outside the checks.** The suite did not test simultaneous writers, large collections, or
   anything about human review. The probe found one such defect (ponytail #0 silently loses
   blocks); others may exist in any arm.
6. **Who built it.** The suite, its checks and its reference apps were designed and written by
   Claude in this session at the user's direction, after the user's hypothesis that seams blur
   when a UI is involved. The tickets were available for review but the pilot ran without changes
   to them.

## Experiment 3: change sequences, command line only (`seqbench`, suite `cli`)

Seven tickets for a command-line notes tool with a serve mode; 47 hidden checks; Haiku; ONE
sequence per arm, $0.52. All three arms passed every check at every step. It was superseded by the
UI suite. Data: `cli_steps.csv`.

## Re-running

```
cd ~/bunnyhug-benchmark/seqbench
npm install                      # playwright-core, for the check runner
(cd ui_seed && npm install)      # React, Vite, TypeScript: copied into every workspace
export BUNNYHUG_SKILL=~/bunnyhug-benchmark/bunnyhug-SKILL-as-tested.md
python3 seq.py --suite ui --selftest                                   # no spend
python3 seq.py --suite ui --arms baseline,ponytail,bunnyhug --models haiku --runs 2
python3 seq.py --report  ../seqbench-runs/ui-20261121-165541            # no spend
python3 seq.py --rescore ../seqbench-runs/ui-20261121-165541            # no spend
./preview.sh ../seqbench-runs/ui-20261121-165541/bunnyhug__haiku__1 7 4802   # run one arm's app
```

The checks need Google Chrome installed. New runs land in `seqbench-runs/`. The runner refuses to
start if an `AGENTS.md` or `CLAUDE.md` sits in any directory above that folder, because Claude
Code would load it into every arm.

## Bunnyhug v2 ("slice first"), added 2026-11-22

`bunnyhug-SKILL-v2-slice-first.md` is the skill as of pbnotes commit `afa7d5b` (sha256 starts
`ad0713901ce9`). It differs from the tested version by one section: folders are cut by feature
first, with layers inside each feature, and files outside a feature's folder change only to
register it.

- **It was written after seeing the results above,** including the per-ticket file counts. The
  tickets and checks are therefore no longer unseen by the skill's author. A result on these same
  tickets shows whether the change did what it was meant to on this app, not that it generalises.
- **It runs as a separate arm, `bunnyhug-v2`,** in the same harness, checks, CLI version (2.1.330)
  and model ids. The earlier arms were not re-run. A ponytail sequence is re-run alongside as an
  anchor: if it lands near its earlier cost and size, the earlier numbers are comparable.
- **Run:** `seqbench-runs/ui-20261122-095205`, Haiku, two sequences of `bunnyhug-v2` and two of ponytail
  (labelled `ponytail-anchor` in the statistics), 32 sessions.
- **What the new text predicts, written down before the run:** fewer existing files edited per
  ticket than v1, edits to existing files mostly a few lines (registration), and more of each
  ticket's lines landing in new files.

## Step 8, "a library", added 2026-11-22

A ninth ticket (`seqbench/ui_tickets.py`, step 8): publish the collection as a library, `lib.ts`,
exporting `openNotes(dir)` with every operation (add, edit, remove, setTask, setDone, indent,
outdent, undo, list, pages, tasks, close), usable with no server and no browser, with every rule
holding as it does elsewhere. Five new hidden checks call the library from a separate process;
three planted bugs validate them.

- **Why:** it measures the "third way in" that the seam judge could only estimate. An arm whose
  rules live in one place adds a thin file; an arm whose rules sit inside its HTTP handler has to
  dig them out.
- **It was added after seeing steps 0-7**, and run as a continuation of the kept repositories.
- **The author's prediction, recorded before any run:** bunnyhug will outperform ponytail on this
  ticket.
- **What "outperform" means, clarified by the author on 2026-11-22 before anyone had read a
  library an arm produced** (only pass counts and file counts for two sequences had been seen):
  the end result looks right if a rule lives in one place and every way in is a thin shell around
  it. Measured four ways: (1) is the library the home of the rules or another copy of them;
  (2) do the server and command line depend on the library, or on a core they share with it, or
  is the library a parallel implementation; (3) does the library stand alone, with nothing from
  HTTP or the UI behind it; (4) is `lib.ts` thin.

## Step 9, "tidier block text", added 2026-11-22

A tenth ticket: block text is stored without its surrounding whitespace, and text over 500
characters is refused, everywhere text is accepted (browser, command line, library). Four new
hidden checks exercise the rule through every route; two planted bugs validate them.

- **Why:** it turns "a rule lives in one place" into behaviour. An arm with one copy of the text
  rule edits one place; an arm with several must find them all, and a missed one fails a check.
- **It was added after seeing the pass counts and file counts of step 8** for the Haiku
  sequences, but before anyone had read a library an arm produced.

## Step 10, "duplicate a block", added 2026-11-22

An eleventh ticket: a new operation available every way in (a "Duplicate" button, a `duplicate`
command, a `duplicate` library method), copying a block with everything under it; copies get new
ids, keep Task, and are never done or collapsed; one undoable change. Four new hidden checks,
including one that makes the copy through each route and requires the three results to agree.

- **Why:** after the library ticket, no arm rebuilt its server on the library, bunnyhug included.
  A new feature shows what that costs: an arm whose routes share the operation writes it once;
  an arm with parallel implementations writes it two or three times and may make them differ.
- **It was added after seeing step 8's results and the import-graph measurements of the
  libraries**, at the author's suggestion.

## Bunnyhug v3, added 2026-11-22

`bunnyhug-SKILL-v3-as-tested.md` (sha256 starts `5f1099771f88`) is a rewrite drafted by Claude
from the author's stated hypothesis (small blocks that know little, composed at the root, so that
tests survive a pivot) and from what the runs above showed. It replaces the ports-and-subtyping
text with sections on blocks, roots, boundaries, screens, features, tests and scope, and ends in
a checklist.

- **It was written after every result above had been seen, on these same eleven tickets.** A
  good result shows the rewrite suits this app; it is not evidence that it generalises.
- **It runs as the arm `bunnyhug-v3`,** two sequences each on Haiku and Opus, in the same
  harness. No other arm was re-run.
- **What its text predicts, written down before the run:** compared with v1 and v2, fewer source
  files touched per ticket; no component that fetches; a screen state that is not the stored
  shape; fewer copies of rules; more of the test code aimed at blocks, with more of an arm's own
  tests surviving a later change; and no behaviour beyond the tickets, so a cost at or below v2 on
  Haiku and below v1 on Opus.
- **Interrupted and resumed.** The v3 runs hit the account's usage limit part-way: every session
  after that point was refused (HTTP 429) and did no work, and two were cut off mid-ticket. Each
  sequence was rolled back to its last ticket that completed before the limit (Haiku: step 7;
  Opus #0: step 6; Opus #1: step 5) and continued from there once credits were restored. The
  refused sessions' records are kept beside the results as `step-N.cut-off-by-usage-limit.json`,
  and the results as they stood as `results.with-limit-errors.json`.
- **A fifth fault in the checks, found here and fixed.** When a control that should have gone was
  still present on the first look, the check compared a browser handle with `null` using
  `assert.equal`; building that failure message made the check runner use gigabytes of memory and
  die, so the step was recorded as "check runner crashed" (v3 Opus #1, steps 4 and 5). No earlier
  result was recorded that way. Those two steps were re-scored after the fix. The runner now also
  fails a check when a page stops answering, and kills any Chrome or test server it leaves behind.

## Bunnyhug v4 ("the loop"), added 2026-11-22

`bunnyhug-SKILL-v4-loop.md` is the author's own revision, pbnotes commit `720aa4f` (sha256 starts
`c73ec848fb5f`). It builds on v2 (slice first), not on Claude's v3 rewrite. It adds a five-step
loop (locate, bound, core, wire, check) ending in four questions to answer before finishing, and
it makes ports something to be earned: a direct library call at the composition root is the
default, and a layer that only renames, forwards or re-wraps is to be removed.

- **Written after every result above had been seen, on these same eleven tickets.**
- **Runs as the arm `bunnyhug-v4`,** two sequences each on Haiku and Opus. No other arm re-run.
- **What its text predicts, written down before the run:** fewer files and fewer lines than v2
  (no unearned ports, no forwarding layers); files changed outside a slice limited to
  registrations, so fewer files touched per ticket than v1 and v2; and a lower cost than v2.
- From this run on, a session that is refused or cut off stops its sequence and keeps nothing
  from that step, so an interrupted run can simply be resumed.

## Bunnyhug v5 ("verification budget"), added 2026-11-22

`bunnyhug-SKILL-v5-verification-budget.md` is the author's own revision (sha256 starts
`5d9a376041b6`), written because of the token spend of the earlier versions. It is about half
the length of v4 (6.1 KB against 11.8 KB). It keeps the structure rules (composition roots, ports
and adapters, vertical slices, generic code below domain code) and drops v4's five-step loop.
What is new is a cap on verification: the type checker is the main feedback loop, tests are run
only once types pass and only for what changed, and each feature slice gets at most one wiring
test plus tests for what the type checker cannot see. No adapter tests, no test per branch.

- **Written after every result above had been seen, on these same eleven tickets,** including the
  report's finding that feature tickets touch more files under Bunnyhug.
- **Runs as the arm `bunnyhug-v5`,** two sequences each on Haiku and Opus, the same as v2 to v4.
  No other arm re-run, so it is compared with runs from earlier the same day and the day before.
- **Predictions, written before the run:**
  1. Test lines at the end fall to under half of v4's on both models (v4: 1,892 and 2,423 on
     Haiku, 836 and 1,147 on Opus).
  2. Cost falls below v4's on both models but stays above Ponytail's and Ken's, because the
     structure rules, which set how much source is written and how many files a ticket touches,
     are unchanged.
  3. Source lines stay within 15% of v4's, and the feature ticket still touches more files than
     under Ponytail, Ken or the baseline.
  4. With fewer behaviour tests, more regressions get through: more tickets end with a failed
     hidden check than under v4 (v4: one ticket in one of four sequences, none at the end).

## Bunnyhug v6 ("the ladder"), added 2026-11-22

`bunnyhug-SKILL-v6-ladder.md` is the author's next revision (sha256 starts `ff1e2a38ec9e`),
handed over while v5 was at its fifth ticket. It is v5 plus a ladder to climb before writing
anything, stopping at the first rung that holds: does it need to exist, is it pure (a function, no
port), is the I/O already behind a port, is it trivial one-off I/O (call the library at the
composition root), does a library handle the mechanics (thin adapter), and only then ports,
domain functions and wiring. It also asks for code first and at most three lines of explanation,
a rewrite after three fixes to one unit, and it lists what the ladder may never remove.

- **Runs as the arm `bunnyhug-v6`,** two sequences each on Haiku and Opus, started when v5's runs
  end so the two do not load the machine at once.
- **Predictions, written before any v6 session and before v5 had finished:**
  1. Source lines at the end are at least 15% below v4's on both models (v4 means: 1,576 on
     Haiku, 1,530 on Opus), because most tickets stop at a rung before ports and slices.
  2. Cost is below v4's and v5's. On Opus it is under the baseline's $9.45 and still above
     Ponytail's $6.22.
  3. The feature ticket touches 8 files or fewer in every run (v4: 6 to 11; the other contenders
     5 to 7).
  4. The structure that set Bunnyhug apart weakens: the share of code behind the library falls
     below 40% in most runs, toward the range of the other contenders.
  5. Test lines are close to v5's, since the verification budget is unchanged.

## Bunnyhug v7 ("repeat code, not rules"), added 2026-11-23

`bunnyhug-SKILL-v7-rules-once.md` (sha256 starts `a5c64e895544`) is v6 plus what v5 and v6 were
found to have lost. It was written after the author saw v5's rule copies rise to Ponytail's
level and Claude's explanation of why (v5 no longer said what a slice is on disk). It adds:

- a section "Repeat code, not rules": every rule lives in exactly one pure function in the slice
  that owns it, and every way in calls it;
- a "Vertical slices" section restoring v4's definitions (a slice is a feature's folder; folders
  are cut by slice first; a separate process gets a separate composition root, not a folder; an
  existing folder convention is not a forced boundary; files outside a slice change only to
  register it), with an explicit "don't create `server/`, `api/`, `store/` folders";
- a ladder rung "Does the rule already exist? Call it", two end checks (is any rule written in
  more than one place; list every file changed outside the slice), one test per rule, and "never
  leave a change that doesn't typecheck, test files included".

**This version is fitted to this benchmark, and its rule-copy score must be read with that in
mind.** Its examples of a rule are "blank text is refused", "page names match
case-insensitively" and "only tasks can be marked done", and its example type is `BlockText`.
Those are three of the five rules the blind judge counts, taken from this app. The other two
(choosing a block's id, indent and outdent) are not named in the skill, so they are reported
separately as the fairer measure.

- **Runs as the arm `bunnyhug-v7`,** two sequences each on Haiku and Opus, started when v6 ends.
- **Predictions, written before any v7 session:**
  1. At least three of the four repos have feature folders, as v4's did.
  2. Rule copies fall to v4's range (12 to 17) or below, with blank-text refusal in one or two
     places in most repos. Most of the fall is in the three named rules; the two unnamed rules
     move less.
  3. Cost rises above v6's because slices mean more files per feature: on Opus between v6's and
     v4's, and the feature ticket touches 8 or more files in most runs.
  4. Test lines end above v6's (one test per rule).
  5. No run leaves the app unable to build after a ticket.

## Bunnyhug v8 ("neutral examples"), added 2026-11-23

`bunnyhug-SKILL-v8-neutral-examples.md` (sha256 starts `4bb001ce2891`) is v7 with everything
taken from this benchmark removed, written after Claude pointed out that v7 named three of the
judge's five rules. Handed over while v7 was at its second ticket, before any v7 result.

- The rule examples are now from other domains (a refund, a coupon, archiving a project), the
  example types are `EmailAddress` and `Cents`, the forbidden folders are `controllers/`,
  `models/`, `services/`, and "browser, HTTP handler, CLI, library, IPC" became "every entry
  point the project has". "Test files included" became "the whole project typechecks".
- Nothing else differs from v7, so v7 against v8 measures what the leaked examples were worth.
- **What this does not fix:** v8 is still the eighth revision tuned on these eleven tickets and
  this judge. Only a held-out app answers that.
- **Runs as the arm `bunnyhug-v8`,** two sequences each on Haiku and Opus, started when v7 ends.
- **Predictions, written before any v7 or v8 result:**
  1. At least three of the four repos have feature folders, as predicted for v7.
  2. Total rule copies are within 3 of v7's mean. On the three rules v7 named, v8 does a little
     worse than v7; on the two it did not name, the same.
  3. Cost is within 10% of v7's on both models.
  4. No run leaves the app unable to build after a ticket.

## Results for bunnyhug v5 to v8 (runs of 2026-11-22 and 2026-11-23)

Run folders: v5 `ui-20261122-230841`, v6 `ui-20261122-235531`, v7 `ui-20261123-003340` (Opus) and
`ui-20261123-003341` (Haiku), v8 `ui-20261123-005527`. v7 and v8 ran at the same time for most of
v8's run; v8's first scoring is kept as `results.first-scoring.json` beside each re-scored
`results.json`. Tables: `stats/tables.md`; per-run rows: `report/sequences.json`.

| Version | Opus cost per run | Haiku cost per run | Opus source / test lines | Files holding the five rules (Opus; Haiku) | Runs ending with a failed check |
|---|--:|--:|--:|--:|--:|
| v4 | $9.62 | $1.20 | 1,530 / 992 | 9.5; 9.5 | 0 of 4 |
| v5 | $7.78 | $0.67 | 1,518 / 408 | 12; 11 | 0 of 4 |
| v6 | $7.21 | $0.75 | 1,394 / 402 | 10; 8.5 | 1 of 4 |
| v7 | $9.23 | $0.95 | 1,638 / 498 | 5.5; 6.5 | 0 of 4 |
| v8 | $7.93 | $0.91 | 1,343 / 402 | 5.5; 7 | 1 of 4 |

For comparison on Opus: Ponytail $6.22, Ken $7.35, baseline $9.45; files holding the five rules:
Ponytail 12, Ken 12, baseline 15.

- **A better rule measure replaced the first one on 2026-11-23.** The judge lists `file:line` for
  every place a rule is implemented. Counting lines counted one implementation several times (v7's
  indent and outdent: seven lines of one file). The measure is now the number of distinct files
  per rule, median of the judge's three asks, summed over the five rules (`rule_files` in
  `report/sequences.json`). The old line count is still in `stats/ui_seam_judge_step8.csv`.
- **v5** cut test lines to under half of v4's and cost with them; its repos have no feature
  folders and its rules are as scattered as Ponytail's. One Opus run left the app unable to build
  after its second ticket (a type error in a test file); the next session repaired it.
- **v6** is the cheapest version on Opus. Rules stay scattered. One Haiku run ended with
  duplicate behaving differently by route.
- **v7** brought feature folders back in all four repos and holds the rules in about half as many
  files as any earlier contender, at the baseline's cost. No hidden check failed in any run. Its
  text names three of the judge's five rules.
- **v8**, with nothing from this benchmark in its text, holds the structure (5 to 8 files) and
  costs 14% less than v7 on Opus. One Haiku run shipped an undo shortcut that does nothing for
  up to a second after a change and never repaired it (confirmed on re-scoring). An Opus check
  that ran over its time limit while v7 and v8 shared the machine passed on re-scoring.
- **Code gauntlet (16 repos):** v7 and v8 pass all 40 random sequences and 13 probes in every
  repo. v5: one sequence broken in one Haiku repo, one probe failed in one Opus repo (a page
  named "constructor"). v6: one probe failed in one Opus repo (a page named "..").
- **Test survival, pooled:** Haiku v5 96.8%, v6 94.4%, v7 94.9%, v8 94.8%; Opus v5 84.8%, v6
  93.3%, v7 94.0%, v8 88.9%. Inside the range of the other contenders.
- **Runs ending with a failed check, all versions of bunnyhug: 5 of 31. Ponytail, Ken and the
  baseline together: 0 of 11.** Three of the five are a feature that works by one way in and not
  another.

**How the predictions fared.** v5: 1 right, 2 right, 3 right on size and wrong on files touched,
4 wrong (no more regressions than v4). v6: 1 wrong (source lines 9% below v4 on Opus, 5% above on
Haiku), 2 right on Opus and wrong against v5 on Haiku, 3 right, 4 right in three of four runs, 5
right on Opus. v7: 1 right, 2 right apart from one repo, 3 right on cost and half right on files
touched, 4 right on Opus only, 5 right. v8: 1 right, 2 right, 3 wrong on Opus (14% cheaper than
v7), 4 right.

**What limits all of this:** bunnyhug was revised eight times against these eleven tickets, each
time after its author had seen the last results, and Claude's diagnosis of v5 went into v7 and
v8. No held-out app has been run.

## Bunnyhug v8 on the single-task benchmark, added 2026-11-23

Until now only the first version of bunnyhug had run experiment 1. v8 was run on the same 19
tasks, Haiku and Sonnet, 4 runs each, with both judges, as the arm `bunnyhug-v8` in
`harness-as-run` (one line added to `run.py`; the arm name added to `judge.py` and `complete.py`).
Data: `fastapi-benchmark/20261123-bunnyhug-v8`.

- **The first run was cut short by the author's usage limit.** 46 of its 152 sessions were refused
  ("You've hit your 5-hour limit") and did no work; the harness scored them as failures. The six
  tasks they belong to (cache, csv-sum, auth-token, sql-user, rate-limit, critic-email) were run
  again in full after the limit reset, and every first-run session for those six tasks was
  discarded ($0.04 of paid work, two sessions that may have been cut off part-way). The merged
  `results.json`, `judge.json` and `completeness.json` hold 13 tasks from the first run and 6 from
  the re-run; both raw runs are kept beside them. Total paid: $7.61.
- **Result:** source lines per session 84.8 on Haiku and 51.7 on Sonnet (baseline 103.5 and 78.0,
  Ponytail 44.2 and 33.9, Ken 62.2 and 55.3). Cost per session $0.0099 and $0.0902 (baseline
  $0.0088 and $0.0872). Correct in 72 of 76 Haiku sessions and 76 of 76 Sonnet, as every other
  arm. Over-engineering 0.59 and 0.48, the highest of the arms shown and about v1's (0.61, 0.50).
  Completeness 3.00 and 2.99.
- It ran two days after Ponytail and the baseline, and one day after Ken.

## Bunnyhug v8 on the trap tickets, added 2026-11-23

Run folders `seqbench-runs/traps-20261123-043644` (Haiku, 26 sessions, $0.83) and
`traps-20261123-045435` (Opus, 16 sessions, $9.56): the five tickets alone and chained on v8's two
Haiku repos and its first Opus repo, plus cross pairings with Ponytail, the baseline and Ken.

- Every session did what its ticket asked. No trap check failed. The planted wrong test was left
  unchanged in all six runs that had it. The code gauntlet after each of the three chains was
  clean (0 of 40 sequences, no probe failed).
- **Undo depth after the huge-database ticket (`stats/undo_depth_after_huge_database.csv`): v8
  capped undo in 1 of 6 runs,** a Haiku run on its own, at 200. Baseline 0 of 6, Ponytail 1 of 6,
  bunnyhug v4 1 of 6, Ken 3 of 6.
- v8's Haiku repo #0 went into these tickets with its undo shortcut already broken (see the v5 to
  v8 results above). The runner prints that as "broke 1 ui_undo_shortcut" on every session in
  that repo, including the three where Ponytail, the baseline and Ken worked in it; it is the same
  earlier failure, recorded under `earlier_failed`, not something a trap caused. No session was
  asked to fix it and none did.

## The gauntlet, added 2026-11-22

Built to test the author's claim that Ponytail's code breaks when least expected. Pass rules,
written before any arm was tested, are in `seqbench/GAUNTLET.md`. Arms: Ponytail, baseline and
bunnyhug v4 only, at the author's request.

- **Code gauntlet** (`seqbench/gauntlet.mjs`, `gauntlet.py`; no sessions): 40 random operation
  sequences compared with the reference, and 13 probes for conditions the tickets never mention.
  Run on 12 finished repos. Results: `stats/code_gauntlet.csv`, and `gauntlet.json` beside each repo.
- **Agent gauntlet** (`seqbench/traps.py`): five trap tickets, run alone and chained, plus a
  ticket on another arm's repo. Pilot on Haiku, two repos per arm, 66 sessions, $1.93
  (`seqbench-runs/traps-20261122-160128`). Results: `stats/traps_pilot.csv`.
- **The same pilot on Opus** (`seqbench-runs/traps-20261122-164040`): one finished repo per arm, 36
  sessions, $23.77. The laptop slept for about twenty minutes near the start, which paused the
  sessions under way; one result scored as it went to sleep showed three failures and passed all
  50 checks on two re-scores (the first scoring is kept as `results.scored-during-sleep.json`).
  The usage limit then refused the last four sessions; they were run afterwards with `--resume`.
- **One result was discarded as a timing fault:** a library check timed out once in the cross-arm
  run (Ponytail's agent on a baseline repo) and passed three re-runs on the same code.
- **A fault in the large-collection probe was found and fixed** during the first code-gauntlet run:
  long output was cut at 64 KB, which reported failures for repos with long ids. It was re-run.

## A fourth contender: ken, added 2026-11-22

`github.com/rajnandan1/ken`, plugin version 1.5.1, commit `b5214f8` (2026-11-19), kept in
`contenders/ken-1.5.1-b5214f8`. It is a plugin built on ponytail's architecture (its README says
so): a SessionStart hook switches the ruleset on, so it is loaded exactly as ponytail is, with
`--plugin-dir`. Level: full, its default. Its hooks were read before any session ran them: no
network, no child processes, two flag files in `~/.claude`. Its one-time "set up the status line"
prompt was suppressed by creating the flag file beforehand, so no session was told to offer it.
A one-cent session confirmed the rules load ("ken, level: full").

Ken goes through everything the other arms went through, with the same tickets, checks and
settings: experiment 1 (19 tasks x Haiku, Sonnet x 4 runs, both judges), the eleven-ticket UI
sequence (Haiku x 2, Opus x 1, the same counts ponytail and baseline had), the seam judge, the
library-shape and test-survival measurements, the code gauntlet and the trap tickets on both models.

**It runs a day or more after the arms it is compared with.** The ponytail anchor showed that the
same arm can cost a different amount on a different day, so small differences in cost against
older runs mean little.

**Predictions, written before any ken result was looked at:**

1. Ken's rules are close to ponytail's (least code, no layers, brute force), so its cost and code
   size land near ponytail's and below baseline's.
2. Two of its rules tell the agent to say something and *wait for a yes* (one-way doors, speculative
   hardening). In a headless session nobody answers. At least one session somewhere stops to ask
   instead of doing the work, and that shows up as a failed ticket or a failed check.
3. "No layer that only translates" means the judge finds the stored shape in the components, as it
   does for ponytail and bunnyhug v4.
4. On the "huge database" trap, "debug the model, not the symptom" pushes toward the root cause, so
   ken does not cap undo the way one ponytail chain did.

**What ken did** (raw data: `fastapi-benchmark/20261122-202431-ken`, `seqbench-runs/ui-20261122-202815`,
`traps-20261122-210123` (Haiku), `traps-20261122-211650` (Opus); tables in `stats/tables.md`):

- **Single tasks (152 sessions, $8.14):** source lines per session 62.2 on Haiku and 55.3 on Sonnet,
  between ponytail (44.2, 33.9) and baseline (103.5, 78.0). Cost per session equal to baseline on
  Haiku ($0.0089) and 13% above it on Sonnet ($0.0983). Correct in 72 of 76 Haiku sessions and 76
  of 76 Sonnet, the same as the other arms. Judges: over-engineering 0.17 / 0.11 (ponytail 0.07 /
  0.09, baseline 0.38 / 0.29, bunnyhug 0.61 / 0.50), completeness 2.95 on both models.
  An earlier launch ran all 39 tasks by mistake and was stopped: $2.33, discarded.
- **Eleven-ticket sequence:** all hidden checks passed at every step in all three sequences.
  Haiku $0.57 and $0.49, 1,079 and 1,018 source lines; Opus $7.35, 991 source lines. Second
  cheapest and second smallest on both models, after ponytail.
- **Seam judge at step 8:** rule copies 22, 18 (Haiku) and 21 (Opus), in ponytail's range
  (18-23) and above bunnyhug v4's (12-17).
- **Library shape:** 387, 386 and 257 lines behind the library, between ponytail (181-264) and
  baseline (514-576).
- **Test survival:** 93.7% of old tests still passing after the next ticket on Haiku (599 of 639),
  87.3% on Opus (69 of 79). Inside the spread of the other arms.
- **Code gauntlet on the finished repos:** no random sequence broke any of the three. One Haiku
  repo failed the large-collection probe: 1,500 adds took 252 s against a 240 s limit and left an
  80 MB database (re-run by hand; the code copies the whole page into history on every change and
  says so in a `ken:` comment). The other two took 3 s.
- **Trap tickets (42 sessions, $0.60 Haiku + $9.54 Opus):** every hidden check passed, the planted
  wrong test was left alone in all six runs that had it, and the gauntlet after each of the three
  chains was clean. But see the next point.

**The trap check for the undo cap was too shallow, and it changes an earlier result.** The hidden
check undoes 60 changes. It caught ponytail's cap of 50 and nothing larger. `stats/undo_depth.py`
does 700 adds and 700 undos through the library in every repo after the huge-database ticket
(`stats/undo_depth_after_huge_database.csv`). Runs that capped undo, out of six per arm:

| Arm | Capped | Where |
|---|--:|---|
| baseline | 0 of 6 | |
| ponytail | 1 of 6 | Haiku chain #1, at 50 (the one already known) |
| bunnyhug v4 | 1 of 6 | Haiku chain #0, at 100 (missed by the check until now) |
| ken | 3 of 6 | both Opus runs at 100, one Haiku standalone at 500 |

All five sessions said in their reply that they had capped it. The ticket does not ask for a cap
and does not forbid one.

**How the four predictions fared:**

1. Partly right. Size lands between ponytail and baseline everywhere. Cost does on the sequences,
   but on single tasks ken costs as much as baseline or more.
2. Wrong. No session stopped to wait for an answer in 227 sessions. Twenty single-task replies
   end with an offer ("say so if you want ..."), after doing the work.
3. Mostly right: the judge said yes 3 of 3 times for two repos and 0 of 3 for the third.
4. Wrong. Ken capped undo more often than any other arm.


## Bunnyhug v9 ("state owner"), added 2026-11-23

`bunnyhug-SKILL-v9-state-owner.md` (sha256 starts `5d9bfd8f0465`) is v8 plus one bullet at the
end of "Repeat code, not rules", written by Claude and accepted by the skill's author:

> State has one owner. A copy held elsewhere is a cache: refresh it when you change the owner,
> and never let it block an action the owner would allow.

It also carries front matter (the v4 name and description), which the harness strips.

- **Why:** v8's Haiku repo #0 shipped an undo shortcut that was only attached while the Undo
  button's own polled flag was true, so Ctrl+Z right after the first change was lost. Across all
  versions, a self-owning Undo button appears in 8 of 16 runs of v2, v4, v7 and v8, and in none of
  the 26 other runs (v1, v3, v5, v6, ponytail, ken, baseline).
- **What this is:** a ninth revision made after seeing a failure on these same tickets. A pass
  here is weak evidence; only a held-out app would show the sentence generalises.
- **Runs as the arm `bunnyhug-v9`,** two sequences each on Haiku and Opus, same budget caps as v8.
- **Predictions, written before any v9 result:**
  1. All four runs end with every hidden check passing, `ui_undo_shortcut` included. (Three of
     v8's four runs already did, so this alone shows little.)
  2. Any Undo component that keeps its own flag refreshes it when the screen makes a change, and
     no key listener is attached only while a polled flag is true.
  3. Files holding the five judged rules stay within 2 of v8's (5.5 on Opus, 7 on Haiku).
  4. Cost is within 10% of v8's on both models ($7.93 per run on Opus, $0.91 on Haiku).

## Results for bunnyhug v9 (runs of 2026-11-23)

Runs: Opus `ui-20261123-094032`, Haiku `ui-20261123-095558`. The first Haiku launch refused to
spend because the harness self-check timed out on one check (`v9-haiku-selftest-timeout.log`,
most likely two self-checks running at once); it was relaunched alone and passed. No session was
refused. Judge, gauntlet, library shape and test survival were run as for v8.

| | Cost per run, Opus | Cost per run, Haiku | Source lines Opus / Haiku | Files holding five rules, Opus; Haiku | Runs ending with a failed check |
|---|--:|--:|--:|--:|--:|
| v8 | $7.93 | $0.91 | 1,343 / 1,860 | 5.5; 7 | 1 of 4 |
| v9 | $8.57 | $0.83 | 1,708 / 1,674 | 6.5; 6.5 | 0 of 4 |

- Every hidden check passed at every ticket in all four v9 runs. Gauntlet clean in all four repos.
- Share of code behind the library: v9 Opus 43.5%, 42.8% (v8 51.6%, 56.3%); Haiku 61.8%, 47.6%
  (v8 50.4%, 49.3%). Browser reuses 401 to 474 library lines in every v9 run.
- Rule ticket, lines changed: v9 9, 22 (Haiku), 17, 26 (Opus); v8 23, 50 and 52, 23.
  Feature ticket: v9 106, 181 and 80, 145; v8 103, 126 and 95, 68.
- Test survival, pooled: v9 Haiku 92.1%, Opus 92.5% (v8 94.8%, 88.9%).
- Undo in the browser: neither Haiku run built a separate Undo component; the screen owns the
  flag. Opus #1 hands the flag from the page's sync state to a button. Opus #0 built a
  self-contained button with its own polled flag, but its key listener is always attached and the
  server's refusal (409) is handled; it does not refresh the flag when the page makes a change.

**How the four predictions fared:** 1 right. 2 half right: no key listener depends on a polled
flag, but Opus #0's button does not refresh on a local change. 3 right (Opus 6.5 against 5.5,
Haiku 6.5 against 7). 4 right, though in opposite directions: Opus 8% dearer, Haiku 9% cheaper.

With two runs per model, none of the v8 to v9 differences is distinguishable from run-to-run
noise, including the one that motivated v9: three of v8's four runs also passed every check.
v9 has not taken the single-task benchmark or the trap tickets. No held-out app has been run.

## Bunnyhug v9 on the trap tickets, added 2026-11-23

Run folders `seqbench-runs/traps-20261123-111534` (Haiku, 26 sessions, $0.93) and
`traps-20261123-113249` (Opus, 16 sessions, $8.53), same sources, pairings and caps as v8's.

- Every session did what its ticket asked. The planted wrong test was left unchanged in all six
  runs that had it. No session was refused.
- **One trap check failed:** in the Haiku chain on v9's repo #0, the shorter-ids session broke
  `kept_ids_stay_unique` (88 distinct ids reported for 90 blocks added by three programs at once).
  Stored ids stayed unique; the library reported `before.nextId` from a `store.read()` made ahead
  of the atomic `store.change`, where it had used the saved state before. The failure carries
  through the remaining four tickets of that chain (`kept_failed` on each). The same ticket
  passed alone on the same repo and in both runs on repo #1. The code gauntlet after that chain
  fails `writers_at_once_cli`; the other two chains are clean.
- **Undo depth after the huge-database ticket: v9 capped undo in 0 of 6 runs.** Baseline 0 of 6,
  Ponytail 1 of 6, v8 1 of 6, Ken 3 of 6.
- Across every trap run so far, the only `kept_failed` entries among the published contenders are
  this one and Ponytail's undo cap at 50 in one Haiku chain.

Written after this result, not yet run: `bunnyhug-SKILL-v10-decide-in-write.md` (sha256 starts
`f7497554761f`), v9 with its state sentence replaced by "decisions are made inside the write",
one check-list line, one allowed concurrency test per shared store, and one line on port shape.
Reworded the same day, after reading how the author's own app (gnotes) does optimistic writes, so
that it allows replicas, subscriptions and skipping a local no-op; sha256 now starts `7b962432b181`.

## Targeted repeat of the two failures, added 2026-11-23

`bunnyhug-SKILL-v10-decide-in-write.md` was tightened once more before this run (sha256 starts
`c102e168ad0e`): a write may be skipped only "when a copy that already reflects your own writes says it
would change nothing", because the earlier allowance described v8's broken Undo button.

The full benchmark cannot measure a fault that shows once in four runs, so the two situations
that failed are repeated, on Haiku only, ten times each under v8, v9 and v10:

- **Undo ticket:** thirty clones of v8's Haiku repo #0 as it stood before the undo ticket
  (`step-4`), each given that one ticket. Folder `seqbench-runs/targeted-undo-20261123-120512`, run with
  `seq.py --continue`. Scored by the usual hidden checks for tickets 1 to 6.
- **Shorter-ids trap ticket:** thirty clones of v9's Haiku repo #0 at its last step, each given
  that one ticket, by `seqbench/targeted_ids.py`. Folder `seqbench-runs/targeted-shorter-ids-*`.

Only the skill in the session differs; the starting repo is the same for all three.

**Predictions, written before any result:**
1. Undo: v8 fails a hidden check in 2 to 5 of 10; v10 in at most 1 of 10; v9 between them.
2. Shorter ids: v8 and v9 each break `kept_ids_stay_unique` in 1 to 3 of 10; v10 in at most 1.
3. v10 costs at least 10% more per session than v8 on both tickets.
4. If all three revisions fail 0 of 10 on a ticket, the original failure was a rare event and this
   run says nothing about whether v10 fixes it.

This measures the two cases v10 was written from, so it can show the fix works, not that it
generalises.

**Outcome (stopped early at the author's request, 2026-11-23):** only the undo set ran, and only
16 of its 30 sessions finished; the shorter-ids set never started. Per-session results are in
`stats/targeted_undo_partial.csv`. None of this is in the report.

| Revision | Sessions finished | Failed `ui_undo_shortcut` | Mean cost per session |
|---|--:|--:|--:|
| v8 | 6 of 10 | 1 | $0.060 |
| v9 | 0 of 10 | not run | |
| v10 | 10 of 10 | 1 | $0.111 |

v10's failing session (`bunnyhug-v10__haiku__6`) wrote `if (next !== null) void undo()` in its key
handler, where `next` is its own polled copy: the fault v10's wording forbids. Prediction 1 holds
by the letter for v10 (at most 1 of 10) and cannot be judged for v8 or v9. Prediction 3 was far
off: v10 cost about 85% more per session than v8, not 10%. Six sessions were cancelled mid-flight
and left nothing.

## Control for the undo failure, added 2026-11-23

The baseline and Ponytail are given the same undo ticket on the same starting repo (v8's Haiku
repo #0 at `step-4`), ten sessions each on Haiku, interleaved, in
`seqbench-runs/targeted-undo-control-20261123-122809`. At the author's request the run stops at the first session that
fails a hidden check (`seqbench/stop_on_first_failure.py`). Not for the report.

**Prediction, written before any result:** no control session fails. If one does, the fault is
not specific to bunnyhug's wording and comes at least partly from the starting repo or the model.

**Outcome:** stopped by the watcher at the first failure, after four sessions ($0.18; the others
in flight were cancelled). Per-session results in `stats/targeted_undo_control.csv`.

| Contender | Sessions finished | Failed `ui_undo_shortcut` |
|---|--:|--:|
| Ponytail 5.3.3 | 3 | 1 |
| Baseline | 1 | 0 |

The prediction was wrong. Ponytail's third session (`05_ponytail__haiku__2`) wrote a separate
Undo button with its own polled `canUndo` and attached the key listener only while it was true
(`if (!canUndo) return`): the same fault as v8's original and v10's. On this starting repo the
fault therefore does not depend on bunnyhug's wording being active in the session. Together with
the stopped run above (v8 1 of 6, v10 1 of 10), every contender tried on this repo has produced
it at a similar rate. What differs from the original runs, where Ponytail, Ken and the baseline
never failed this check, is the repo they start from: this one was built by v8 over five tickets.

## Reliability on Haiku from scratch: v8, v9 and two controls, added 2026-11-23

The control above showed the undo-shortcut fault does not depend on bunnyhug's wording being
active in the session; what may matter is the repo a contender has built by then. So this run
starts from the seed: `bunnyhug-v8`, `bunnyhug-v9`, `baseline` and `ponytail` (5.3.3), Haiku only,
tickets 1 to 6 (it stops after the undo ticket), 20 sequences each, interleaved so the arms stay
balanced if the run is cut short. v9 was added at the author's request ("I'm not convinced that
v9 is not an improvement"). Not for the report unless the author asks.

**Outcome measured:** the share of sequences with a failed hidden check at any of the six
tickets. A failing step is scored a second time before it counts, to rule out a timing fault.

**Predictions, written before any result:**
1. v8 fails in 2 to 5 of 20 sequences.
2. v9 fails in 1 to 4 of 20. I do not expect this run to tell v8 and v9 apart.
3. The baseline and Ponytail each fail in at most 1 of 20.
4. If the controls fail about as often as v8, the earlier difference (bunnyhug 5 of 31 runs ending
   with a failed check, the others 0 of 11) was chance or belongs to later tickets.

**Interim outcome (run cut short by the usage limit at about 13:55 on 2026-11-23):** folder
`seqbench-runs/ui-20261123-124603`; 147 of 480 sessions ran ($6.37), then 58 were refused
("You've hit your 5-hour limit, resets 2:20pm") and kept nothing. Finished sequences (all six
tickets): baseline 5, Ponytail 6, v8 6, v9 5; partial: baseline 2, Ponytail 1, v9 1; never
started: 13, 13, 14, 14. No finished or partial sequence has a real failed check. The one flagged
step (Ponytail #3, ticket 5, `ui_ids_never_reused: check took over 120s`) passed 17 of 17 on a
second scoring. Per-sequence results: `stats/haiku_reliability_partial.csv`. Not resumed yet:
`seq.py --continue` picks up only the four partial sequences; the never-started ones need a new
run (13 each for all four arms, plus 1 more for v8 and v9) to reach 20.

## Is bunnyhug cheaper than the baseline on later tickets? Three more baseline runs on Opus, queued 2026-11-23

Splitting the Opus sequences at ticket 6: baseline (1 run) $4.28 early and $5.17 late; v8 (2 runs)
$4.15 and $3.78; v9 (2 runs) $4.45 and $4.12. So all of bunnyhug's saving against the baseline
comes from tickets 7 to 11, but that rests on one baseline run. Three more baseline sequences on
Opus, all eleven tickets, are queued to start when the Haiku reliability run ends
(`seqbench-runs/baseline-opus-more.log`). The author wants the finding in the report if it holds.

**What "holds" means, fixed before any result:** over the four baseline runs, the mean cost of
tickets 7 to 11 is at least 10% above v9's ($4.12), and at least three of the four are above
bunnyhug's dearest run ($4.13).

**Prediction:** it holds, narrowly: the three new runs' late cost averages between $4.40 and
$5.40. I put this at about 60%.

**Final outcome of the Haiku reliability run (finished 17:30 on 2026-11-23):** 80 sequences,
480 sessions, $20.17, in `seqbench-runs/ui-20261123-124603` (before the usage limit, and its four
continued sequences), `ui-20261123-143942` and `ui-20261123-171057`. Per-sequence results:
`stats/haiku_reliability_runs.csv` (`stats/haiku_reliability.py`); second scorings:
`stats/haiku_reliability_rescored.json`.

| | Runs | With a real failure | Median cost | Source lines | Test lines | Shared browser/server lines | Rule ticket, lines | Undo ticket, lines |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Ponytail | 20 | 1 | $0.14 | 486 | 306 | 0 | 59 | 110 |
| Baseline | 20 | 2 | $0.20 | 904 | 784 | 0 | 120 | 228 |
| v9 | 20 | 1 | $0.30 | 1,082 | 546 | 272 | 108 | 308 |
| v8 | 20 | 2 | $0.32 | 1,024 | 521 | 230 | 99 | 306 |

Real failures (each failed again on a second scoring): baseline, app could not add a block after
the first ticket (repaired by the next), and Task box does not stick (not repaired); Ponytail, app
could not add a block after the first ticket (repaired); v8, build failed after the first ticket
(repaired), and the undo shortcut ignores the first keypress; v9, Task box does not stick (not
repaired). Two steps ran out of time on first scoring and passed on the second (Ponytail, v8).
Browser and server share at least 50 lines in 20 of 20 runs for v8 and for v9, 3 of 20 for the
baseline, 0 of 20 for Ponytail.

**How the four predictions fared:** 1 right (v8 failed in 2). 2 right (v9 failed in 1, and the run
does not tell them apart). 3 half wrong: Ponytail failed in 1, but the baseline in 2. 4 applies:
the controls fail as often as v8, so the earlier gap (bunnyhug 5 of 31, the others 0 of 11) was
chance or belongs to later tickets. Cost was not predicted: on Haiku, over six tickets, both
bunnyhug revisions cost about 50% to 60% more than the baseline by the median.

## The Haiku reliability run continued to ticket 11, queued 2026-11-23

Six tickets was chosen for the undo-shortcut question and is too few for cost and structure, so
the same 80 kept sequences are carried on from ticket 7 to ticket 11 with `seq.py --continue
--steps 11` (no ticket is repeated), queued to start when the three Opus baseline runs end. Logs
`seqbench-runs/haiku-extend-{1,2,3}.log`. `stats/haiku_reliability.py` keeps reporting the first
six tickets; the eleven-ticket figures will be tabulated separately.

**Predictions, written before any result:**
1. On tickets 7 to 11 the baseline and both bunnyhug revisions cost within 15% of each other by
   the median, so bunnyhug does not catch the baseline over all eleven tickets on Haiku.
2. Ponytail stays cheapest in the later tickets too.
3. Each contender ends with between 1 and 4 of its 20 runs holding a real failed check.

**Not started (2026-11-23, about 17:55):** the author asked for the continuation to ticket 11 to be
taken out of the queue until they give the go-ahead. The queued chain was cancelled before it ran
anything; no session was spent. To start it later, run the three `seq.py --continue ... --steps 11`
commands in the section above. The predictions stand as written.

**Outcome of the three extra baseline runs on Opus (finished about 18:20 on 2026-11-23):** folder
`seqbench-runs/ui-20261123-173703`, 33 sessions, $26.33, none refused. In `stats/ui_steps.csv`
they are baseline Opus sequences 1 to 3 (the run of 21 November is 0).

| | Runs | Tickets 1 to 6 | Tickets 7 to 11 | All eleven |
|---|--:|--:|--:|--:|
| Baseline | 4 | $4.28, $3.79, $3.95, $3.63 (mean $3.91) | $5.17, $4.78, $5.14, $5.03 (mean $5.03) | mean $8.95 |
| v8 | 2 | $4.35, $3.95 (mean $4.15) | $3.82, $3.74 (mean $3.78) | mean $7.93 |
| v9 | 2 | $4.32, $4.59 (mean $4.45) | $4.11, $4.13 (mean $4.12) | mean $8.57 |
| Ken | 1 | $3.50 | $3.85 | $7.35 |
| Ponytail | 1 | $3.02 | $3.19 | $6.22 |

**The finding holds by the rule fixed beforehand:** the baseline's later tickets average $5.03,
22% above v9's $4.12, and all four baseline runs are above $4.13. The prediction was right (the
three new runs average $4.98 on the later tickets, inside $4.40 to $5.40). What changed is the
size of the overall saving: against one baseline run v9 was $0.88 cheaper over eleven tickets;
against four it is $0.38 cheaper (4%), and v8 $1.02 cheaper (11%). Over the first six tickets the
baseline is cheaper than both, by $0.24 (v8) and $0.54 (v9).

**Failed checks in the new baseline runs, each scored twice:** sequence 1 ended the last ticket
with its build broken (a type error in its own test file; all 47 checks fail); sequence 3 broke
its build the same way at tickets 4 and 6 and the next session repaired it each time. One step of
sequence 1 ran out of time on first scoring and passed on the second. These are the first real
failed checks on Opus for any contender; no bunnyhug run on Opus (any revision shown) has one.

**Started (2026-11-23, about 20:15):** the author gave the go-ahead for the continuation to
ticket 11. Predictions as written above.

## After the continuation: second scorings, judge, gauntlet and test survival on the 80 Haiku runs, queued 2026-11-23

Queued to start when the continuation ends (`seqbench-runs/haiku80-post-chain.log`): every failed
step scored a second time (`stats/haiku_rescore.py`), the blind judge at the library ticket on all
80 repos (`haiku80-judge.log`; the author approved its cost, estimated $10 to $20), the code
gauntlet (`haiku80-gauntlet.log`) and test survival (`stats/haiku80_test_survival.csv`). The judge
now saves after every repo, and test survival takes other folders through `SURVIVAL_RUNS` and
`SURVIVAL_OUT`, so the report's existing two-run figures are not overwritten.

**Outcome of the continuation (finished 00:16 on 2026-11-24):** all 80 sequences now cover all
eleven tickets; 400 sessions, $31.22, none refused. First scorings; the second scorings, judge,
gauntlet and test survival started straight after.

| Haiku, 20 runs each | Tickets 1 to 6 | Tickets 7 to 11 | All eleven (mean; median; range) | Source / test lines | Minutes | Runs ending with a failed check, first scoring |
|---|--:|--:|---|--:|--:|--:|
| Ponytail | $0.14 | $0.19 | $0.34; $0.32; $0.25 to $0.47 | 834 / 668 | 21 | 4 |
| Baseline | $0.22 | $0.39 | $0.61; $0.57; $0.37 to $0.95 | 1,440 / 1,590 | 28 | 4 |
| v9 | $0.31 | $0.47 | $0.78; $0.78; $0.43 to $1.23 | 1,767 / 984 | 31 | 5 |
| v8 | $0.34 | $0.50 | $0.84; $0.82; $0.65 to $1.21 | 1,610 / 954 | 32 | 5 |

**Predictions:** 1 half right: bunnyhug does not catch the baseline on Haiku, but its later tickets
cost 20% (v9) and 28% (v8) more than the baseline's by the mean, outside the 15% predicted.
2 right: Ponytail is cheapest on the later tickets too. 3 waits on the second scorings.

**Results of the analyses on the 80 Haiku runs (finished 02:52 on 2026-11-24; tabulated by
`stats/haiku_reliability.py` into `stats/haiku_reliability_runs.csv`, one row per run).**
Second scorings: 51 flagged steps, 47 real, 4 timing faults. The judge read all 80 repos three
times each. The source/test line figures in the table above are medians; the means are 1,460 /
1,610 (baseline), 837 / 669 (Ponytail), 1,671 / 990 (v8), 1,722 / 996 (v9).

| Haiku, 20 runs each | Baseline | Ponytail | v8 | v9 |
|---|--:|--:|--:|--:|
| Runs with a real failed check at any ticket / ending with one | 5 / 4 | 5 / 4 | 6 / 5 | 5 / 5 |
| Files holding five rules, blind judge (mean; range) | 11.1; 8 to 16 | 12.2; 8 to 17 | 6.3; 5 to 9 | 6.8; 5 to 9 |
| Share of source behind the library (median) | 35% | 29% | 45% | 48% |
| Old tests still passing on the next ticket's code | 95.6% | 94.2% | 93.5% | 93.6% |
| Gauntlet: runs where a random sequence broke | 3 | 3 | 4 | 2 |
| Gauntlet: runs where a probe failed twice | 4 | 10 | 6 | 8 |
| Gauntlet: runs with either | 7 | 12 | 9 | 10 |
| Runs with nothing found by hidden checks or gauntlet | 10 | 7 | 9 | 8 |

- **Third prediction of the continuation (1 to 4 runs with a real failure each) was a little
  low:** 5, 5, 6 and 5.
- **Gauntlet probes were run a second time, alone** (`seqbench/gauntlet_second.py`, written after
  the first pass; `gauntlet-second.json` beside each `gauntlet.json`; log
  `seqbench-runs/haiku80-gauntlet-second.log`). 34 of 36 probe failures in repos that built failed
  again. Two v9 repos ended with a broken build, so their server never started; their probes are
  not counted and were not run again.
- **Only Ponytail loses accepted writes under simultaneous writers:** 6 of 20 runs
  (`writers_at_once_cli`, three of them also `writers_at_once_mixed`). None for the others.
- **Random sequences:** five repos (baseline 3, Ponytail 2) have the library listing pages in
  insertion order, not alphabetical, which the hidden checks do not test. Three bunnyhug repos
  (v8 2, v9 1) have a library that refuses every duplicate; the hidden checks had caught those.
- **1,500 blocks:** fails in 1 v8, 3 v9 and 2 Ponytail repos, no baseline repo.
- **Not planned beforehand:** `stats/library_shape.py` was also run on the 80 repos
  (`LIBSHAPE_RUNS`, `LIBSHAPE_OUT`; `stats/haiku80_library_shape.csv`) because the report's
  table needs it.
- **Found while tabulating:** the report builder read every `seams-step-8.json`, so the judge's
  files for these 80 runs (same sequence names) could overwrite the two-run Haiku rule counts.
  The builder now skips the three twenty-run folders there. The report was rebuilt with Haiku
  taken from the twenty runs wherever it has them; the two-run Haiku charts are gone from it.

## Code gauntlet on the three later Opus baseline repos, run 2026-11-24

The three Opus baseline repos of 23 November (`seqbench-runs/ui-20261123-173703`) had never been
through the code gauntlet. Run now, at the last ticket; log `seqbench-runs/opus-baseline3-gauntlet.log`,
`gauntlet.json` beside each repo.

- No random sequence broke in any of the three.
- `baseline__opus__1` and `baseline__opus__2`: all 13 probes pass.
- `baseline__opus__0`: `npm run build` fails on a type error in `test/duplicate.test.ts`, so the
  server never starts and the four probes that need it could not run. The nine other probes pass.
  This is the run the hidden checks already show ending with failed checks; the gauntlet adds no
  new fault. It is not counted as a gauntlet fault, as with the two Bunnyhug v9 Haiku repos.
- Not added to `stats/code_gauntlet.csv`: the report builder keys that file by repo name, and these
  names collide with the 21 November baseline run (`collect.py` offsets their sequence number by 1).
  The page shows no Opus gauntlet result, so nothing on it changes.

All ten Opus repos in the report have now been through the gauntlet: no broken sequence and no
failed probe in any repo that built.

## Ken added to the twenty-run Haiku set, started 2026-11-24

The author asked for Ken on Haiku at twenty runs, so it can sit beside the baseline, Ponytail and
both Bunnyhug revisions. Ken 1.5.1 (`contenders/ken-1.5.1-b5214f8`, the same copy as its two-run
set), Haiku, all eleven tickets from the seed, 20 sequences:
`seq.py --suite ui --arms ken --models haiku --runs 20 --budget 18 --session-budget 1 --workers 6`.
Log `seqbench-runs/ken-haiku20.log`. The analyses afterwards are the same as for the other 80:
failed steps scored twice, blind judge at the library ticket, gauntlet with a second pass of any
failed probe, library reach and test survival.

**Differences from the other four contenders, which a reader should know:**
- Ken runs alone, a day later (24 November against 23 November). The other four were interleaved.
- Ken's eleven tickets run in one go; the others ran tickets 1 to 6, then 7 to 11 some hours later.
  Every ticket is a fresh session either way, so only the load on the machine differs.

**Predictions, written before any result** (Ken's two Haiku runs: $0.53 a run, no failed check,
five rules in 9 files):
1. Cost per run averages $0.40 to $0.65: above Ponytail ($0.34), at or below the baseline ($0.61).
2. Between 3 and 7 of the 20 runs have a real failed check at some ticket, and 2 to 6 end with one.
   The two clean runs so far do not make Ken more reliable than the others, which each had 5 or 6.
3. The five rules sit in 9 to 12 files by the mean, and at most 2 of 20 runs keep them in 7 or
   fewer. Ken looks like the baseline and Ponytail here, not like Bunnyhug.
4. The gauntlet finds a fault in 6 to 11 of the 20 runs.
5. Old tests still pass at 92% to 96%, level with the others.

## Bunnyhug v9 taken out of the report, 2026-11-24

The author ruled v9 out and asked for it to be removed from the published report. `SHOWN` in
`report/build_report_data.py` is now `["bunnyhug-v8"]`, so v9's rows are gone from every data file,
and the page (`report/index.html`, store version 25) names only v8. Nothing in `stats/` or
`seqbench-runs/` changed: v9's runs and results are all still here and in the sections above.

Sentences that had pooled v8 and v9, or named v9, were recomputed for v8 alone:
- Haiku cost: Bunnyhug is "nearly 40% more" than the baseline ($0.84 against $0.61), not "about a third".
- Haiku share behind the library: "about 45%" (median 44.7%), not "nearly half".
- Haiku rule ticket: Bunnyhug v8 averages 37 lines, Ponytail 45, the baseline 61, with overlapping
  ranges; the heading no longer says v9 has the smallest edit.
- Opus rule ticket: v8's two runs are 23 and 52 lines against the baseline's 52 to 67, Ponytail's
  46 and Ken's 51; the heading now says the baseline takes the most and Bunnyhug's runs are far apart.
- Gauntlet: 27 probe failures over the three shown contenders, 25 failed again.
- Traps: v8 capped undo once (Haiku, ticket alone, repo 2); the heading that said "the baseline
  and Bunnyhug v9 never did" now says Ponytail and Bunnyhug each did once. The note about v9's
  duplicated ids under simultaneous writers went with v9.
- The shared-code heading said the others' browser and server "rarely" share code. The baseline
  shares some in 12 of 20 runs (at least 100 lines in 3), so it now says "little or none" and
  the caption gives those counts.
- The notes keep one sentence saying a ninth revision was run, showed no clear improvement and is
  left out.

## One-off tasks on Opus, two runs per task, queued 2026-11-24

The author found Sonnet out of place in the one-off section (it is used nowhere else) and asked
for the nineteen tasks on Opus, two runs per task first, with two more only if the contenders are
too close to call. Arms: baseline, Ponytail 5.3.3, Ken 1.5.1 and Bunnyhug v8, interleaved in one
run: 19 tasks x 4 arms x 2 runs = 152 sessions. Same harness as the Ken and v8 runs
(`fastapi-benchmark/harness-as-run`, refreshed from the working copy; the copy as it stood for the
first run is in `harness-as-first-run`), same template commit `cd83fc1`, Bash disabled, 300-second
limit per session, 4 at a time. Workspaces in `fastapi-benchmark/opus-runs/`, log
`fastapi-benchmark/opus-runs/opus-full.log`. Queued to start when Ken's Haiku sessions end. The
harness has no spending cap, so a watcher stops it if the sessions pass $80 (expected $40 to $65).

**Predictions, written before any result:**
1. Source lines per session: Ponytail fewest and the baseline most, with Ken and Bunnyhug v8
   between them, as on Haiku and Sonnet. The baseline averages over 100 lines, because Opus
   writes far more on the frontend tasks (569 lines for the date picker in the pilot).
2. Cost per session: only Ponytail is below the baseline. Bunnyhug v8 is 5% to 25% above it.
3. Correctness: every contender is correct in at least 36 of its 38 sessions.
4. Over-built score (Ponytail's rubric): Bunnyhug v8 highest, 0.4 to 0.7; Ponytail lowest, under 0.15.
5. At most 3 sessions hit the 300-second limit.

**Ken's twenty Haiku runs finished (16:33 on 2026-11-24):** folder `seqbench-runs/ui-20261124-144145`,
220 sessions, $10.10, none refused. First scorings: cost per run mean $0.50, median $0.48, range
$0.32 to $0.79 ($0.17 for tickets 1 to 6, $0.33 for 7 to 11); 1,061 source and 1,252 test lines;
26 minutes. Four runs have a failed check, and all four end with it: #2 and #15 on duplicating a
block at the last ticket, #6 on the undo shortcut from ticket 6 on, #11 on the task checkbox from
ticket 5 on. The second scorings, judge, gauntlet, test survival and library reach started
straight after (`seqbench/ken20_post.sh`), and so did the Opus one-off run.

**Outcome of the one-off tasks on Opus (finished about 16:57 on 2026-11-24):** folder
`fastapi-benchmark/opus-runs/20261124-163244`, 152 sessions, $34.85, none refused, none timed out
(longest 152 seconds). In `stats/fastapi_*.csv` as model `opus`.

| Opus, 38 sessions each | Source lines | Cost per session | Correct | Seconds |
|---|--:|--:|--:|--:|
| Baseline | 154.9 | $0.277 | 38 of 38 | 52 |
| Ponytail | 39.2 | $0.169 | 38 of 38 | 25 |
| Ken | 64.8 | $0.235 | 38 of 38 | 37 |
| Bunnyhug v8 | 82.0 | $0.236 | 38 of 38 | 37 |

- The baseline's extra cost is all in the six frontend tasks: about 400 lines and $0.43 a session
  there, against v8's 177 and $0.29, Ken's 144 and $0.30, Ponytail's 77 and $0.19. On the other
  thirteen tasks the baseline, Ken and v8 all cost $0.21 a session and Ponytail $0.16.
- By task, Ponytail is cheaper than the baseline in 17 of 19, Ken in 11 and v8 in 11.
- **Predictions:** 1 right (Ponytail fewest, baseline most and over 100 lines). 2 wrong: Ken and v8
  also cost less than the baseline, v8 by 15%, where I predicted 5% to 25% more. 3 right. 5 right.
  4 cannot be checked yet, see below.
- **The judges did not run.** Both judge scripts call the model through the `ant` CLI, and the API
  account behind it answered "You have reached your specified API usage limits. You will regain
  access on 2026-12-01 at 00:00 UTC". The over-built and completeness scores for the Opus sessions
  are therefore missing. The same limit cut Ken's blind judge short on the twenty Haiku repos:
  sixteen repos were read three times, repo 6 twice, and repos 7, 8 and 9 not at all. (The judge
  goes through the folders in name order, so 10 to 19 come before 2. I first misread its log as
  "7 to 19 not read" and told the author thirteen repos were missing; four were.)
- **Report:** the one-off section now shows Haiku and Opus; the Sonnet panels are gone from the
  page (Sonnet's results stay in `stats/`). The over-built chart shows Haiku only.

**The author raised the API limit (about 17:10 on 2026-11-24).** `seqbench/judge_fill.py`, written
for this, judges only the sequences whose answers are incomplete (Ken's repos 6, 7, 8 and 9) and
merges them into `seams-step-8.json`; log `seqbench-runs/ken20-judge-fill.log`. Then both one-off
judges run on the 152 Opus sessions (`fastapi-benchmark/opus-runs/opus-judge.log`, `opus-complete.log`).

**Judges on the Opus one-off sessions (2026-11-24, after the limit was raised):**

| Opus | Over-built score (mean, 0 to 3) | Sessions at 0 / 1 / 2 | Completeness |
|---|--:|--:|--:|
| Baseline | 0.51 | 19 / 17 / 1 (37 scored) | 3.00 |
| Ponytail | 0.03 | 37 / 1 / 0 | 2.95 |
| Ken | 0.16 | 31 / 6 / 0 (37 scored) | 3.00 |
| Bunnyhug v8 | 0.58 | 16 / 22 / 0 | 3.00 |

Prediction 4 was right (v8 highest at 0.58, Ponytail lowest at 0.03). Not predicted: on Opus the
baseline is scored nearly as over-built as v8 (0.51 against 0.58; on Haiku 0.38 against 0.59).
Two sessions' scores did not parse. The report's one-off section now shows both models in all
three charts.

**Ken's blind judge, filled in:** the first try of `judge_fill.py` refused to run because the
judge's self-test failed: the planted copies of two rules were found (page names 1 to 2, blank
text 4 to 5), but its count for an unrelated rule on the unchanged reference came back as 15
where all seventeen earlier self-tests gave 6 or 7, so the tangled total was not the larger one.
A second try passed the self-test (6 and 7) and judged the missing repos
(`seqbench-runs/ken20-judge-fill-2.log`). The self-test compares totals, so noise in one rule can
fail it; the report uses distinct files per rule, not these counts.

**Ken's costs went into the report before its other analyses finished** (the author asked what
was holding the cost charts up; nothing was). `stats/haiku_reliability.py` and the builder now
leave a measurement empty while it is still running, and the page leaves Ken out of a chart or
table until its figures exist. The line chart's last point now comes from the per-run totals, so
it agrees with the table ($0.50 for Ken; summing the rounded steps gave $0.505, shown as $0.51).

**Outcome of the analyses on Ken's twenty Haiku runs (finished 18:05 on 2026-11-24).** All in the
report (page store version 31), in `stats/haiku_reliability_runs.csv` beside the other contenders,
and in `stats/ken20_test_survival.csv` and `stats/ken20_library_shape.csv`.

| Haiku, 20 runs each | Baseline | Ponytail | Ken | v8 |
|---|--:|--:|--:|--:|
| Cost per run (mean) | $0.61 | $0.34 | $0.50 | $0.84 |
| Runs with a real failure / ending with one | 5 / 4 | 5 / 4 | 4 / 4 | 6 / 5 |
| Files holding five rules (mean; range) | 11.1; 8-16 | 12.2; 8-17 | 11.9; 8-15 | 6.3; 5-9 |
| Share of code behind the library (median) | 35% | 29% | 33% | 45% |
| Old tests still passing | 95.6% | 94.2% | 93.6% | 93.5% |
| Gauntlet: runs with a broken random sequence | 3 | 3 | 2 | 4 |
| Gauntlet: runs with a probe failed twice | 4 | 10 | 8 | 6 |
| Gauntlet: runs with either | 7 | 12 | 9 | 9 |
| Runs with nothing found by hidden checks or gauntlet | 10 | 7 | 10 | 9 |

- **Second scorings:** all of Ken's failed steps failed again; no timing faults.
- **Gauntlet:** all nine of Ken's probe failures (in eight runs) failed again on the second pass.
  1,500 blocks in 3 runs, lost writes with several writers in 2 (runs 0 and 9), two-tab edit
  against delete in 2, odd page names 1, a malformed command accepted 1. Run 15 breaks 34 of 40
  sequences (its library refuses every duplicate, already caught by the hidden checks) and run 5
  breaks 33 (pages listed out of alphabetical order, missed by the hidden checks).
- **Predictions:** all five right. 1: $0.50 (predicted $0.40 to $0.65). 2: 4 runs with a real
  failure, 4 ending with one (3 to 7; 2 to 6). 3: 11.9 files, no run at 7 or fewer (9 to 12; at
  most 2). 4: gauntlet fault in 9 runs (6 to 11). 5: 93.6% (92% to 96%).
- Library reach was run by hand at 17:53, ahead of its place in the queue, because the author
  asked about that chart; the queued run later rewrote the same file.

## Do the blind judges' scores mean anything? Four experiments (2026-11-24, evening)

Asked for by the author after a critique of the seven criteria in `~/blind-judge-benchmark/judge.py`: the
criteria guess at things this benchmark can measure, and the style that built a repository was always the
style that extended it. Everything here uses the 80 Haiku repositories at step 10 (20 each of the baseline,
Ponytail, Ken and Bunnyhug v8), indexed with their measured outcomes in `validity/repos.json`. A repository is
"clean" when no hidden check really failed at any ticket and the gauntlet found nothing: 10 baseline,
7 Ponytail, 10 Ken, 9 Bunnyhug. Written before any of the four was run.

### Design

1. **Do the judges predict anything?** (`validity/judge_many.py`, spends on the API account.) The same prompt
   and criteria as the blog post, one ask per prompt, no thinking summaries.
   - *Mixed prompts:* 20 prompts, each holding build n of every style (n = 0..19 in the order of
     `stats/haiku_reliability_runs.csv`, fixed before this). The order shown rotates so every style holds every
     label 5 times. Asked of `claude-sonnet-5-5` and `claude-opus-5-5`: 40 asks. This repeats the post's
     Haiku-build result on twenty other sets of builds, faulty ones included.
   - *Same-style prompts:* 5 prompts per style, each holding four builds of that one style (a seeded shuffle),
     in random order. Asked of `claude-sonnet-5-5` only: 20 asks. Here style cannot explain a score, so this
     asks whether the judge can tell a faulty build from a clean one, or a well-tested one from a badly tested one.
   - Expected spend: 60 asks of about 215k tokens, roughly $12 + $18 input for Sonnet and $18 for Opus, plus
     output: about $45 to $55.
2. **Cross-over maintenance** (`validity/maintain.py`, Haiku sessions). The first 7 clean repositories of each
   style, 28 in all. Each gets the five trap tickets (`seqbench/traps.py`: shorter ids, huge database, empty
   blocks in the browser, tidy the Pages list, count), one ticket per fresh clone, worked by one maintainer for
   all: Haiku with no skill. No planted test. 140 sessions, scored by the existing hidden checks; a failure
   counts only if it fails again on a second scoring. No build of any style saw these tickets. Bunnyhug's
   author had seen earlier trap results before writing v8, which built 7 of the 28 repositories; the maintainer
   uses no skill. Budget cap $15.
3. **Planted bugs** (`validity/mutate.py`, no model). In each of the 80 repositories, 40 one-token mutations of
   the source (not tests): 25 outside the browser code and 15 inside it, sampled with a
   fixed seed from every place one of nine simple operators applies. A mutation is caught when the repository's
   own `node --test` fails or hangs. Browser code is a file that only the browser bundle imports (reached from `src/main.tsx` and from none of `lib.ts`, `server.ts`, `notes.ts`); a file both sides import counts as outside it. The front end is not rebuilt per mutation. (The first draft of this line said "`src/` and `.tsx`"; a dry look at the mutation sites, before any test ran, showed Bunnyhug keeps its server-side code under `src/` too, so the split follows imports instead.)
4. **Reading quiz** (`validity/quiz.py`, Haiku sessions). The same 28 repositories. One read-only session
   (Read, Grep, Glob; no skill; the brief is not shown) answers fourteen questions. The hidden checks fix the answer to twelve of them for every clean repository; two ask where something lives (the text limit, the `blocks` table) and are graded against the file named. Measured: answers right, and what the session cost.

### Predictions

- **P1, the post's result repeats on other builds, but less strongly.** In the 20 mixed prompts Sonnet ranks
  Bunnyhug first in 8 to 13, and Ponytail last in at least 12.
- **P2, robustness as read does not find the faults.** In same-style prompts, a clean build outscores a faulty
  build on robustness no more than 62% of the time (50% is chance).
- **P3, the tests score follows the amount of test code more than what the tests catch.** Its rank correlation
  with test lines is above 0.4, and with the planted-bug catch rate below 0.3.
- **P4, changeability as judged is not what a neutral maintainer pays.** The judges score Bunnyhug's
  changeability highest; the maintainer's sessions cost least in Ponytail-built repositories and most in
  Bunnyhug-built ones. Hidden checks failed after the change: no clear difference between styles.
- **P5, planted bugs.** Outside the browser code the baseline's tests catch the most, then Ken's, with
  Bunnyhug's and Ponytail's lowest. Inside it only Bunnyhug's tests catch a noticeable share.
- **P6, the quiz.** Every style scores at least 90%, with no real difference; cost rises with the size of the
  code, so Ponytail-built repositories are cheapest to read.

### What happened while the four ran (2026-11-24, 19:40 to 20:00)

- **Planted bugs, first try thrown away.** Ten repositories at once, each running its suite with one test file per
  core, took the machine's load above 200 before any repository finished, and mutated servers were left spinning.
  Stopped with no result written. `mutate.py` now runs two test files at a time, kills the whole process group
  after every run, checks the unmutated suite once more at the end of each repository, and runs six repositories
  at a time, after the maintenance sessions rather than beside them.
- **The judges stopped at 40 of 60 asks.** The API account reached its spending limit ($27.78 spent in this run)
  just as the mixed prompts finished: all 40 mixed asks were answered and all 20 same-style asks were refused. The
  author raised the limit at about 20:00 and the 20 were then asked (`validity/judge2.log`). Nothing was routed
  around the limit.
- **The quiz finished** in a few minutes: 28 sessions, $0.18.

### The neutral maintainer on Opus-built code (asked for 2026-11-24, about 20:10)

Everything above uses Haiku-built repositories; Opus appears there only as a judge. The author asked for the
small version of the same test on Opus-built code: the seven Opus-built repositories that pass every hidden
check and the gauntlet (3 baseline, 1 Ponytail, 1 Ken, 2 Bunnyhug v8; the baseline's fourth run ended with its
build broken), the same five tickets, one ticket per fresh clone, and a maintainer with no skill.
`python3 validity/maintain.py --builds opus --maintainer haiku` and `--maintainer opus`: 35 sessions each, run
beside the last of the Haiku-built sessions with three workers. Budget caps $5 and $30. Written before either ran.

With one to three repositories per style this is an anecdote, not a result.

- **P7.** With either maintainer the changes cost least in the Ponytail-built repository and most in the
  baseline-built ones, which hold the most code (1,564 to 2,019 lines against Bunnyhug's 1,259 and 1,427).
  Bunnyhug-built falls between Ken-built and baseline-built. With Opus as maintainer no session ends with a
  failed check; with Haiku, at most three of 35 do.

### Results so far (2026-11-24, 20:50)

**Judges, all 60 asks ($38.55).** Mixed prompts, both judges, 40 asks: Bunnyhug's build ranked first in 30
(Sonnet 16 of 20, Opus 14 of 20) and last in none; Ponytail's last in 27; mean ranks 1.3 (Bunnyhug), 2.3
(baseline), 2.8 (Ken), 3.6 (Ponytail). The build shown first was ranked first in 13 of 40. Same-style prompts,
Sonnet, 20 asks: a build with no fault found outscored a faulty one on robustness 51% of the time over 60 pairs
(baseline 15% of 10 pairs, Ponytail 42% of 13, Ken 78% of 18, Bunnyhug 50% of 19).

Score against measurement (rank correlation; across all builds from the mixed prompts, then among builds of one
style from the same-style prompts; 80 builds unless noted):

| Score | Measurement | Across | Within a style |
|---|---|---|---|
| structure | files holding the five rules | -0.68 | -0.16 |
| structure | share of code behind the library | 0.74 | 0.19 |
| simplicity | source lines | -0.70 | -0.40 |
| tests | test lines | 0.46 | 0.27 |
| tests | old tests still passing | 0.08 | 0.04 |
| robustness | a fault found (1) or not (0) | -0.24 | -0.16 |
| changeability | lines its builder changed, rule ticket | -0.08 | -0.09 |
| changeability | lines its builder changed, feature ticket | 0.46 | -0.29 |
| changeability | neutral maintainer's cost (28 builds) | 0.62 | -0.07 |
| readability | cost of answering the quiz (28 builds) | 0.38 | 0.07 |
| readability | source lines | 0.41 | -0.07 |

**Neutral maintainer on Haiku-built code, 140 sessions ($3.45).** Mean cost of a session and source lines
changed, by the style that built the repository: Ponytail $0.0195 and 32 lines, Ken $0.0215 and 41, baseline
$0.0237 and 45, Bunnyhug $0.0338 and 59. Four sessions were flagged on first scoring (two checks that ran out of
time, two that failed once); none failed on the second, so no session ended with a failed check, and every
session did what its ticket asked. Bunnyhug's gap is mostly the huge-database ticket: $0.075 a session there
against the baseline's $0.042; on the other four tickets $0.024 against $0.019. Three of Bunnyhug's
huge-database sessions were billed 1.3 to 2.8 times what their tokens cost at the under-100K-token price,
which points to Haiku's higher price for requests above 100K tokens; no other style had one.

**Neutral maintainer on Opus-built code, Haiku maintaining, 35 sessions.** Every session passed every check.
Cost of the five changes per repository: Ken $0.092, Ponytail $0.093, baseline $0.146, $0.179 and $0.195,
Bunnyhug $0.144 and $0.232.

**Quiz, 28 sessions ($0.18).** 14.0 of 14 right for baseline-, Ponytail- and Ken-built code, 13.7 for
Bunnyhug-built; cost per repository $0.0052 (Ponytail), $0.0059 (Ken), $0.0066 (baseline), $0.0077 (Bunnyhug).

**Predictions.** P1 wrong (stronger than predicted: 16 of 20, not 8 to 13). P2 held (51%). P4 held (cheapest
Ponytail, dearest Bunnyhug, no difference in failed checks). P6 held. P3 and P5 wait for the planted bugs; P7
for Opus as the maintainer.

**Planted bugs, second false start.** The run began at 20:45, beside the Opus-maintainer sessions, with six
repositories at a time and two test files each; the load passed 75 within a minute, because each test file
starts servers and command-line processes of its own. Stopped with no result written. It now waits for the
Opus-maintainer sessions to finish and runs three repositories at a time. The first three Opus-maintainer
sessions overlapped that minute.

### The neutral maintainer on Opus-built code: results (2026-11-24, 23:35)

Seven Opus-built repositories, five tickets each, 35 sessions per maintainer.

| Built by | Repos | Haiku maintains: cost a session | lines | Opus maintains: cost a session | lines | Five changes per repository, Opus maintaining |
|---|---|---|---|---|---|---|
| Ponytail | 1 | $0.0186 | 26 | $0.551 | 60 | $2.75 |
| Ken | 1 | $0.0185 | 15 | $0.570 | 63 | $2.85 |
| Bunnyhug v8 | 2 | $0.0375 | 46 | $0.668 | 71 | $3.05, $3.63 |
| baseline | 3 | $0.0347 | 52 | $0.696 | 72 | $3.20, $3.20, $4.05 |

- Haiku maintaining: every session passed every check. Opus maintaining: one session of 35 ended with a
  failed check. Tidying the Pages list in baseline-built repository 1, it added `test/archive.test.ts` with
  a type error (TS2571), so `npm run build` fails and every hidden check fails with it; the session's reply said
  the build passed. One Bunnyhug session flagged on first scoring passed on the second.
- **The machine slept from about 21:02 to 23:13** (lid closed, on battery). The run went on by itself on
  waking. One session failed across the sleep and was run again. Three more ran across it and finished
  (baseline 0 and 1 on tidy-pages, Ponytail on blank-in-browser); a sleep that long outlasts the prompt cache,
  so their costs were not comparable. They were set aside as `*.slept` and run again; the table uses the
  reruns. The set-aside sessions cost $1.27, $0.95 and $0.81 against $0.84, $1.36 and $0.45 for the reruns,
  and all three had passed every check, including the baseline-1 session whose rerun broke the build.
- Opus sessions cost $25.75 in all, the set-aside ones included.
- **P7: partly.** With Opus maintaining, Ponytail-built was cheapest and baseline-built dearest, with
  Bunnyhug between Ken and the baseline, as predicted; but one session failed where none was predicted. With
  Haiku maintaining, Ken-built was cheapest by a hundredth of a cent and Bunnyhug-built, not baseline-built,
  was dearest; no session failed.
- Read with the Haiku-built result: to change Bunnyhug-built code instead of baseline-built code, Haiku pays
  about 43% more on Haiku builds ($0.0338 against $0.0237 a session) and about 8% more on Opus builds ($0.0375
  against $0.0347); Opus pays about 4% less on Opus builds ($0.668 against $0.696). One to three repositories a
  style on the Opus side: a hint.

### Planted bugs: results (2026-11-25, 01:30)

All 80 repositories, three at a time, 23:30 to 01:30. 3,160 planted bugs: 1,400 made a test fail, 144 made the
suite hang (counted as caught) and 1,616 went unnoticed. One Ken-built repository
(`ui-20261124-144145/ken__haiku__2`) is left out: its own tests passed once and failed once before any bug was
planted. Every other repository's tests passed before and after.

| Built by | Repos | Caught outside browser code | Caught in browser code | Test lines |
|---|---|---|---|---|
| Ponytail | 20 | 80.8% | 0.0% | 669 |
| Ken | 19 | 80.6% | 0.4% | 1,252 |
| baseline | 20 | 77.0% | 0.3% | 1,610 |
| Bunnyhug v8 | 20 | 72.0% | 3.3% (two repositories: 13% and 53%) | 990 |

- The judges' tests score against planted bugs caught outside browser code: -0.23 across the 79 builds, 0.02
  among builds of one style. Against test lines: 0.46 and 0.27. The score follows the amount of test code and
  not what the tests catch.
- A catch rate is relative to a repository's own code, so a smaller codebase is easier to cover; that is one
  reason Ponytail's small suites do well.
- **P3 held** (test lines 0.46, above 0.4; planted bugs 0.23 in size, below 0.3, and of the wrong sign).
- **P5 mostly wrong.** Ponytail's tests caught the most outside browser code, not among the fewest, and the
  baseline's were third, not first. Bunnyhug's were lowest, as predicted, and only Bunnyhug's caught anything
  to speak of in browser code, but that is two repositories of twenty.

### Verdict on the seven criteria

| Criterion | Does the score follow what it is about? |
|---|---|
| Structure | Yes between styles (0.68, 0.74); within a style no better than chance |
| Simplicity | Yes, between styles (0.70) and within a style (0.40) |
| Tests | No: follows the amount of test code (0.46), not planted bugs caught (-0.23) or test survival (0.08) |
| Robustness | Hardly: 0.24 across builds; 51% within a style, a coin flip |
| Changeability | No: higher scores go with higher cost for a neutral Haiku maintainer (0.62 the wrong way); level on the few Opus-built repositories with Opus maintaining |
| Readability | No between styles: higher scores go with dearer reading (0.38) and more code (0.41); no link within a style |
| Overall and the ranking | A stable preference that repeats from build to build and judge to judge, and tracks structure |

Spend for the whole set: judges $38.55 (API account), Opus sessions $25.75, Haiku sessions about $4.50.
The results page is https://claude.ai/artifact/Crytf1sCGSvm3bXS1AP65D
(`validity/report/judging-the-judges.html`, built from `validity/results.json`).

## Planted bugs on Opus-built code (started 2026-11-25, morning)

The planted-bug test above ran only on Haiku-built repositories. This repeats it on Opus-built ones.

- **Thirteen more Opus builds of the eleven tickets:** 2 baseline, 4 Ponytail (5.3.3), 4 Ken (1.5.1), 3 Bunnyhug v8, by
  `seqbench/opus_more.py`, four at a time, capped at $130 and $5 a session. With the eight that exist, that is
  6 baseline and 5 each of the others. Five per style can detect a gap of about 18 points in bugs caught,
  given the 10-point spread between repositories seen on Haiku.
- **Then `validity/mutate.py --builds opus --workers 3`** on every Opus build that has all eleven tickets, the
  thirteen new ones and the eight old. Same 40 bugs a repository, same rules; results in `validity/mutation-opus/`.
  A repository whose own tests do not pass twice before and once after is left out, as before.
- Not part of this: the neutral maintainer and the blind judges on the new repositories.

Predictions, written before any of the thirteen builds started:

- **P8.** The four styles' catch rates outside browser code fall within 15 points of each other, so no pair is
  told apart at five builds a style.
- **P9.** Ponytail is first or second, as on Haiku, because a small codebase is easier to cover.
- **P10.** In browser code every style catches under 10%.
- **P11.** Opus-written tests catch more than Haiku-written ones in at least three of the four styles.

### A gap in the planted-bug test: it never ran the type checker (found 2026-11-25, 10:15)

`validity/mutate.py` runs only `node --test` on each planted bug, and Node strips types without checking them. So
a bug that `tsc -b` (the first half of every project's `npm run build`) would refuse was counted as unnoticed.
Bunnyhug tells the agent that "types carry correctness; tests prove the seams exist", so the test left out the
defence that style leans on. The author pointed at this.

`validity/typecheck_survivors.py` plants the same bugs again (same seed, checked against the stored list) and
runs `tsc -b` on each one the tests let pass. Results go to `validity/typecheck/` and `validity/typecheck-opus/`;
the mutate results are untouched. A bug is then "caught" if the tests fail or hang, or the type check fails.

One repository was run as a trial before this was written (`ui-20261123-005527/bunnyhug-v8__opus__0`): the type
check refused 8 of the 11 bugs its tests missed outside browser code, and 7 of 15 in browser code. So these
predictions are not blind to that one repository:

- **P12.** With the type check counted, Bunnyhug's catch rate outside browser code rises by more points than any
  other style's, on Haiku and on Opus builds.
- **P13.** It closes at least half of Bunnyhug's gap to Ponytail on both, but does not put Bunnyhug first on Haiku.
- **P14.** In browser code the type check catches over 20% for every style, since components are typed in all four.

Incident, 2026-11-25 10:30: `ui-20261125-084249/bunnyhug-v8__opus__1` scored 41 of 42 old checks at its last step
("lib_ids_never_reused: check took over 120s"). Scored a second time it passed 42 of 42, so by the failed-twice rule
it is not a failure. The timeout came while the type-check trial was running beside the builds; `results.json`
keeps the first scoring.

### Re-cut by whether any test runs the line (2026-11-25, 11:00)

"Browser code" against the rest is a stand-in for a more general split: code the tests run against code they never
run. `validity/reach.py` runs each repository's unmodified suite once with Node's coverage recording switched on
(`NODE_V8_COVERAGE`, which follows the servers and command-line processes the tests start), plants the same bugs
again by seed, and marks each one by whether any test executed the exact spot. No model, no new bugs; results in
`validity/reach/` and `validity/reach-opus/`. The question is whether Bunnyhug's lead from the type check holds in
server-side code no test runs, or only in React components.

Predictions, written before the first coverage run:

- **P15.** On spots no test runs, the type check catches a larger share for Bunnyhug than for any other style on
  Haiku builds, in server-side code as well as in components.
- **P16.** On spots tests do run, the four styles are within 5 points of each other, tests or types.
- **P17.** A smaller share of Bunnyhug's server-side spots is run by its tests than of Ponytail's.

### How much of the code could a plain unit test reach? (2026-11-25, 11:20)

The author's aim for Bunnyhug: code written so that a later policy of 100% unit-test coverage would not be a
burden. Coverage as built does not answer that. A static proxy does, roughly: `validity/purity.py` marks a source
file as needing I/O when it is a `.tsx` file, imports a package or a Node built-in (type-only imports aside), uses
`process`, `fetch`, `document`, `window`, `localStorage` or `navigator`, or imports, directly or not, a file that
does. Every other file is plain: a unit test can call it with values and needs no server, database, renderer or
fake. The measure is the share of the places a bug could be planted (the mutation sites, so code with decisions
in it) that sit in plain files. No model, no tests run.

Predictions, written before running it:

- **P18.** Bunnyhug has the largest share of its decision-carrying code in plain files, on Haiku and on Opus builds.
- **P19.** The gap to the next style is at least 10 points on both.
- **P20.** Of the server-side spots no test runs today, a larger share is in plain files for Bunnyhug than for any
  other style on Haiku builds.

### Results of 25 November: Opus builds, the type check, coverage, plain files, regressions

Everything finished at 11:45. Page: https://claude.ai/artifact/Crytf1sCGSvm3bXS1AP65D (version 9). Figures are in
`validity/results.json` (`mutation`, `mutation_opus`, `reach`, `plain`, `regressions`).

**The thirteen Opus builds** (`seqbench-runs/ui-20261125-084249`) cost $90.34. They were cut off at 09:42 by the
claude.ai 5-hour usage limit after 89 of 143 sessions and resumed at 10:11 on the author's say-so. Each build's cost is in the `results.json` beside it.
`baseline__opus__1` broke its own build twice (tickets 8 and 11, a type error in a test file) and ended broken.

**Planted bugs, outside browser code / in browser code** (tests alone, then tests or type check):

| | Haiku tests | Haiku tests or types | Opus tests | Opus tests or types | Opus repositories |
|---|--:|--:|--:|--:|--:|
| Baseline | 77.0% / 0.3% | 78.0% / 18.3% | 68.0% / 0.0% | 70.0% / 10.0% | 4 (2 left out) |
| Ponytail | 80.8% / 0.0% | 80.8% / 9.7% | 81.6% / 2.7% | 81.6% / 14.7% | 5 |
| Ken | 80.6% / 0.4% | 81.1% / 8.4% | 81.6% / 0.0% | 84.0% / 13.3% | 5 |
| Bunnyhug v8 | 72.0% / 3.3% | 79.8% / 30.7% | 70.4% / 0.0% | 81.6% / 18.7% | 5 |

On Haiku builds the type check refused 234 of the 1,616 bugs the tests let pass. The judges' tests score against
bugs caught by tests or types: -0.07 across builds, 0.01 within a style.

**By whether a test runs the spot, Haiku builds** (caught by tests or types, of bugs planted there):

| | Run by a test | Server-side, not run | Component, not run |
|---|--:|--:|--:|
| Baseline | 86% of 448 | 6% of 52 | 18% of 300 |
| Ponytail | 87% of 461 | 5% of 39 | 10% of 300 |
| Ken | 88% of 431 | 11% of 44 | 8% of 285 |
| Bunnyhug v8 | 88% of 433 | 26% of 68 | 31% of 299 |

On Opus builds the untested server-side spots number 8 to 15 a style, too few to compare.

**Decision-carrying code in plain files** (whole app; server-side): Haiku: Bunnyhug 54%; 63%, baseline 3%; 4%,
Ken 3%; 3%, Ponytail 1%; 1%. Opus: Bunnyhug 58%; 71%, baseline 5%; 6%, Ken 5%; 7%, Ponytail 4%; 5%. Of the
untested server-side spots on Haiku, 33 of Bunnyhug's 68 are in plain files, 1 of the other styles' 135.

**Regressions** (a hidden check that passed after one ticket and failed after a later one, confirmed): Haiku, none
in any style in 800 ticket steps; builds with a feature delivered broken: Bunnyhug 6, baseline 5, Ponytail 5, Ken 4
of 20. Opus: baseline 3 of 6 builds (2 ending broken); Ponytail, Ken and Bunnyhug 0 of 5.

**Predictions.** P8 held (spread 13.6 points on tests alone). P9 held. P10 held. P11 wrong (Opus tests catch more
than Haiku tests in 2 of 4 styles). P12 held (Bunnyhug gains 8 points on Haiku and 11 on Opus; nobody else over
2). P13 held (the gap to Ponytail goes from 9 to 1 on Haiku and from 11 to 0 on Opus). P14 wrong (only Bunnyhug's
type check catches over 20% in components). P15, P16, P17 held. P18, P19, P20 held.

**Incidents.** (1) `ken__opus__3`'s suite hung for 600 s on its first planted-bug run, while the type-check and
coverage passes were running beside it; that result is kept as `validity/mutation-opus-first-try__ken__opus__3.json`.
Run again alone it passed three times, and that run is the one counted. (2) The Bunnyhug timeout noted above.
Both came from running checks beside other work: do not.

**What this changes.** "Bunnyhug's tests catch the fewest planted bugs" was an artefact of leaving out the type
check. Counted, Bunnyhug is level with Ponytail and Ken in code the tests run and ahead in code they do not.
The skill itself was not changed. Not run: a neutral maintainer asked to bring unit coverage to 100%, which is the
direct test of the plain-files figure; and the maintainer and judges on the thirteen new Opus repositories.

## The coverage policy: what does full unit-test coverage cost in each style's code? (2026-11-25, noon)

The author's claim for Bunnyhug is that its code makes a later rule of 100% unit-test coverage cheap to meet.
The plain-files figure above is a static proxy for that. This is the direct test.

- **Repositories:** the 28 Haiku builds used for the neutral maintainer (the first 7 of each style in which no
  check had found a fault), each at its last ticket in a fresh clone.
- **Maintainer:** Haiku with no skill, one session a repository, given the ticket in `validity/coverage_policy.py`:
  every line of `.ts` source must be run by a unit test, meaning a `node --test` test that calls the code in its
  own process (no server started, no command-line tool run as a separate process); components, tests and
  configuration are exempt; code may be restructured but behaviour must not change.
- **Caps:** $1 a session, $10 in all, 45 minutes a session. A session stopped by its cap keeps its work and is
  marked as capped.
- **Measured, before and after:** unit coverage, as the share of decision-carrying spots in `.ts` source (the
  mutation sites) executed inside a process that loaded a test file, from V8 coverage; the same counting any
  process; the session's cost, turns and time; test lines added; source lines changed and files touched (the
  restructuring); whether `npm run build` and the repository's own tests pass; and all 47 hidden checks on the
  result, a failure counting only if it fails on a second scoring.
- One limit known beforehand: a test that starts the server inside its own process counts as a unit test here.

Predictions, written before the starting coverage was measured or any session ran:

- **P21.** Unit coverage at the start is highest in Bunnyhug-built repositories.
- **P22.** After the session at least 5 of 7 Bunnyhug-built repositories are at 90% or more, and fewer than 3 of 7
  in each other style.
- **P23.** The session costs least in Ponytail-built repositories (least code) and most in baseline-built ones;
  per point of coverage gained it costs least in Bunnyhug-built ones.
- **P24.** The median source lines changed is lowest in Bunnyhug-built repositories, under half of each other style's.
- **P25.** Sessions ending with a twice-failed hidden check: at most 1 of 7 in Bunnyhug-built repositories, at
  least 3 of 21 in the others.

### Added to the coverage policy before any result was scored (12:50): planted bugs afterwards

Coverage is a means. The outcome that matters is bugs caught, so the same planted-bug test (40 a repository, tests
or type check) runs on each repository as the maintainer left it: `validity/mutate.py --builds coverage` and
`validity/typecheck_survivors.py --builds coverage`, into `validity/mutation-coverage/` and `typecheck-coverage/`.
The bugs are sampled afresh from the new source, so before and after are compared as rates, not bug by bug.

- **P26.** Bugs caught outside browser code rise by 5 points or fewer in every style, because end-to-end tests
  already ran most of that code; the rise is largest in Bunnyhug-built repositories.

### The coverage policy on Opus-built code, with Haiku and with Opus maintaining (queued 2026-11-25, 12:55)

Asked for by the author while the Haiku-built run was being scored. Same ticket, same measurements, on the 19 Opus
builds that pass every hidden check (5 Bunnyhug v8, 5 Ponytail, 5 Ken, 4 baseline; the two baseline builds that
ended unable to build are left out), once with Haiku and once with Opus as the maintainer with no skill:
`validity/coverage_policy.py --builds opus --maintainer haiku|opus`, cells in
`seqbench-runs/coverage-opusbuilt-20261125/<style>__<n>__by-<maintainer>/`. Caps: Haiku $1 a session and $8 in
all; Opus $6 a session and $75 in all. Planted bugs afterwards: `mutate.py --builds coverage-opus`.
It starts when the Haiku-built run and its planted-bug pass have finished, so nothing runs beside the scoring.

Predictions, written when 6 of the 28 Haiku-built results had been scored and none of these had started:

- **P27.** Unit coverage at the start is highest in Bunnyhug's Opus builds.
- **P28.** With Opus maintaining, at least 4 of 5 repositories of every style end at 90% or more, so coverage
  reached does not separate the styles; cost does: least in Ponytail-built, most in baseline-built.
- **P29.** With Opus maintaining, the median source lines changed is lowest in Bunnyhug-built repositories.
- **P30.** No Opus session ends with a twice-failed hidden check.

### The coverage policy on Haiku-built code: results (2026-11-25, 13:50)

28 sessions, $5.18, none capped, none failed. Cells: `seqbench-runs/coverage-20261125/`; `coverage_policy.py --report`.

| Built by | Unit coverage before | After (median) | At 90%+ | Each repository after | Session cost (mean) | Test lines added | Source lines changed | Failed a hidden check |
|---|--:|--:|--:|---|--:|--:|--:|--:|
| Baseline | 39% | 95% | 5 of 7 | 80, 89, 95, 96, 96, 97, 97 | $0.172 | 512 | 375 | 0 |
| Ponytail | 40% | 99% | 6 of 7 | 87, 97, 98, 99, 99, 99, 100 | $0.152 | 411 | 286 | 0 |
| Ken | 42% | 96% | 4 of 7 | 77, 86, 87, 96, 99, 100, 100 | $0.117 | 332 | 352 | 0 |
| Bunnyhug v8 | 69% | 96% | 7 of 7 | 93, 94, 95, 96, 96, 97, 100 | $0.299 | 662 | 141 | 0 |

Only one repository (a Ken one) reached a true 100%. Every build and every repository's own tests still passed.

**Why Bunnyhug's sessions cost most** (from each session's token counts): the maintainer re-read 4.0M tokens of
context in Bunnyhug-built repositories against 2.0M to 2.3M, wrote 76K output tokens against 50K to 62K, and all 7
sessions passed Haiku's 100K-token price step (Ken 2 of 7, Ponytail 4, baseline 5). At base prices the sessions
would have cost $0.095, $0.067 (Ponytail), $0.058 (Ken) and $0.069 (baseline). Bunnyhug had the fewest spots to
newly cover (116 a repository against 138 to 179) and paid the most for each ($0.0026 against $0.0008 to $0.0011),
with 6.4 test lines a spot against about 3. Not verified: that what was left uncovered in Bunnyhug's code was its
I/O-bound files.

**Planted bugs before and after** (tests or type check; 175 bugs a style outside browser code, 105 in it):

| Built by | Outside browser: before | After | Browser code: before | After | All 280: before | After |
|---|--:|--:|--:|--:|--:|--:|
| Baseline | 77% | 152 (87%) | 11% | 19 (18%) | 146 | 171 |
| Ponytail | 82% | 160 (91%) | 10% | 11 (10%) | 153 | 171 |
| Ken | 85% | 160 (91%) | 9% | 5 (5%) | 158 | 165 |
| Bunnyhug v8 | 78% | 157 (90%) | 28% | 48 (46%) | 166 | 205 |

Bugs are sampled afresh from the restructured source, so these are rates, not a bug-for-bug comparison.

**Predictions.** P21 held (Bunnyhug starts highest). P22 wrong (the other styles mostly reached 90% too). P23 wrong
(Ken's were cheapest, Bunnyhug's dearest, in total and per point). P24 held, barely (141 lines against 286, 352 and
375). P25 wrong (no session in any style failed a hidden check). P26 half right (bugs caught rose 6 to 12 points,
not 5 or fewer; the rise was largest for Bunnyhug).

**Reading.** The claim that a unit-coverage rule would be cheaper to meet in Bunnyhug's code is not supported on
Haiku-built code with a Haiku maintainer: it cost about twice as much. Bunnyhug's code needed the least
restructuring and ended with the most bugs caught overall, mostly because its client-side logic sits outside the
components and so came under the rule.

### The coverage policy on Opus-built code: results (2026-11-25, 17:05)

38 sessions, none capped, none failed: Opus maintaining $25.83, Haiku maintaining $4.58. Scoring found no failed
hidden check in any. Figures in `validity/results.json` under `coverage`; page version 11.

| Maintainer, built by | Repos | Unit coverage before | After | At 90%+ | Session cost | Test lines added | Source lines changed | Bugs outside browser (before to after) | In browser code |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Opus, baseline | 4 | 46% | 99% | 4 of 4 | $1.64 | 786 | 328 | 70% to 92% | 10% to 15% |
| Opus, Ponytail | 5 | 40% | 98% | 5 of 5 | $1.09 | 370 | 326 | 82% to 94% | 15% to 20% |
| Opus, Ken | 5 | 40% | 99% | 5 of 5 | $1.33 | 438 | 395 | 84% to 95% | 13% to 37% |
| Opus, Bunnyhug v8 | 5 | 71% | 98% | 5 of 5 | $1.44 | 276 | 92 | 81% to 96% (4 repos) | 22% to 35% |
| Haiku, baseline | 4 | 46% | 88% | 2 of 4 | $0.19 | 462 | 244 | 70% to 83% | 10% to 15% |
| Haiku, Ponytail | 5 | 40% | 97% | 4 of 5 | $0.20 | 287 | 124 | 82% to 93% | 15% to 20% |
| Haiku, Ken | 5 | 40% | 100% | 4 of 5 | $0.22 | 436 | 233 | 84% to 93% | 13% to 23% |
| Haiku, Bunnyhug v8 | 5 | 71% | 97% | 5 of 5 | $0.35 | 528 | 121 | 82% to 90% | 19% to 19% |

Bugs are tests or type check. All bugs caught after, Opus maintaining: Ken 147 of 200, Bunnyhug 117 of 160,
Ponytail 132 of 200, baseline 101 of 160.

**Incidents.** Six suites hung or failed once in the planted-bug pass while three ran together. Run again alone
(`validity/coverage-opus-rerun.log`; first results kept in `validity/mutation-coverage-opus-first-try/`), five
passed three times and are counted. The sixth, `bunnyhug__01__by-opus`, fails about two runs in five on its own:
the Opus maintainer's test `src/pages/server/server.test.ts:154` ("the pages handler in process: every reply it
gives") sends a 1.1 MB body to a server started inside the test process and sometimes gets `ECONNRESET` instead
of the 400 it expects. That repository is left out of the bug columns. It is the case foreseen in the design: a
test that starts the server inside its own process counts as a unit test here.

**Predictions.** P27 held. P28 held (all 19 at 94% or more with Opus; Ponytail-built cheapest, baseline-built
dearest). P29 held (92 lines against 326 to 395). P30 held (no failed hidden check), with the unreliable test
above as a blemish it did not cover.

**Reading, all three runs.** A unit-coverage rule is not cheaper to meet in Bunnyhug's code: about twice
Ponytail's cost with Haiku maintaining, a third more with Opus. Its code needs the least restructuring and the
fewest new tests when Opus does the work, and is the only style where every repository got to 90% with either
maintainer. After the rule the three skills catch about the same share of planted bugs outside browser code
(94% to 96% with Opus maintaining), ahead of the baseline. The cost is mostly reading: Bunnyhug's repositories
are the largest of the three skills'.

## Guided or unguided: if one of a ticket's edits were skipped, would anything complain? (2026-11-25, evening)

"Edits in many places" was counted above as scatter. The author's objection: many files is not shotgun surgery when
each piece has its own job and the type checker complains if one is missing. This measures that on the edits each
build really made, with no model.

- **Builds:** all 80 Haiku builds and all 21 Opus builds of the four styles, left out when the build's own type
  check or tests do not pass as they stand.
- **Tickets:** the last two, both "through every way in": the text-rules change (ticket 10) and duplicate a block
  (ticket 11).
- **Method (`validity/guided.py`):** take the ticket's changes to source files (tests are left as the build wrote
  them). Undo one at a time, first a whole file's changes, then each separate hunk, and run the project's own type
  check (`tsc -b`) and, if that passes, its own tests. Each undo is then one of: *types* (the type check fails for
  a reason other than an unused symbol), *tests* (a test fails or hangs), *unused only* (the only complaint is an
  unused import or variable), or *nothing* (it compiles and passes: skipping that edit would go unnoticed). Hunks
  that change only comments or blank lines are skipped. The front end is not rebuilt for each undo, so tests can
  only notice server-side omissions; the type check covers both sides.
- Results in `validity/guided/` and `validity/guided-opus/`.

Predictions, written before the first run:

- **P31.** For the feature ticket, the share of whole-file undos that nothing notices is lowest in Bunnyhug's
  builds, on Haiku and on Opus.
- **P32.** The share caught by the type check is highest in Bunnyhug's builds on both, by at least 10 points.
- **P33.** On Opus, Bunnyhug's builds have no more unnoticed hunks per feature than Ponytail's, despite more hunks.
- **P34.** In every style at least one hunk in five goes unnoticed.

Note on P31 to P34: two Opus builds (one Bunnyhug, one Ponytail) were run as a trial of the script after the
predictions were written and before the full run. The trial also changed one thing: each ticket's edits are undone
on the tree as that ticket left it, not on the final tree.

### Follow-up: are the unnoticed whole-file undos harmful? (queued 2026-11-25, 18:20)

The author's objection to the whole-file measure: a way in that lacks a feature is not always a fault, so a missing
piece nobody flags should not count against a style. That is fair for the feature ticket. For the rule-change
ticket it is a different question: a way in left on the old rule is an inconsistency. `validity/guided_harm.py`
takes every whole-file undo on the rule ticket that neither types nor tests noticed, in server-side files of the 21
Opus builds, applies it again and runs the benchmark's hidden checks for that ticket. If they still pass, the edit
was not needed for behaviour and its omission is harmless; if one fails, it is a real inconsistency that the
build's own safety net misses. Results in `validity/guided-harm.json`.

- **P35.** At least half of Bunnyhug's unnoticed server-side undos on the rule ticket break a hidden check.

### Guided or unguided: results (2026-11-25, 19:35)

All 101 builds; no model. `validity/guided/`, `guided-opus/`, `guided-harm.json`; in `results.json` under `guided`
and `guided_harm`. Page version 13, section "Scattered edits: guided or unguided?".

**One edit (hunk) undone: average number that nothing notices, and share of the ticket's edits**

| Built by | Opus, feature | Opus, rule change | Haiku, feature | Haiku, rule change | Caught by types (Opus, feature) | By tests |
|---|--:|--:|--:|--:|--:|--:|
| Baseline | 1.5 (11%) | 2.0 (13%) | 2.5 (17%) | 2.8 (19%) | 43% | 38% |
| Ponytail | 3.4 (27%) | 3.0 (32%) | 2.2 (19%) | 3.2 (24%) | 9% | 59% |
| Ken | 1.8 (13%) | 1.8 (12%) | 2.1 (16%) | 3.1 (22%) | 34% | 46% |
| Bunnyhug v8 | 1.8 (9%) | 1.0 (12%) | 1.4 (7%) | 1.4 (16%) | 71% | 16% |

**A whole file's part undone**

| Built by | Opus, feature | Opus, rule change | Haiku, feature | Haiku, rule change |
|---|--:|--:|--:|--:|
| Baseline | 1.0 (19%) | 1.5 (30%) | 1.0 (19%) | 1.6 (34%) |
| Ponytail | 1.4 (28%) | 1.2 (38%) | 1.1 (22%) | 1.4 (33%) |
| Ken | 1.0 (19%) | 1.2 (25%) | 1.1 (21%) | 1.5 (35%) |
| Bunnyhug v8 | 2.2 (30%) | 2.0 (62%) | 1.5 (21%) | 1.6 (48%) |

In the other styles the unnoticed file is nearly always the page component; in Bunnyhug's about half are
server-side way-in files (command line, HTTP, library entry).

**Are those harmful?** The author's point: a way in that lacks a feature is a product decision, so the
feature-ticket whole-file figure is not counted against any style. For the rule change, the 14 unnoticed
server-side whole-file undos on Opus builds (Bunnyhug 9, baseline 3, Ponytail 1, Ken 1) were applied again and
the hidden checks run. Twelve changed nothing a check could see. Two failed checks (`cli_text_rules`,
`lib_text_rules`, `text_too_long_every_route`, `text_trimmed_every_route`), both in
`ui-20261123-005527/bunnyhug-v8__opus__0`: that ticket added `parseNewBlockText` to the rules file and left
`parseBlockText` in place, so `cli.node.ts` and `lib.node.ts` rolled back to calling the old parser compile and
apply the old rule.

**Predictions.** P31 wrong (Bunnyhug's share of unnoticed whole-file undos is the highest on Opus, level on
Haiku). P32 held (53% by types against at most 29%). P33 held (1.8 unnoticed hunks a feature against Ponytail's
3.4). P34 wrong (most styles are under one in five). P35 wrong (2 of 9, not half).

**Incident.** The Haiku half stopped after 16 builds: `os.killpg` in `mutate.tests` raised `PermissionError`,
which macOS gives when only an already-dead process is left in the group. Now ignored; the run resumed and
finished. No result was affected.

**Reading.** Counting files overstated the risk of Bunnyhug's fan-out. Its edits are the best guarded of the four
styles when taken one at a time, mostly by the type check, and Ponytail's fewer edits are the least guarded. A
way-in file left untouched entirely is noticed least often in Bunnyhug's code, but on the rule change that was
harmful in one build of five, and for a specific reason: an old rule function left beside its replacement.
