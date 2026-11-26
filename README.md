# Bunnyhug

A skill for coding agents. It steers an agent towards code a type checker can reason about: every business rule
in one pure function, features kept in their own folders, I/O wired only at entry points, and a small number of
tests that prove the seams exist. It also tells the agent to stop early when a change needs less than that.

The whole skill is one file: [`skills/bunnyhug/SKILL.md`](skills/bunnyhug/SKILL.md).

## Install

```sh
npx skills add shovon/bunnyhug        # later: npx skills update
```

Run it in your project. It asks which agents you use and copies the skill to where each one looks:

| Agent | Where the skill goes | By hand |
|---|---|---|
| Claude Code | `.claude/skills/bunnyhug/` | copy `SKILL.md` there, or under `~/.claude/skills/bunnyhug/` for every project |
| GitHub Copilot in VS Code | `.agents/skills/bunnyhug/` | copy `SKILL.md` to `.github/skills/bunnyhug/`, or under `~/.copilot/skills/bunnyhug/` for every project |

Add `-a claude-code` or `-a github-copilot` to skip the question. Commit the folder and everyone on the project
has the skill.

On Copilot, check it took: type `/` in the chat box and `bunnyhug` should be in the list. If it is not, copy the
file to `.github/skills/bunnyhug/SKILL.md`, the folder VS Code's documentation names for Copilot.

## Getting it to load

An installed skill is offered to the agent by name and description, and the agent decides whether to read the
rest. In Claude Code, given an ordinary coding task with no mention of the skill, Opus loaded it both times it was
tried and Haiku once in two. So it can sit installed and unused, more so on a small model.

To make it certain, either start the chat with `/bunnyhug` (Claude Code and Copilot both), or make its text part
of every session:

- **Claude Code:** add the line `@.claude/skills/bunnyhug/SKILL.md` to the project's `CLAUDE.md`.
- **Copilot:** paste the text of `SKILL.md`, without the header between the `---` lines, into
  `.github/copilot-instructions.md`.

The second way is how it was benchmarked: the skill's text was in every session from the start.

Everything measured below was measured in Claude Code with Claude models. Under Copilot the install was checked
and nothing else: not whether Copilot picks the skill up by itself, and not what it does with other models.

## What to expect

Bunnyhug was run against the Ponytail and Ken plugins and against Claude Code with no skill, each building the
same notes app over eleven tickets, twenty times on Haiku and a few times on Opus.

- **Rules end up in fewer places.** Five business rules sat in 5 to 9 files under Bunnyhug and 8 to 17 under the
  others, and its browser and server shared at least 200 lines of code in every run where the others shared
  little or none.
- **Models prefer the result.** Shown one build of each style under neutral labels, two judge models ranked
  Bunnyhug's first in 30 of 40 asks and last in none.
- **It is never the cheapest.** On Haiku a run cost about 40% more than no skill at all ($0.84 against $0.61);
  Ponytail cost about half as much as no skill. On Opus it cost about 11% less than no skill, over two runs.
- **It writes more code.** About twice the source of Ponytail, the leanest.
- **It is no more reliable.** Hidden checks passed at the same rate for every style.
- **The preference is not shown to pay off.** Nothing measured shows the structure made the next change cheaper
  or safer for an agent, and a Haiku maintainer with no skill spent the most in Bunnyhug's repositories.

The skill was revised several times against the benchmark's own tickets before the version tested; the other
contenders met those tickets once.

## The evidence

[`benchmark/`](benchmark/) holds everything behind those figures: the tickets, the hidden checks, every saved run,
the code each agent wrote, and the scripts that rebuild both reports from them without calling a model.
Start at [`benchmark/README.md`](benchmark/README.md), or read the reports directly:
[what the benchmark counted](benchmark/out/benchmark-report.pdf) and
[judging the judges](benchmark/out/judging-the-judges.pdf).

Nothing in `benchmark/` is needed to use the skill.
