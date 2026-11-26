# Picking this work up again

For a Claude Code session that resumes here. The guide for people is `README.md`.

## Two tiers (2026-11-26, at the author's request)

The repository root is the skill: `README.md` (what it is, how to install it, what to expect) and
`skills/bunnyhug/SKILL.md`. Everything else is in `benchmark/`, moved there whole, and every path in this note
and in `benchmark/README.md` is relative to `benchmark/`. `install-check*` came along as
`benchmark/install-check*`; `skills/README.md` was deleted (the root README replaces it). Do not put a
`CLAUDE.md` or `AGENTS.md` at the root: `validity/quiz.py` treats one in any parent folder as a leak.
It is a git repository now, with `origin` at `shovon/bunnyhug` (public, no licence file).

## Resume the same conversation

```sh
cd ~/bunnyhug-benchmark/benchmark
claude --resume 9db5b61e-3788-4e3b-80a6-b97053f69c6b
```

## Where things are (reorganised 2026-11-26)

- `README.md`: what this is, the layout, both ways to replicate, the commands, what is not done yet.
- `history/LOG.md`: the full working log, every method, prediction (P1 to P35), result and incident, in order.
  `history/SESSION-until-20261125.md` is this note as it stood before the clean-up.
- `out/index.html`: both compiled reports in one file. `./rebuild.sh` rebuilds it with no model.
- Published artifacts: the benchmark report https://claude.ai/artifact/EEoFsP4apmj4pNijXfBoS6 (source
  `report/index.html`, data `report/*.json`) and "Judging the Judges"
  https://claude.ai/artifact/Crytf1sCGSvm3bXS1AP65D (`validity/report/judging-the-judges.html`, version 14).
  A third, "Blind Judge Verdict", is one the author calls biased; leave it out of anything new.

## The clean-up (started 2026-11-26, at the author's request)

Goal agreed with the author: someone can either rebuild the reports from the saved runs or run everything again;
saved runs are kept but slimmed; history is set aside; leftovers deleted.

Done:

- `temp-workdir-copy/` and `session-scratch/` deleted. The pbnotes checkout that was in the first is at
  `~/bunnyhug-benchmark-leftovers/pbnotes` (the author's project; clean, 8 commits behind its origin).
- History moved to `history/`: the old README as `LOG.md`, ten skill revisions, one-off scripts, orphaned stats.
- Dependencies brought in: `blind-judge/` (from `~/blind-judge-benchmark`, harness only), `contenders/ponytail-5.3.3/`
  (from the plugin cache), `contenders/bunnyhug-v8/SKILL.md`. `seq.py` now finds all contenders in `contenders/`.
- `rebuild.sh`, `report/standalone.py`, `report/combine.py`, `.gitignore`, new `README.md`.
- Checked: `seq.py --suite ui --selftest` passes; `./rebuild.sh` gives statistics and `validity/results.json`
  identical to before the moves.

- Saved runs slimmed on 2026-11-26, on the author's go-ahead: 701 `node_modules` copies removed from the
  workspaces (the list is `history/node_modules-copies-removed-20261126.txt`), 53 GB down to 3.1 GB. Checked afterwards:
  `./rebuild.sh` gives identical statistics and results, and a build scores 47 of 47 hidden checks from the
  slimmed run. `seq.py --continue` re-creates the packages if a kept run is continued.

- Scratch removed on the author's word (2026-11-26): the 1,216 `tmp/` and `dist/` folders inside saved workspaces
  (2.8 GB, git-ignored). Tested first by moving them aside: `./rebuild.sh` identical, a build scores 47 of 47.
- One-off task workspaces reduced to what each agent changed (2026-11-26, on the author's word): 978 cells in
  `fastapi-benchmark/workspaces/<run stamp>/<cell>/` plus `workspaces/seeds.git` (the commit each template task
  started from), 21 MB where the three archives and `opus-runs/` cells took 1.1 GB. `fastapi-benchmark/restore.py`
  rebuilds full workspaces; `history/scripts/slim_workspaces.py` is the one-time tool that made and checked them.
  Every cell was restored and compared with its original (files, bytes, modes, starting commit, and the diff the
  judges read) before the original was removed: 978 checked, 0 failed. A restored run re-scored with
  `run.py --rescore` gives exactly its original scores. The archives and the unpacked Opus cells are gone;
  `opus-runs/20261124-163244/` keeps its score files, which `stats/collect.py` reads.
- Git folders gathered into single files (2026-11-26, on the author's word). There were 708: one per saved
  workspace, plus the template's. Now `seqbench-runs/histories.bundle` (11 MB) holds all 707 workspaces' tags and
  branches under `refs/runs/<run>/<cell>/`, with the checked-out branch of each in `histories.json`;
  `seqbench/histories.py restore | clear | gather | check` works with it. Six side-experiment workspaces had
  uncommitted work, kept as `refs/worktree`. Checked before removal: all 707 restored and compared with the
  originals (refs, HEAD, every working file, git status), none differed. `fastapi-benchmark/workspaces/seeds.bundle`
  replaces `seeds.git`, and `fastapi-tmpl/.git` is gone (`UPSTREAM.md` there names the upstream commit).
  `./rebuild.sh` restores the workspaces, rebuilds, and clears them: 85 seconds, identical output.
- The folder is 194 MB with no git folder in it: saved runs 38 MB, one-off outputs 25 MB, the suite's own
  packages 89 MB (ignored), the rest about 40 MB. `.gitignore` now ignores only the restored workspaces, packages,
  the judges' prompts and scratch, so the saved runs would be committed with the suite.

- Machine paths purged (2026-11-26, on the author's word). The home path was in 422 files, almost all saved
  session logs. `validity/repos.json` now holds paths relative to the folder and every script reads it through
  `validity/repos.py` (before, the folder only worked where it sat). In the saved records the benchmark folder's
  path became `/bunnyhug-benchmark`, other home paths `~`, and the per-user temp folder `/tmp`; 450 files changed,
  all JSON still parses, nothing was inside the two bundles. Checked: `./rebuild.sh` identical, the self-test
  passes, and a copy of the folder under another name in another place rebuilds to the same output.
  A backup from before the swap is at `~/bunnyhug-benchmark-leftovers/backup-before-path-purge` (it still has
  the paths); delete it when the author says. Left in on purpose and reported to the author: `shovon/ai-core`
  in `history/LOG.md` (where the skill was fetched from), the pbnotes URL in the exported conversation, and the
  blog's path in this note.

- PDFs (2026-11-26, at the author's request): `report/pdf.mjs` prints both reports for paper into `out/`
  (19 and 26 pages): a contents list with page numbers, each section on a new page, page footers, both models
  shown where the first report has a picker, screen-only sentences dropped. `./rebuild.sh` runs it last and
  carries on if Chrome or seqbench's packages are missing. Pages were reviewed as images (qpdf to split, sips to
  convert); there is no PDF renderer for the Read tool on this machine.
- The "v8" label is gone from both reports at the source (2026-11-26, the author: "pretend I got lucky"). The
  contender is "Bunnyhug" everywhere a reader sees it; the arm id `bunnyhug-v8` stays in commands, folder names
  and data. Each report keeps one sentence in its notes saying the skill was revised several times against these
  tickets: the author has not asked for that to go, and it is the caveat about tuning on the benchmark.
- The second report no longer refers to "the blog post": it says "an earlier blind comparison", and its
  predictions section is headed "Predictions written beforehand" (they were Claude's, not the author's).
  The dashboard artifact (EEoFsP4...) has not been republished and still says v8.

- The skill is installable (2026-11-26). `../skills/bunnyhug/SKILL.md` is the tested text with a `name` and
  `description` header (the first version's); `contenders/bunnyhug-v8/SKILL.md` has the same header and stays as
  the benchmark's frozen copy (the runner strips a header, and the text it gives the agent was checked to be
  unchanged). Tested with `npx skills` 1.9.0, telemetry off: pointed at this folder it lists exactly one skill,
  installs it for Claude Code, and Haiku and Opus each loaded it as their first action on a plain coding task
  (14 cents). Not tested: installing from GitHub, other agents, or how often it loads. The log says the skill
  was first fetched from `shovon/ai-core` at `.claude/skills/bunnyhug/SKILL.md`, a path the tool also searches;
  whether to publish from there or from this folder is the author's call, and nothing has been pushed anywhere.

- Receipts for a sceptic (2026-11-26, the author asked whether someone inspecting the skill's repository finds
  the evidence). The README has a section "If you doubt it" that maps each kind of doubt to a file, with links;
  `skills/README.md` pointed to it (since deleted). `install-check.sh` (15 cents) re-does the install-and-load test and keeps
  each session's record in `install-check/`, with the first record cut down and names and paths removed,
  because the raw one lists the machine's own skills and plugins. On its kept run Opus loaded the skill and
  Haiku did not; earlier the same day both had. So: Opus 2 of 2, Haiku 1 of 2. The README says that.

Not started (also in the README under "What is not done yet"):

- A run manifest, so the statistics scripts stop naming the November run folders.
- A script that makes `validity/repos.json`.

## The blog post

`~/projects/blog.salrahman.com/src/posts/which-codebase-would-an-llm-rather-maintain.md` has both reports as
appendices. The author committed it (`e83da19`), then asked for every "v8" to be removed (done, uncommitted
there), then said to leave the post and clean this folder up instead. `report/blog_export.py <blog>/public/bunnyhug-benchmark`
and `BLOG_DIR=<blog> python3 validity/report/blog_export.py` regenerate the appendices' charts and text. The
author's `astro dev` was serving a stale copy of the post on 25 November; restarting it is theirs to do.

## Things learned the hard way

- Run nothing beside the hidden checks, the planted-bug test or the coverage scoring, not even a type-check pass.
- Sessions that run across a sleep of the machine finish, but their cost is not comparable. Run them again.
- Sessions use the claude.ai login and its 5-hour limit; the judges use the `ant` API account, which has a
  spending limit the author controls. Do not work around either; resume only on the author's say-so.
- Commit only when asked. System notifications are not the author's approval.
- Never kill the parent process of a tool shell; stop jobs with TaskStop or a narrow `pkill -f`.
