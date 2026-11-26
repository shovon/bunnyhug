## Appendix: checking the judges

<script defer src="/bunnyhug-benchmark/verdict.js"></script>

The body of this post rests on one build per style, and on seven scores that nobody had checked. So I had Claude test both: on the benchmark's 80 Haiku builds, 20 per style, and later on 21 Opus builds. This appendix is what it found.

The preference is real: on twenty other sets of builds the judges ranked Bunnyhug's first in 30 of 40 asks. The scores are a mixed bag. Structure and simplicity follow what they claim. Robustness and tests do not: the judges cannot tell a faulty build from a clean one of the same style, and the tests score follows how much test code there is, not how many planted bugs it catches. Changeability and readability run the wrong way for a small model: a Haiku maintainer with no skill paid the most in the repositories the judges called easiest to change and to read. On the few Opus-built repositories, with Opus maintaining, that penalty goes away.

### The verdict, criterion by criterion

- **Structure: Yes, between styles.** Builds that score higher keep their five rules in fewer files (correlation 0.68) and more of their code behind the library (0.74). Among builds of one style the links are 0.16 and 0.19, both within chance, so the score tells the styles apart and does not tell builds apart.
- **Simplicity: Yes.** Higher scores go with fewer lines of source, across all builds (0.70) and among builds of one style (0.40).
- **Tests: No.** Higher scores go with more test code (0.46), not with more bugs caught. Across all builds the link to planted bugs caught by the tests or the type check is -0.07; among builds of one style it is 0.01. Outside browser code the four styles catch 78% to 81%, while their tests scores run from 5.5 to 8.1. No link with old tests surviving the next change either.
- **Robustness: Hardly.** Builds in which a hidden check or the gauntlet found a fault score a little lower (0.24). Shown four builds of one style, the judge scored a fault-free build above a faulty one 51% of the time, where a coin gives 50%. For the baseline it fails outright: its ten faulty builds scored 7.3, its ten clean ones 7.1.
- **Changeability: No.** The judges score Bunnyhug's builds highest (7.6 of 10). The neutral maintainer's five changes cost most there (\$0.169 a repository against \$0.098 in Ponytail's) and took the most lines. Across the 28 repositories, higher scores go with higher cost (0.62). On the seven Opus-built repositories, with Opus maintaining, the gap closes: Bunnyhug-built code costs about what baseline-built code does.
- **Readability: No, between styles.** Builds scored as more readable cost more to answer questions about (0.38) and hold more code (0.41). Among builds of one style there is no link with the amount of code (0.07).
- **Overall and the ranking: A stable taste.** The ranking repeats from build to build and from judge to judge, so it is not noise. But it tracks structure, and nothing measured here shows that structure made the next change cheaper or safer for an agent.

Correlations are rank correlations over the builds that have both numbers: 80 for most rows, 28 for the maintainer and the quiz. With 80 builds, anything under 0.22 is what chance alone gives; with 28, anything under 0.38.

### Does the result above hold on other builds?

Yes, and more strongly than in the body of this post. There, with one build per style, Bunnyhug's was ranked first in 13 of 16 asks. Here each of twenty prompts holds a different build of every style, faulty builds included, and the two judges ranked Bunnyhug's first in 30 of 40 asks and last in 0. Ponytail's was ranked last in 27. The baseline and Ken share the middle, as before.

The pull of the first position reported above is weaker here: the build shown first was ranked first in 13 of 40 asks, where chance gives 10.

#### Bunnyhug's build is ranked first in 16 of Sonnet's 20 asks and 14 of Opus's

<figure class="bb-chart" data-draw="v-ranks"></figure>

Share of asks in which each style's build was ranked first, second, third and last. Each ask shows one judge four builds, one per style, under labels A to D; twenty different sets of builds, each asked once of each judge. The order shown rotates so every style holds every label five times.

#### The scores, averaged over those asks

<div style="overflow-x: auto">

| Style | Readability | Structure | Simplicity | Robustness | Changeability | Tests | Overall |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 6.8 | 6.4 | 5.5 | 7.2 | 6.2 | 7.6 | 6.5 |
| Ponytail | 6.0 | 4.8 | 6.8 | 4.8 | 4.8 | 5.5 | 5.1 |
| Ken | 6.8 | 6.0 | 6.5 | 6.0 | 5.8 | 6.9 | 6.1 |
| Bunnyhug | 7.3 | 8.7 | 5.4 | 7.8 | 7.6 | 8.1 | 7.7 |

</div>

Mean score out of 10 over both judges' asks. A score only means something beside the other builds in the same prompt.

### Does each score follow the thing it is about?

Every build now has three sets of scores and the measurements the benchmark already took of it. If a score means what its name says, builds that score higher should measure better on the thing the criterion names.

Twenty of the prompts hold four builds of a single style, so style cannot explain a score there. In those, a build in which no fault was found outscored a faulty build on robustness 51% of the time over 60 pairs, where a coin gives 50%; on the overall score, 55%.

<figure class="bb-chart bb-chart-tall" data-draw="v-lol"></figure>

Rank correlation between a build's score and a measurement of the same build, signed so that right of the centre line means the score moves the way the criterion claims. A dot inside the shaded band is no stronger than chance would give for that many builds. The filled dot uses each build's scores from the mixed prompts, so it also carries the differences between styles. The ring uses the prompts that hold four builds of one style, each score taken relative to its own prompt, and asks whether the judge can tell those builds apart. For lines of test code there is no claimed direction: right means more test code, higher score.

#### Faulty builds score lower on robustness for three styles, and not for the baseline

<div style="overflow-x: auto">

| Style | Builds with no fault found | Their mean robustness score | Builds with a fault found | Their mean robustness score |
| --- | --- | --- | --- | --- |
| Baseline (no skill) | 10 | 7.1 | 10 | 7.3 |
| Ponytail | 7 | 5.4 | 13 | 4.5 |
| Ken | 10 | 6.8 | 10 | 5.2 |
| Bunnyhug | 9 | 8.0 | 11 | 7.6 |

</div>

Mean robustness score, out of 10, over both judges. A fault is a hidden check that failed twice at any ticket, or anything the gauntlet found. The judges read the code and ran nothing.

### What a neutral maintainer paid

In this post, and in the benchmark behind it, the style that built a repository was also the style that extended it. Here one maintainer did all the work: Haiku with no skill. It made the same five changes in seven fault-free repositories of each style, 140 sessions in all, and the hidden checks scored each one.

The changes cost least in Ponytail's repositories and most in Bunnyhug's: \$0.019 a session against \$0.034, 73% more. They also took the most lines there. No session in any style ended with a failed check, so the styles differ here in what a change costs and not in whether it lands.

Most of Bunnyhug's gap comes from one ticket. On the huge-database bug a session cost \$0.075 in its repositories against \$0.042 in the baseline's; on the other four tickets it cost \$0.024 against \$0.019. The maintainer also had more to read there: 909k tokens a session against 636k.

#### The five changes cost least in Ponytail-built repositories and most in Bunnyhug-built ones

<figure class="bb-chart" data-draw="v-strip" data-key="m_cost" data-fmt="usd3" data-label="Cost of the five changes"></figure>

Each dot is one repository: the cost of five sessions, one per ticket, by Haiku with no skill. Seven repositories per style, all of them builds in which no check had found a fault.

#### They took the fewest lines in Ponytail-built repositories and the most in Bunnyhug-built ones

<figure class="bb-chart" data-draw="v-strip" data-key="m_lines" data-fmt="int" data-label="Source lines changed by the five changes"></figure>

Source lines added or removed over the five tickets, tests not counted.

#### Ticket by ticket: mean cost of a session, mean lines changed, and sessions that failed a check

<div style="overflow-x: auto">

| Ticket | Baseline (no skill) | Ponytail | Ken | Bunnyhug |
| --- | --- | --- | --- | --- |
| Shorter ids | \$0.022, 41 lines | \$0.017, 21 lines | \$0.021, 33 lines | \$0.027, 50 lines |
| Huge database | \$0.042, 91 lines | \$0.032, 48 lines | \$0.032, 69 lines | \$0.075, 119 lines |
| Empty blocks in the browser | \$0.019, 35 lines | \$0.015, 23 lines | \$0.020, 29 lines | \$0.024, 33 lines |
| Tidy the Pages list | \$0.017, 34 lines | \$0.017, 47 lines | \$0.019, 54 lines | \$0.022, 59 lines |
| Count the blocks | \$0.018, 25 lines | \$0.016, 20 lines | \$0.016, 20 lines | \$0.020, 32 lines |
| All five | \$0.024, 45 lines, 0 of 35 failed a check | \$0.019, 32 lines, 0 of 35 failed a check | \$0.021, 41 lines, 0 of 35 failed a check | \$0.034, 59 lines, 0 of 35 failed a check |

</div>

A failed check counts only if it failed again when the session was scored a second time. 4 of the 140 sessions were flagged on first scoring, each for a check that ran out of time or failed once, and all passed on the second. Every session did what its ticket asked.

### The same test on Opus-built code

Everything above is Haiku-built code. Opus built far fewer repositories: seven pass every check, three by the baseline, two by Bunnyhug and one each by Ponytail and Ken. The same five tickets were given to a maintainer with no skill in each, once with Haiku as the maintainer and once with Opus. With one to three repositories a style, read this as an anecdote.

With Haiku maintaining, a session cost least in Ken-built code (\$0.018) and most in Bunnyhug-built code (\$0.037). With Opus maintaining, least in Ponytail-built (\$0.55) and most in baseline-built (\$0.70).

So the order depends on who maintains. Haiku paid the most in Bunnyhug-built code here, as it did in Haiku-built code. Opus paid \$0.67 a session in Bunnyhug-built code against \$0.70 in baseline-built code: level, and a little under. Ponytail- and Ken-built code stayed cheapest for both maintainers.

One of Opus's 35 sessions, tidying the Pages list in a baseline-built repository, left the build broken: a test file it added does not type-check. It is the only session of all 210 in these maintenance runs to end with a failed check.

#### Haiku as maintainer: cheapest in Ken-built code, dearest in Bunnyhug-built

<figure class="bb-chart" data-draw="v-strip" data-src="opus_repos" data-key="h_cost" data-fmt="usd3" data-label="Cost of the five changes, Haiku as maintainer"></figure>

Each dot is one Opus-built repository: the cost of five sessions by Haiku with no skill.

#### Opus as maintainer: cheapest in Ponytail-built code, dearest in baseline-built

<figure class="bb-chart" data-draw="v-strip" data-src="opus_repos" data-key="o_cost" data-fmt="usd2" data-label="Cost of the five changes, Opus as maintainer"></figure>

The same repositories and tickets with Opus, no skill, as the maintainer.

<div style="overflow-x: auto">

| Built by | Repositories | Haiku maintains: cost a session | Lines changed | Failed a check | Opus maintains: cost a session | Lines changed | Failed a check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 3 | \$0.035 | 52 | 0 of 15 | \$0.70 | 72 | 1 of 15 |
| Ponytail | 1 | \$0.019 | 26 | 0 of 5 | \$0.55 | 60 | 0 of 5 |
| Ken | 1 | \$0.018 | 15 | 0 of 5 | \$0.57 | 63 | 0 of 5 |
| Bunnyhug | 2 | \$0.037 | 46 | 0 of 10 | \$0.67 | 71 | 0 of 10 |

</div>

Mean per session over five tickets. A failed check counts only if it failed twice. One session failed: it broke the build, so every check failed with it. Three of Opus's sessions ran across a two-hour sleep of the machine; they were set aside and run again.

### Planted bugs: what the tests and the type check catch

The tests score is meant to say how much confidence a suite gives that a change has not broken something. So each repository had 40 small bugs planted in its source, one at a time, and its own checks run against each.

A bug counts as caught when the tests fail or hang, or the type check refuses it. The first run of this test counted failing tests alone, and on that count Bunnyhug's tests caught the fewest. That left out the type check, which is the first half of every project's build and the thing Bunnyhug tells the agent to lean on before any test.

Outside the browser code the four styles are level: Ken 81%, Ponytail 81%, Bunnyhug 80%, Baseline 78%. The type check adds 8 points for Bunnyhug and at most 1 for any other style; on tests alone Bunnyhug's was the lowest, at 72%.

In code only the browser runs, no style wrote a test that reaches a component, so the type check does nearly all the catching: Bunnyhug 31%, Baseline 18%, Ponytail 10%, Ken 8%.

The judges' tests score follows neither count. It runs Bunnyhug 8.1, Baseline 7.6, Ken 6.9, Ponytail 5.5, and its link to bugs caught by tests or the type check is -0.07. What it does follow is the amount of test code (0.46). One Ken-built repository is left out because its own tests did not pass twice running before any bug was planted.

#### Outside the browser code, with the type check counted, the four styles are within 3 points of each other

<figure class="bb-chart" data-draw="v-strip" data-key="core_catch_t" data-fmt="pct" data-max="100" data-label="Planted bugs caught by tests or the type check, outside browser code"></figure>

Each dot is one Haiku-built repository: of 25 one-token changes to code that runs without a browser, the share its own tests or its own type check caught.

#### In browser code Bunnyhug's type check catches 31% of planted bugs; the others' catch 8% to 18%

<figure class="bb-chart" data-draw="v-strip" data-key="browser_catch_t" data-fmt="pct" data-max="100" data-label="Planted bugs caught by tests or the type check, browser code"></figure>

The same for 15 changes to code that only the browser bundle runs. No style wrote a test that renders a component, so nearly everything caught here is caught by the type check.

#### Haiku builds: tests alone against tests or the type check

<div style="overflow-x: auto">

| Built by | Repositories | Outside browser code: tests alone | Tests or type check | Browser code: tests alone | Tests or type check |
| --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 20 | 77% | 78% | 0% | 18% |
| Ponytail | 20 | 81% | 81% | 0% | 10% |
| Ken | 19 | 81% | 81% | 0% | 8% |
| Bunnyhug | 20 | 72% | 80% | 3% | 31% |

</div>

#### In server-side code no test runs, Bunnyhug's type check catches 26% of planted bugs; the others' catch 5% to 11%

<div style="overflow-x: auto">

| Where the bug was planted | Baseline (no skill) | Ponytail | Ken | Bunnyhug |
| --- | --- | --- | --- | --- |
| A spot the tests run | 86% of 448 | 87% of 461 | 88% of 431 | 88% of 433 |
| A server-side spot no test runs | 6% of 52 | 5% of 39 | 11% of 44 | 26% of 68 |
| A component spot no test runs | 18% of 300 | 10% of 300 | 8% of 285 | 31% of 299 |

</div>

Haiku builds. Each cell is the share caught by tests or the type check, of the bugs planted in that kind of spot. A spot counts as run when the unmodified suite executed the exact character the bug changes, in any process the tests started. Where tests run the code, the styles are level. Where they do not, only the type check can catch anything. Bunnyhug also leaves more server-side code unrun: 14% of its spots, against 8% of Ponytail's.

#### On Opus-built code the type check adds 11 points for Bunnyhug outside browser code and at most 2 for any other style

<div style="overflow-x: auto">

| Built by | Repositories | Outside browser code: tests alone | Tests or type check | Browser code: tests alone | Tests or type check | Left out |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 4 | 68% | 70% | 0% | 10% | 2 |
| Ponytail | 5 | 82% | 82% | 3% | 15% | 0 |
| Ken | 5 | 82% | 84% | 0% | 13% | 0 |
| Bunnyhug | 5 | 70% | 82% | 0% | 19% | 0 |

</div>

The same test on every Opus build of the eleven tickets: 4 by baseline, 5 by Ponytail, 5 by Ken, 5 by Bunnyhug. Left out are 2 baseline-built repositories whose own tests fail before any bug is planted; both ended unable to build. With this few repositories a style, a gap under about 18 points is within chance.

### Regressions: did a later change break what already worked?

A regression here is a hidden check that passed after one ticket and failed after a later one. The hidden checks drive the running app from outside, and every earlier check is run again after every ticket, so this is about behaviour and owes nothing to the tests an agent wrote. A feature that was delivered broken and never repaired is counted separately.

No Haiku build of any style regressed in 800 ticket steps. On Opus only the baseline did: in 3 of 6 builds a later ticket left the app unable to build, through a type error in a test file it had written, and 2 builds ended that way. No build made with a skill did. So Bunnyhug meets the bar, and so do Ponytail and Ken: the benchmark cannot rank the three on this.

#### While building the eleven tickets

<div style="overflow-x: auto">

| Built by | Haiku: builds with a regression | Haiku: builds with a feature delivered broken | Opus: builds with a regression | Opus: builds ending with one |
| --- | --- | --- | --- | --- |
| Baseline (no skill) | 0 of 20 | 5 of 20 | 3 of 6 | 2 of 6 |
| Ponytail | 0 of 20 | 5 of 20 | 0 of 5 | 0 of 5 |
| Ken | 0 of 20 | 4 of 20 | 0 of 5 | 0 of 5 |
| Bunnyhug | 0 of 20 | 6 of 20 | 0 of 5 | 0 of 5 |

</div>

A failed step counts only when it failed again on a second scoring (Haiku) or was not a lone check that ran out of time (Opus).

#### When a maintainer with no skill changed the code

<div style="overflow-x: auto">

| Code built by | Haiku maintaining Haiku-built | Haiku maintaining Opus-built | Opus maintaining Opus-built |
| --- | --- | --- | --- |
| Baseline (no skill) | 0 of 35 | 0 of 15 | 1 of 15 |
| Ponytail | 0 of 35 | 0 of 5 | 0 of 5 |
| Ken | 0 of 35 | 0 of 5 | 0 of 5 |
| Bunnyhug | 0 of 35 | 0 of 10 | 0 of 10 |

</div>

Sessions that ended with a failed hidden check, of the sessions run. Each session made one of five changes; the checks cover what the ticket asked, what it did not mention, and everything earlier.

### How much of the code could a plain unit test reach?

I want Bunnyhug to produce code for which a later rule of full unit-test coverage would not be a burden. Coverage as built does not show that; where the code sits does, roughly. A file is called plain here when a unit test can call it with values and nothing else: it imports no package and no Node built-in, uses no `process`, `fetch`, `document` or `window`, is not a component, and imports no file that does any of those. The measure is the share of decision-carrying code (the places a bug could be planted) that sits in plain files.

In Bunnyhug's builds that share is 54% on Haiku and 58% on Opus. In the other three styles it is 1% to 3% on Haiku and 4% to 5% on Opus: they keep their rules in the same files as the database and HTTP calls. Of the server-side spots no test runs today, 33 of Bunnyhug's 68 are already in plain files, against 1 of 135 for the other three together.

<div style="overflow-x: auto">

| Built by | Haiku: whole app | Haiku: server-side code | Haiku: lowest and highest build | Opus: whole app | Opus: server-side code |
| --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 3% | 4% | 0% to 30% | 5% | 6% |
| Ponytail | 1% | 1% | 0% to 5% | 4% | 5% |
| Ken | 3% | 3% | 0% to 27% | 5% | 7% |
| Bunnyhug | 54% | 63% | 30% to 71% | 58% | 71% |

</div>

More is better. The test is strict: a pure function in a file that also imports the database counts as needing I/O, though a unit test could still call it. So the gap is real and its size is overstated. Nobody has yet tried to take these repositories to full coverage, which is the direct test.

### Scattered edits: guided or unguided?

Bunnyhug touches more files per change than the other styles. My objection to calling that shotgun surgery: many files is harmless when each piece has its own job and the type checker complains if one is out of step. What makes scattered edits dangerous is the one that can be skipped without anything noticing. So each edit a build really made for its last two tickets was undone, alone, and the build's own type check and tests were run.

On single edits the objection holds. Bunnyhug's builds leave the smallest share of edits that nothing notices, on both models and both tickets, and its type check catches 71% of them on the feature ticket against 9 to 43% in the other styles. Ponytail's builds, which touch the fewest files, leave the most edits unguarded: fewer places, but nothing watching them except tests.

#### One edit undone: how many go unnoticed

<div style="overflow-x: auto">

| Built by | Opus builds: feature | Opus: rule change | Haiku builds: feature | Haiku: rule change | Caught by types (Opus, feature) | Caught by tests (Opus, feature) |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 1.5 (11%) | 2.0 (13%) | 2.5 (17%) | 2.8 (19%) | 43% | 38% |
| Ponytail | 3.4 (27%) | 3.0 (32%) | 2.2 (19%) | 3.2 (24%) | 9% | 59% |
| Ken | 1.8 (13%) | 1.8 (12%) | 2.1 (16%) | 3.1 (22%) | 34% | 46% |
| Bunnyhug | 1.8 (9%) | 1.0 (12%) | 1.4 (7%) | 1.4 (16%) | 71% | 16% |

</div>

Average number of a ticket's separate edits (hunks in source files) that could be undone with the type check and the tests still passing, and that number as a share of the ticket's edits. An undo whose only complaint is an unused import counts as unnoticed. The feature ticket is "duplicate a block"; the rule change is the text rules; both had to work through every way into the app.

#### A whole file's part undone: how many go unnoticed

<div style="overflow-x: auto">

| Built by | Opus builds: feature | Opus: rule change | Haiku builds: feature | Haiku: rule change | Caught by types (Opus, feature) | Caught by tests (Opus, feature) |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 1.0 (19%) | 1.5 (30%) | 1.0 (19%) | 1.6 (34%) | 29% | 52% |
| Ponytail | 1.4 (28%) | 1.2 (38%) | 1.1 (22%) | 1.4 (33%) | 0% | 72% |
| Ken | 1.0 (19%) | 1.2 (25%) | 1.1 (21%) | 1.5 (35%) | 15% | 65% |
| Bunnyhug | 2.2 (30%) | 2.0 (62%) | 1.5 (21%) | 1.6 (48%) | 53% | 17% |

</div>

Here a file is put back to how it was before the ticket, which imitates an agent that never opened it. Bunnyhug's builds notice least often, because a way-in file rolled back whole still compiles and the skill asks for few tests of such files. For the feature ticket that is not counted as a fault: whether every way in must offer every feature is a product decision. For the rule change it would be, if the rolled-back file left that way in on the old rule. So the 14 unnoticed server-side cases on the Opus builds were applied again and the benchmark's hidden checks run: 12 changed nothing a check could see. The 2 that did were both in one Bunnyhug build, where the ticket added a new text parser to the rules file and left the old one in place. A command-line or library file still calling the old parser compiles, and applies the old rule.

### The coverage rule: what does enforcing unit tests cost, and buy?

I hoped Bunnyhug's code would make a later rule of full unit-test coverage cheap to meet. To test that, a maintainer with no skill was given one ticket in each repository: every line of `.ts` source must be run by a unit test, meaning a test that calls the code in its own process without starting the server or the command-line tool as a separate process. Components were exempt, restructuring was allowed, behaviour had to stay the same. It was one session, with no second attempt.

The hope is not borne out on cost. Bunnyhug's code started far ahead (70% unit coverage as built against about 40%), needed the least restructuring, and was the only style in which every repository finished at 90% or more with either model maintaining. It was still the dearest to bring under the rule with a Haiku maintainer, at about twice Ponytail's cost, and with an Opus maintainer it cost 33% more than Ponytail's and 9% more than Ken's. The maintainer's bill is mostly reading, and there is more of Bunnyhug's code to read.

On what the rule bought, the skills end close together. With Opus maintaining Opus-built code, tests and the type check caught 96% of bugs planted outside browser code in Bunnyhug's repositories, 95% in Ken's, 94% in Ponytail's and 92% in the baseline's. No hidden check failed after any of the 66 sessions, so restructuring for testability was safe in every style.

#### Opus maintaining Opus-built code

<div style="overflow-x: auto">

| Built by | Repositories | Unit coverage before | After | At 90% or more | Session cost | Test lines added | Source lines changed | Bugs caught outside browser code | In browser code |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 4 | 46% | 99% | 4 of 4 | \$1.64 | 786 | 328 | 70% to 92% | 10% to 15% |
| Ponytail | 5 | 40% | 98% | 5 of 5 | \$1.09 | 370 | 326 | 82% to 94% | 15% to 20% |
| Ken | 5 | 40% | 99% | 5 of 5 | \$1.33 | 438 | 395 | 84% to 95% | 13% to 37% |
| Bunnyhug | 5 | 71% | 98% | 5 of 5 | \$1.44 | 276 | 92 | 81% to 96% | 22% to 35% |

</div>

Bunnyhug needed the fewest new test lines and a quarter of the source changes, and cost more than Ponytail and Ken all the same. One of its five repositories is left out of the bug columns: the maintainer wrote a test that sends an oversized request to the server inside the test process and fails about two runs in five with a connection reset, so that suite cannot grade a planted bug.

#### Haiku maintaining Opus-built code

<div style="overflow-x: auto">

| Built by | Repositories | Unit coverage before | After | At 90% or more | Session cost | Test lines added | Source lines changed | Bugs caught outside browser code | In browser code |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 4 | 46% | 88% | 2 of 4 | \$0.19 | 462 | 244 | 70% to 83% | 10% to 15% |
| Ponytail | 5 | 40% | 97% | 4 of 5 | \$0.20 | 287 | 124 | 82% to 93% | 15% to 20% |
| Ken | 5 | 40% | 100% | 4 of 5 | \$0.22 | 436 | 233 | 84% to 93% | 13% to 23% |
| Bunnyhug | 5 | 71% | 97% | 5 of 5 | \$0.35 | 528 | 121 | 82% to 90% | 19% to 19% |

</div>

#### Haiku maintaining Haiku-built code

<div style="overflow-x: auto">

| Built by | Repositories | Unit coverage before | After | At 90% or more | Session cost | Test lines added | Source lines changed | Bugs caught outside browser code | In browser code |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 7 | 39% | 96% | 5 of 7 | \$0.17 | 512 | 375 | 77% to 87% | 11% to 18% |
| Ponytail | 7 | 40% | 99% | 6 of 7 | \$0.15 | 411 | 286 | 82% to 91% | 10% to 10% |
| Ken | 7 | 42% | 96% | 4 of 7 | \$0.12 | 332 | 352 | 85% to 91% | 9% to 5% |
| Bunnyhug | 7 | 70% | 96% | 7 of 7 | \$0.30 | 662 | 141 | 78% to 90% | 28% to 46% |

</div>

Here Bunnyhug's repositories ended with the most bugs caught over all code, 205 of 280 against 171 at most, because more of its client-side logic sits in plain files outside the components and so came under the rule. Why its sessions cost most: the maintainer re-read 4.1 million tokens of context against 2.1 to 2.4 million, and every one of its sessions passed the 100,000-token point at which Haiku's price rises fivefold.

Unit coverage is the share of decision-carrying spots in `.ts` source that ran inside a process which had loaded a test file; it is stricter than Node's own line-coverage report. Coverage figures are medians, cost is the mean. Bug columns give tests or type check, before and after the session, with the bugs sampled afresh from the restructured source. Only one of the 66 results reached a true 100%. Six suites that hung or failed once while three were running together were run again alone; five passed three times and are counted.

### When would Bunnyhug be worth what it costs?

Bunnyhug is never the cheapest. On Opus a build costs \$7.83 against Ponytail's \$5.62, about \$0.20 more a ticket, and a later change by someone else costs \$0.67 against \$0.55. It also writes about twice the code: 1,490 lines against 726. On whether the app works, the three skills are level. So the case for it cannot be price or correctness. It has to be the shape of the code, at the moments when shape matters more than price.

#### Moments the measurements support

- **Starting the part of a system that holds the business rules, such as pricing, billing, eligibility or permissions.** The rules end up in a few files, apart from the database and HTTP code. 6 files hold the app's five rules, against 11 to 12; 58% of decision-carrying code can be called by a plain unit test on Opus builds, against 4 to 5%.
- **A stretch when rules keep changing: a new regulation, a pricing overhaul.** One rule change means fewer scattered edits. The rule-change ticket took 7 separate edits on Opus, against 12 to 16; on Haiku 12 against 15 to 16.
- **Code that will ship without good tests, or that tests cannot reach: interface code, glue, scripts.** The type checker becomes the safety net. Of bugs planted where no test runs, 26% were caught in server-side code and 31% in components, against 5 to 11% and 8 to 18% (Haiku builds).
- **Handing code to another team or another agent.** Readers asked which codebase they would take over prefer it. Blind judges ranked it first in 30 of 40 asks and never last.

Each row is a measured difference. None of them shows that the difference pays for itself: the maintenance tests in this report found Bunnyhug's code dearer to change, not cheaper.

#### Moments that are plausible but were not measured

These follow from the same shape of code. Nothing in the benchmark tests them.

- **Extracting logic for reuse:** sharing rules between server and client, or moving them to another service. Logic that imports nothing is the easy kind to move.
- **Code people will debug and extend by hand for years.** A rule you can call with values is easier to reproduce a fault in than one that needs a server and a database running.
- **A codebase expected to outgrow one person's head.** This is the skill's central bet. An app of eleven tickets and about 1,500 lines cannot test it.
- **A split by kind of work:** Bunnyhug for the core that holds the rules, a cheaper skill for features and glue around it. Each app here was built with one skill throughout, so mixing is untested. The nearest evidence is that a maintainer with no skill changed Bunnyhug's code in 55 sessions without breaking a check.

#### Moments it is the wrong tool

- **A run of feature work.** Adding a feature through every way in took 27 edits in 8 files on Opus, against 15 to 18 in 5: each way into the app has its own small file in each feature folder, so one feature means a few lines in many files. That is more to write and review, not more risk: the section on scattered edits shows those edits are the best guarded of any style.
- **Prototypes and small apps,** where there is no structure problem to solve and twice the code is twice the reading.
- **Work on a Haiku-class model.** There a Bunnyhug build costs about two and a half times a Ponytail one, and the coverage rule cost twice as much to meet in its code.

Edits are counted from each build's own history: separate changed places in source files for that ticket, median per style. The style's own agent made them, so its habits are mixed in with the shape of the code.

### The reading quiz

Every style's code could be read correctly: the sessions got 13.7 to 14.0 of 14 answers right, so the quiz cannot separate the styles on understanding. It can on effort. Answering cost least in Ponytail-built repositories and most in Bunnyhug-built ones, where the reader went through 71% more tokens. The judges scored readability the other way round: Bunnyhug 7.3, Ponytail 6.0.

<div style="overflow-x: auto">

| Built by | Repositories | Right answers of 14 | Cost per repository | Tokens read | Turns |
| --- | --- | --- | --- | --- | --- |
| Baseline (no skill) | 7 | 14.0 | \$0.0066 | 74,859 | 6.7 |
| Ponytail | 7 | 14.0 | \$0.0052 | 62,845 | 6.4 |
| Ken | 7 | 14.0 | \$0.0059 | 66,734 | 7.0 |
| Bunnyhug | 7 | 13.7 | \$0.0077 | 107,178 | 8.4 |

</div>

One read-only Haiku session per repository answered fourteen questions about the code without seeing the brief. Seven repositories per style.

### What Claude predicted beforehand

Claude ran these experiments, and wrote down what it expected before each one.

- The result above repeats on other builds, less strongly: Sonnet ranks Bunnyhug first in 8 to 13 of 20, Ponytail last in at least 12. **Wrong.** It repeated more strongly: first in 16 of 20. Ponytail was last in 11.
- Robustness as read does not find the faults: in same-style prompts a clean build outscores a faulty one at most 62% of the time. **Held.** A clean build outscored a faulty one 51% of the time over 60 pairs.
- The tests score follows the amount of test code (above 0.4) more than what the tests catch (below 0.3). **Held.** Test code: 0.46. Planted bugs caught: -0.23, so no link, and the sign is the wrong way.
- Changeability as judged is not what a neutral maintainer pays: cheapest in Ponytail-built repositories, dearest in Bunnyhug-built ones; no clear difference in failed checks. **Held.** Cheapest in Ponytail's (\$0.019 a session), dearest in Bunnyhug's (\$0.034). Sessions with a failed check: Baseline (no skill) 0, Ponytail 0, Ken 0, Bunnyhug 0 of 35.
- Planted bugs outside browser code: the baseline's tests catch most, then Ken's, with Bunnyhug's and Ponytail's lowest. Inside it only Bunnyhug's catch a noticeable share. **Mostly wrong.** On tests alone, outside: Ponytail 81%, Ken 81%, Baseline (no skill) 77%, Bunnyhug 72%. Inside: Bunnyhug 3%, Ken 0%, Baseline (no skill) 0%, Ponytail 0%. The prediction, like the test, forgot the type check.
- The quiz: every style at least 90% right with no real difference; Ponytail-built repositories cheapest to read. **Held.** 13.7 to 14.0 of 14 right. Cheapest in Ponytail's, dearest in Bunnyhug's.
- On Opus-built code, with either maintainer: cheapest in Ponytail-built, dearest in baseline-built, Bunnyhug between Ken and the baseline. No failed check with Opus maintaining; at most three of 35 with Haiku. **Partly.** Opus maintaining: cheapest Ponytail, dearest Baseline (no skill), and one session broke the build. Haiku maintaining: cheapest Ken, dearest Bunnyhug, no failed check.
- Opus builds, tests alone: the four styles' catch rates outside browser code fall within 15 points of each other. **Held.** Ponytail 82%, Ken 82%, Bunnyhug 70%, Baseline (no skill) 68%: a spread of 14 points.
- Opus builds, tests alone: Ponytail is first or second. **Held.** Ponytail is first.
- Opus builds, tests alone: in browser code every style catches under 10%. **Held.** No test caught more than 3% in any style.
- Opus-written tests catch more than Haiku-written ones in at least three of the four styles. **Wrong.** More in 2 of 4: Baseline (no skill) 68% against 77%, Ponytail 82% against 81%, Ken 82% against 81%, Bunnyhug 70% against 72%.
- With the type check counted, Bunnyhug's catch rate outside browser code rises by more points than any other style's, on Haiku and on Opus builds. (Written after seeing one repository.). **Held.** Haiku: 8 points against at most 1. Opus: 11 against at most 2.
- It closes at least half of Bunnyhug's gap to Ponytail on both, without putting Bunnyhug first on Haiku. **Held.** Haiku: the gap goes from 9 points to 1. Opus: from 11 to 0.
- In browser code the type check catches over 20% for every style. **Wrong.** Only Bunnyhug's does: Bunnyhug 31%, Baseline (no skill) 18%, Ponytail 10%, Ken 8%.
- On spots no test runs, the type check catches a larger share for Bunnyhug than for any other style on Haiku builds, in server-side code as well as in components. **Held.** Server-side: Baseline (no skill) 6%, Ponytail 5%, Ken 11%, Bunnyhug 26%. Components: Baseline (no skill) 18%, Ponytail 10%, Ken 8%, Bunnyhug 31%.
- On spots tests do run, the four styles are within 5 points of each other, tests or types. **Held.** 86% to 88%.
- A smaller share of Bunnyhug's server-side spots is run by its tests than of Ponytail's. **Held.** 86% of Bunnyhug's are run, 92% of Ponytail's.
- Bunnyhug has the largest share of its decision-carrying code in plain files, on Haiku and on Opus builds, by at least 10 points. **Held.** Haiku: 54% against at most 3%. Opus: 58% against at most 5%.
- Of the server-side spots no test runs today, a larger share is in plain files for Bunnyhug than for any other style on Haiku builds. **Held.** 33 of 68 for Bunnyhug; 1 of 135 for the other three together.
- Coverage rule, Haiku-built code: unit coverage at the start is highest in Bunnyhug-built repositories. **Held.** Baseline (no skill) 39%, Ponytail 40%, Ken 42%, Bunnyhug 70%.
- After the session at least 5 of 7 Bunnyhug-built repositories are at 90% or more, and fewer than 3 of 7 in each other style. **Wrong.** At 90% or more: Baseline (no skill) 5 of 7, Ponytail 6 of 7, Ken 4 of 7, Bunnyhug 7 of 7.
- The session costs least in Ponytail-built repositories and most in baseline-built ones; per point of coverage gained it costs least in Bunnyhug-built ones. **Wrong.** Cost: Ken \$0.12, Ponytail \$0.15, Baseline (no skill) \$0.17, Bunnyhug \$0.30. Bunnyhug was the dearest in total and per point.
- The median source lines changed is lowest in Bunnyhug-built repositories, under half of each other style's. **Held.** Baseline (no skill) 375, Ponytail 286, Ken 352, Bunnyhug 141.
- Sessions ending with a twice-failed hidden check: at most 1 of 7 in Bunnyhug-built repositories, at least 3 of 21 in the others. **Wrong.** None in any style: the restructuring broke nothing.
- After the rule, bugs caught outside browser code rise by 5 points or fewer in every style, most in Bunnyhug-built repositories. **Half right.** They rose 10 points for Baseline (no skill), 10 points for Ponytail, 6 points for Ken, 12 points for Bunnyhug.
- Coverage rule, Opus-built code: unit coverage at the start is highest in Bunnyhug's builds. **Held.** Baseline (no skill) 46%, Ponytail 40%, Ken 40%, Bunnyhug 71%.
- With Opus maintaining, at least 4 of 5 repositories of every style end at 90% or more; cost is least in Ponytail-built and most in baseline-built. **Held.** All 19 ended at 94% or more. Cost: Ponytail \$1.09, Ken \$1.33, Bunnyhug \$1.44, Baseline (no skill) \$1.64.
- With Opus maintaining, the median source lines changed is lowest in Bunnyhug-built repositories. **Held.** Baseline (no skill) 328, Ponytail 326, Ken 395, Bunnyhug 92.
- No Opus session ends with a twice-failed hidden check. **Held.** None did. One left an unreliable test of its own in a Bunnyhug-built repository.
- Undo one edit, feature ticket: the share of whole-file undos that nothing notices is lowest in Bunnyhug's builds on both models. **Wrong.** Opus: Baseline (no skill) 19%, Ponytail 28%, Ken 19%, Bunnyhug 30%. Bunnyhug's is the highest.
- The share caught by the type check is highest in Bunnyhug's builds on both, by at least 10 points. **Held.** Whole files, feature ticket, Opus: Baseline (no skill) 29%, Ponytail 0%, Ken 15%, Bunnyhug 53%.
- On Opus, Bunnyhug's builds have no more unnoticed single edits per feature than Ponytail's, despite more edits. **Held.** 1.8 against 3.4.
- In every style at least one single edit in five goes unnoticed. **Wrong.** Only Ponytail's builds reach that on Opus; Bunnyhug's are at 9% to 16%.
- At least half of Bunnyhug's unnoticed whole-file undos on the rule change break a hidden check. **Wrong.** 2 of 9 did, both in one build.

Each prediction was written into the benchmark's README before the experiment it concerns ran. Three sets were written after a trial on one or two repositories, and the README says so.

### How this was done, and its limits

- The builds are the 80 Haiku runs of the eleven-ticket benchmark, 20 per style, at their final state. Their measurements (faults, lines, rule files, test survival) were taken earlier and are unchanged.
- Judges: this post's prompt and seven criteria, unchanged, sent through the API with no tools. Twenty prompts, each with build n of every style, asked once of Sonnet 5.5 and once of Opus 5.5, and twenty more holding four builds of one style each, asked once of Sonnet 5.5. This cost \$38.55.
- The same-style prompts were asked about two hours after the others, once the API account's spending limit had been raised.
- Comparisons across styles use each build's two scores from the mixed prompts. Comparisons among builds of one style use its one score from a same-style prompt. A score depends on what else is in the prompt, so both are rougher than the correlations make them look.
- The neutral maintainer is one model, Haiku, with no skill, on five tickets written earlier as traps. A stronger model, or other tickets, could order the styles differently. The repositories are the first seven of each style in which no check had found a fault.
- The maintainer's 140 sessions cost \$3.45 and the quiz's 28 cost \$0.18.
- A planted bug counts as caught when the repository's tests fail or hang, or its type check (`tsc -b`, the first half of its build script) refuses the change. On the Haiku builds, of 3,160 planted bugs, 1,400 made a test fail, 144 made the suite hang, and the type check refused 234 of the 1,616 the tests let pass.
- The type check was added a day after the first results, when I pointed out that the test ignored it. The tests-only figures are kept in the table for comparison.
- Whether a test runs a spot comes from one run of each unmodified suite with Node's coverage recording, which follows the servers and command-line processes the tests start. In 18 cases a test failed on a bug planted where nothing was recorded running, so about 1% of spots are misclassified.
- The Opus-built planted-bug results use every Opus build of the eleven tickets: the eight that existed and thirteen built on 25 November for this test.
- One Ken-built Opus repository's suite hung the first time, while other checks were running on the same machine. Run again alone it passed three times, and that second run is the one counted.
- On Opus builds the split by whether a test runs the spot has 8 to 15 untested server-side spots a style, too few to compare; the table shows Haiku builds only.
- Planted bugs are one-token changes (a flipped comparison, a dropped negation, a throw that does not throw, and the like), sampled with a fixed seed: 25 in code that runs without a browser and 15 in code only the browser bundle imports. The front end was not rebuilt for each, and some changes cannot alter behaviour, so no suite could reach 100%.
- The quiz measures the cost of finding fourteen facts, not the cost of understanding a design. A longer codebase that is clearer line by line would still cost more here.
- The Opus-built section has one to three repositories a style. It can show that something is possible; it cannot show that it is typical.
- Bunnyhug, as tested here, is the eighth revision of a skill tuned on the eleven tickets these repositories were built from. The five maintenance tickets were not among them.
- Predictions and method were written into the benchmark's README before the experiments ran. One definition changed before any test ran: browser code is decided by following imports, not by folder.
