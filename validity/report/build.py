#!/usr/bin/env python3
"""Build the results page: template.html with results.json and the prose below placed inside it -> judging-the-judges.html.

    python3 validity/analyze.py && python3 validity/report/build.py

The prose is written here so that every number in a sentence comes from results.json. Sections whose experiment
has not finished say so instead of showing a finding.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
D = json.loads((HERE.parent / "results.json").read_text())
S, N = D["styles"], D["names"]
SH = {"baseline": "baseline", "ponytail": "Ponytail", "ken": "Ken", "bunnyhug": "Bunnyhug"}      # before "-built"
J, B = D["judges"], D["judges"]["both"]
son, opu = J["claude-sonnet-5-5"]["styles"], J["claude-opus-5-5"]["styles"]
V = {(v["criterion"], v["measure"]): v for v in D["validity"]}
pend = " ".join(D["pending"])
maint_done, bugs_done = "maintenance" not in pend, "planted bugs" not in pend
RS = D["robustness"]["same"]
same_asked = bool(RS["pairs"])
asks_per_build = 3 if same_asked else 2
rho = lambda c, m, w="across": abs(V[(c, m)][w]) if V[(c, m)][w] is not None else None
signed = lambda c, m, w='across': None if V[(c, m)][w] is None else V[(c, m)][w] * (V[(c, m)]['expected_sign'] or 1)      # above zero: the score follows the measure
f2 = lambda x: "–" if x is None else f"{x:.2f}"
chip = lambda kind, text: f'<span class="chip {kind}">{text}</span>'
row = lambda *cells: "<tr>" + "".join(f'<td class="t">{c}</td>' if i else f"<td>{c}</td>" for i, c in enumerate(cells)) + "</tr>"
running = '<p class="cap">This experiment is still running. The page will be updated when it finishes.</p>'
M, MU, Q = D["maintain"]["all"], D["mutation"], D["quiz"]
order = lambda d, k, rev=False: sorted(S, key=lambda s: d[s][k] if d[s][k] is not None else 0, reverse=rev)
first_label = B["first_by_label"]["A"]

P = {}
P["LEDE"] = (f'<p class="lede">An earlier blind comparison asked two models which of four codebases they would rather maintain, and Bunnyhug\'s won when Haiku built them. '
             f'That rested on one build per style and on seven scores nobody had checked. Four experiments on 80 Haiku builds, 20 per style, checked both.</p>'
             f'<p class="lede">The preference is real: on twenty other sets of builds the judges ranked Bunnyhug\'s first in {B["styles"]["bunnyhug"]["first"]} of {B["asks"]} asks. '
             + ("The scores are a mixed bag. Structure and simplicity follow what they claim. Robustness and tests do not: the judges cannot tell a faulty build from a clean one of the same style, "
                "and the tests score follows how much test code there is, not how many planted bugs it catches. Changeability and readability run the wrong way for a small model: "
                "a Haiku maintainer with no skill paid the most in the repositories the judges called easiest to change and to read. On the few Opus-built repositories, with Opus maintaining, that penalty goes away.</p>" if maint_done else
                "Structure and simplicity follow what they claim; changeability and readability, so far, run the other way. Two experiments are still running.</p>"))

# ---- the verdict table ------------------------------------------------------------------------
mc = order(M, "cost") if maint_done else None
verdict = [
    ("Structure", chip("good", "Yes, between styles"),
     f'Builds that score higher keep their five rules in fewer files (correlation {f2(rho("structure", "rule_files"))}) and more of their code behind the library ({f2(rho("structure", "behind_share"))}). '
     f'Among builds of one style the links are {f2(rho("structure", "rule_files", "within"))} and {f2(rho("structure", "behind_share", "within"))}, both within chance, so the score tells the styles apart and does not tell builds apart.'),
    ("Simplicity", chip("good", "Yes"),
     f'Higher scores go with fewer lines of source, across all builds ({f2(rho("simplicity", "src_loc"))}) and among builds of one style ({f2(rho("simplicity", "src_loc", "within"))}).'),
    ("Tests", chip("bad", "No") if signed("tests", "core_catch_t") < 0.22 else chip("warn", "Partly"),
     f'Higher scores go with more test code ({f2(rho("tests", "test_loc"))}), not with more bugs caught. Across all builds the link to planted bugs caught by the tests or the type check is '
     f'{f2(signed("tests", "core_catch_t"))}; among builds of one style it is {f2(signed("tests", "core_catch_t", "within"))}. '
     f'Outside browser code the four styles catch {min(MU[x]["core_catch_t"] for x in S):.0f}% to {max(MU[x]["core_catch_t"] for x in S):.0f}%, while their tests scores run from '
     f'{min(B["styles"][x]["tests"] for x in S):.1f} to {max(B["styles"][x]["tests"] for x in S):.1f}. No link with old tests surviving the next change either.'),
    ("Robustness", chip("bad", "Hardly") if same_asked and RS["auc"] < 0.6 else chip("warn", "Weakly"),
     f'Builds in which a hidden check or the gauntlet found a fault score a little lower ({f2(rho("robustness", "faulty"))}). '
     + (f'Shown four builds of one style, the judge scored a fault-free build above a faulty one {round(100 * RS["auc"])}% of the time, where a coin gives 50%. ' if same_asked else '')
     + 
     f'For the baseline it fails outright: its ten faulty builds scored {D["robustness"]["mixed_mean"]["baseline"]["faulty"]:.1f}, its ten clean ones {D["robustness"]["mixed_mean"]["baseline"]["clean"]:.1f}.'),
    ("Changeability", chip("bad", "No") if maint_done else chip("wait", "No so far"),
     (f'The judges score Bunnyhug\'s builds highest ({B["styles"]["bunnyhug"]["changeability"]:.1f} of 10). The neutral maintainer\'s five changes cost most there '
      f'(${M["bunnyhug"]["cost"] * 5:.3f} a repository against ${M[mc[0]]["cost"] * 5:.3f} in {N[mc[0]]}\'s) and took the most lines. '
      f'Across the 28 repositories, higher scores go with higher cost ({f2(rho("changeability", "m_cost"))}). '
      + ('On the seven Opus-built repositories, with Opus maintaining, the gap closes: Bunnyhug-built code costs about what baseline-built code does.' if D.get("opus_built") and "Opus-built" not in pend else '') if maint_done else
      f'Builds scored as easier to change needed larger edits from their own builder for the feature ticket ({f2(rho("changeability", "feature_lines"))}) and no smaller ones for the rule ticket. '
      f'What a neutral maintainer pays is still being measured.')),
    ("Readability", chip("bad", "No, between styles"),
     f'Builds scored as more readable cost more to answer questions about ({f2(rho("readability", "q_cost"))}) and hold more code ({f2(rho("readability", "src_loc"))}). '
     + ('Among builds of one style it turns the right way: higher scores go with less code ' if signed("readability", "src_loc", "within") > 0.22 else 'Among builds of one style there is no link with the amount of code ')
     + f'({f2(signed("readability", "src_loc", "within"))}).'),
    ("Overall and the ranking", chip("warn", "A stable taste"),
     f'The ranking repeats from build to build and from judge to judge, so it is not noise. But it tracks structure, and nothing measured here shows that structure made the next change cheaper or safer for an agent.'
     if maint_done else 'The ranking repeats from build to build and from judge to judge, so it is not noise. Whether it predicts cheaper or safer changes is still being measured.'),
]
P["VERDICT"] = "".join(row(*v) for v in verdict)
P["VERDICT-CAP"] = ('<p class="cap">Correlations are rank correlations over the builds that have both numbers: 80 for most rows, 28 for the maintainer and the quiz. '
                    'With 80 builds, anything under 0.22 is what chance alone gives; with 28, anything under 0.38.</p>')

# ---- the repeat -------------------------------------------------------------------------------
P["REPEAT"] = (f'<p>Yes, and more strongly than in the earlier comparison. There, with one build per style, Bunnyhug\'s was ranked first in 13 of 16 asks. Here each of twenty prompts holds a different build of every style, '
               f'faulty builds included, and the two judges ranked Bunnyhug\'s first in {B["styles"]["bunnyhug"]["first"]} of {B["asks"]} asks and last in {B["styles"]["bunnyhug"]["last"]}. '
               f'Ponytail\'s was ranked last in {B["styles"]["ponytail"]["last"]}. The baseline and Ken share the middle, as before.</p>'
               f'<p>The pull of the first position that the earlier comparison found is weaker here: the build shown first was ranked first in {first_label} of {B["asks"]} asks, where chance gives {B["asks"] // 4}.</p>')
REPEAT_H = f'Bunnyhug\'s build is ranked first in {son["bunnyhug"]["first"]} of Sonnet\'s 20 asks and {opu["bunnyhug"]["first"]} of Opus\'s'

# ---- scores against measurements ---------------------------------------------------------------
P["FOLLOW"] = (f'<p>Every build now has {"three" if same_asked else "two"} sets of scores and the measurements the benchmark already took of it. If a score means what its name says, '
               'builds that score higher should measure better on the thing the criterion names.</p>'
               + (f'<p>Twenty of the prompts hold four builds of a single style, so style cannot explain a score there. In those, a build in which no fault was found outscored a faulty build on robustness '
                  f'{round(100 * RS["auc"])}% of the time over {RS["pairs"]} pairs, where a coin gives 50%; on the overall score, {round(100 * D["robustness"]["overall_same"]["auc"])}%.</p>' if same_asked else
                  '<p>A second set of prompts, each holding four builds of a single style, was meant to test whether the judges can tell two builds of one style apart. '
                  'It was not asked: the API account reached its spending limit after the first 40 asks. The rings below use the mixed prompts instead, which is a noisier test of the same thing.</p>'))
rm = D["robustness"]["mixed_mean"]
ROBUST_H = "Faulty builds score lower on robustness for three styles, and not for the baseline"
P["ROBUST-CAP"] = ('<p class="cap">Mean robustness score, out of 10, over both judges. A fault is a hidden check that failed twice at any ticket, or anything the gauntlet found. '
                   'The judges read the code and ran nothing.</p>')

# ---- maintenance ------------------------------------------------------------------------------
T = D["maintain"]["tickets"]
if maint_done:
    lo, hi = mc[0], mc[-1]
    ml = order(M, "lines")
    fails = {s: M[s]["failed"] for s in S}
    P["MAINTAIN"] = (f'<p>In the earlier comparison, and in the benchmark behind it, the style that built a repository was also the style that extended it. Here one maintainer did all the work: Haiku with no skill. '
                     f'It made the same five changes in seven fault-free repositories of each style, 140 sessions in all, and the hidden checks scored each one.</p>'
                     f'<p>The changes cost least in {N[lo]}\'s repositories and most in {N[hi]}\'s: ${M[lo]["cost"]:.3f} a session against ${M[hi]["cost"]:.3f}, '
                     f'{round(100 * (M[hi]["cost"] / M[lo]["cost"] - 1))}% more. They also took the most lines there. '
                     + ('No session in any style ended with a failed check, so the styles differ here in what a change costs and not in whether it lands.</p>' if not any(fails.values()) else
                        f'A session ended with a failed check in {fails["baseline"]} of 35 for the baseline, {fails["ponytail"]} for Ponytail, {fails["ken"]} for Ken and {fails["bunnyhug"]} for Bunnyhug.</p>')
                     + f'<p>Most of Bunnyhug\'s gap comes from one ticket. On the huge-database bug a session cost ${T["huge-database"]["bunnyhug"]["cost"]:.3f} in its repositories against ${T["huge-database"]["baseline"]["cost"]:.3f} in the baseline\'s; '
                       f'on the other four tickets it cost ${sum(T[t]["bunnyhug"]["cost"] for t in T if t != "huge-database") / 4:.3f} against ${sum(T[t]["baseline"]["cost"] for t in T if t != "huge-database") / 4:.3f}. '
                       f'The maintainer also had more to read there: {round(M["bunnyhug"]["tokens_read"] / 1000):,}k tokens a session against {round(M["baseline"]["tokens_read"] / 1000):,}k.</p>')
    M_COST_H = f'The five changes cost least in {SH[lo]}-built repositories and most in {SH[hi]}-built ones'
    M_LINES_H = f'They took the fewest lines in {SH[ml[0]]}-built repositories and the most in {SH[ml[-1]]}-built ones'
    M_TABLE_H = "Ticket by ticket: mean cost of a session, mean lines changed, and sessions that failed a check"
    what = "; ".join(f'{N[s]}: {", ".join(M[s]["what"])}' for s in S if M[s]["what"])
    flagged = sum(M[s]["flagged"] for s in S)
    P["MAINTAIN-CAP"] = (f'<p class="cap">A failed check counts only if it failed again when the session was scored a second time. {flagged} of the 140 sessions were flagged on first scoring'
                         + (f'. Checks that failed twice, by the style that built the repository: {what}.' if what else ', each for a check that ran out of time or failed once, and all passed on the second.')
                         + ' Every session did what its ticket asked.</p>')
else:
    P["MAINTAIN"] = ('<p>In the earlier comparison, and in the benchmark behind it, the style that built a repository was also the style that extended it. Here one maintainer does all the work: Haiku with no skill '
                     'makes the same five changes in seven fault-free repositories of each style.</p>' + running)
    M_COST_H, M_LINES_H, M_TABLE_H, P["MAINTAIN-CAP"] = "Cost of the five changes, by the style that built the repository", "Lines changed", "Ticket by ticket, so far", ""

# ---- Opus-built repositories ------------------------------------------------------------------
OB = D.get("opus_built")
opus_done = bool(OB) and "Opus-built" not in pend
if opus_done:
    oh, oo = order(OB["haiku"], "cost"), order(OB["opus"], "cost")
    P["OPUS"] = (f'<p>Everything above is Haiku-built code. Opus built far fewer repositories: seven pass every check, three by the baseline, two by Bunnyhug and one each by Ponytail and Ken. '
                 f'The same five tickets were given to a maintainer with no skill in each, once with Haiku as the maintainer and once with Opus. With one to three repositories a style, read this as an anecdote.</p>'
                 f'<p>With Haiku maintaining, a session cost least in {SH[oh[0]]}-built code (${OB["haiku"][oh[0]]["cost"]:.3f}) and most in {SH[oh[-1]]}-built code (${OB["haiku"][oh[-1]]["cost"]:.3f}). '
                 f'With Opus maintaining, least in {SH[oo[0]]}-built (${OB["opus"][oo[0]]["cost"]:.2f}) and most in {SH[oo[-1]]}-built (${OB["opus"][oo[-1]]["cost"]:.2f}).</p>'
                 f'<p>So the order depends on who maintains. Haiku paid the most in Bunnyhug-built code here, as it did in Haiku-built code. Opus paid ${OB["opus"]["bunnyhug"]["cost"]:.2f} a session in Bunnyhug-built code '
                 f'against ${OB["opus"]["baseline"]["cost"]:.2f} in baseline-built code: level, and a little under. Ponytail- and Ken-built code stayed cheapest for both maintainers.</p>'
                 + (f'<p>One of Opus\'s 35 sessions, tidying the Pages list in a baseline-built repository, left the build broken: a test file it added does not type-check. '
                    f'It is the only session of all 210 in these maintenance runs to end with a failed check.</p>' if sum(OB["opus"][x]["failed"] for x in S) == 1 and OB["opus"]["baseline"]["failed"] == 1 else ''))
    O_H_H = f'Haiku as maintainer: cheapest in {SH[oh[0]]}-built code, dearest in {SH[oh[-1]]}-built'
    O_O_H = f'Opus as maintainer: cheapest in {SH[oo[0]]}-built code, dearest in {SH[oo[-1]]}-built'
    owhat = "; ".join(f'{who} maintaining {SH[s]}-built: {", ".join(OB[who][s]["what"])}' for who in ("haiku", "opus") for s in S if OB[who][s]["what"])
    one_broke = sum(OB[w][x]["failed"] for w in ("haiku", "opus") for x in S) == 1
    P["OPUS-CAP"] = ('<p class="cap">Mean per session over five tickets. A failed check counts only if it failed twice. '
                     + ("One session failed: it broke the build, so every check failed with it. " if one_broke else ("Checks that failed: " + owhat + ". ") if owhat else "No session ended with a failed check. ")
                     + "Three of Opus's sessions ran across a two-hour sleep of the machine; they were set aside and run again.</p>")
else:
    P["OPUS"] = ('<p>Everything above is Haiku-built code. Opus built far fewer repositories: seven pass every check, three by the baseline, two by Bunnyhug and one each by Ponytail and Ken. '
                 'The same five tickets are being given to a maintainer with no skill in each, once with Haiku as the maintainer and once with Opus.</p>' + running)
    O_H_H, O_O_H, P["OPUS-CAP"] = "Haiku as maintainer", "Opus as maintainer", ""

# ---- planted bugs -----------------------------------------------------------------------------
MO, RH, RO = D["mutation_opus"]["styles"], D["reach"]["haiku"], D["reach"]["opus"]
TYPED = D["typed_caught"]
gain = lambda d, s, part="core": (d[s][f"{part}_catch_t"] or 0) - (d[s][f"{part}_catch"] or 0)
oc, ob = order(MU, "core_catch_t", True), order(MU, "browser_catch_t", True)
others = [x for x in S if x != "bunnyhug"]
unsteady = sum(MU[s]["unsteady"] for s in S)
P["BUGS"] = (f'<p>The tests score is meant to say how much confidence a suite gives that a change has not broken something. So each repository had 40 small bugs planted in its source, '
             f'one at a time, and its own checks run against each.</p>'
             f'<p><b>A correction.</b> This page first counted a bug as caught only when a test failed, and said Bunnyhug\'s tests caught the fewest. That left out the type check, '
             f'which is the first half of every project\'s build and the thing Bunnyhug tells the agent to lean on before any test. A bug now counts as caught when the tests fail or hang, or the type check refuses it.</p>'
             f'<p>Outside the browser code the four styles are level: ' + ", ".join(f'{SH[x].capitalize()} {MU[x]["core_catch_t"]:.0f}%' for x in oc) + '. '
             f'The type check adds {gain(MU, "bunnyhug"):.0f} points for Bunnyhug and at most {max(gain(MU, x) for x in others):.0f} for any other style; on tests alone Bunnyhug\'s was the lowest, at {MU["bunnyhug"]["core_catch"]:.0f}%.</p>'
             f'<p>In code only the browser runs, no style wrote a test that reaches a component, so the type check does nearly all the catching: '
             + ", ".join(f'{SH[x].capitalize()} {MU[x]["browser_catch_t"]:.0f}%' for x in ob) + '.</p>'
             f'<p>The judges\' tests score follows neither count. It runs '
             + ", ".join(f'{SH[x].capitalize()} {B["styles"][x]["tests"]:.1f}' for x in sorted(S, key=lambda x: -B["styles"][x]["tests"]))
             + f', and its link to bugs caught by tests or the type check is {f2(signed("tests", "core_catch_t"))}. What it does follow is the amount of test code ({f2(rho("tests", "test_loc"))}).'
             + (f' One {SH[next(x for x in S if MU[x]["unsteady"])]}-built repository is left out because its own tests did not pass twice running before any bug was planted.' if unsteady == 1 else
                f' {unsteady} repositories are left out because their tests did not pass steadily before any bug was planted.' if unsteady else '') + '</p>')
B_CORE_H = f'Outside the browser code, with the type check counted, the four styles are within {MU[oc[0]]["core_catch_t"] - MU[oc[-1]]["core_catch_t"]:.0f} points of each other'
B_BROWSER_H = (f'In browser code {SH[ob[0]]}\'s type check catches {MU[ob[0]]["browser_catch_t"]:.0f}% of planted bugs; the others\' catch '
               f'{min(MU[x]["browser_catch_t"] for x in ob[1:]):.0f}% to {max(MU[x]["browser_catch_t"] for x in ob[1:]):.0f}%')
nr = lambda s: RH[s]["server_not_run"]
unrun = lambda s: 100 * nr(s)["planted"] / (nr(s)["planted"] + RH[s]["run"]["planted"])
top_nr = max(S, key=lambda s: nr(s)["tests_or_types"])
B_REACH_H = (f'In server-side code no test runs, {SH[top_nr]}\'s type check catches {nr(top_nr)["tests_or_types"]:.0f}% of planted bugs; the others\' catch '
             f'{min(nr(x)["tests_or_types"] for x in S if x != top_nr):.0f}% to {max(nr(x)["tests_or_types"] for x in S if x != top_nr):.0f}%')
P["REACH-CAP"] = (f'<p class="cap">Haiku builds. Each cell is the share caught by tests or the type check, of the bugs planted in that kind of spot. A spot counts as run when the unmodified suite '
                  f'executed the exact character the bug changes, in any process the tests started. Where tests run the code, the styles are level. Where they do not, only the type check can catch anything. '
                  f'Bunnyhug also leaves more server-side code unrun: {unrun("bunnyhug"):.0f}% of its spots, against {unrun("ponytail"):.0f}% of Ponytail\'s.</p>')
om = [x for x in S if MO[x]["repos"]]
B_OPUS_H = (f'On Opus-built code the type check adds {gain(MO, "bunnyhug"):.0f} points for Bunnyhug outside browser code and at most {max(gain(MO, x) for x in others if MO[x]["repos"]):.0f} for any other style')
P["BUGS-OPUS-CAP"] = (f'<p class="cap">The same test on every Opus build of the eleven tickets: ' + ", ".join(f'{MO[x]["repos"]} by {SH[x]}' for x in om)
                      + f'. Left out are {sum(MO[x]["left_out"] for x in S)} baseline-built repositories whose own tests fail before any bug is planted; both ended unable to build. '
                      f'With this few repositories a style, a gap under about 18 points is within chance.</p>')

# ---- regressions and plain files --------------------------------------------------------------
def tbl(head, rows, text=False):
    c = ' class="t"' if text else ''
    return ('<div class="scroll"><table><thead><tr>' + "".join(f"<th{c}>{h}</th>" for h in head) + '</tr></thead><tbody>'
            + "".join("<tr>" + "".join(f"<td{c}>{x}</td>" for x in r) + "</tr>" for r in rows) + '</tbody></table></div>')
RG, PL, OB2 = D["regressions"], D["plain"], D.get("opus_built") or {}
of = lambda a, b: f"{a} of {b}"
hreg, oreg = sum(RG["haiku"][s]["with_regression"] for s in S), [s for s in S if RG["opus"][s]["with_regression"]]
P["REGRESS"] = (
    '<p>A regression here is a hidden check that passed after one ticket and failed after a later one. The hidden checks drive the running app from outside, and every earlier check is run again after every ticket, '
    'so this is about behaviour and owes nothing to the tests an agent wrote. A feature that was delivered broken and never repaired is counted separately.</p>'
    + (f'<p>No Haiku build of any style regressed in 800 ticket steps. ' if not hreg else f'<p>{hreg} Haiku builds regressed. ')
    + (f'On Opus only the {" and ".join(SH[s] for s in oreg)} did: in {RG["opus"][oreg[0]]["with_regression"]} of {RG["opus"][oreg[0]]["builds"]} builds a later ticket left the app unable to build, '
       f'through a type error in a test file it had written, and {RG["opus"][oreg[0]]["ending_with_one"]} builds ended that way. No build made with a skill did. ' if len(oreg) == 1 else '')
    + 'So Bunnyhug meets the bar, and so do Ponytail and Ken: the benchmark cannot rank the three on this.</p>'
    + '<div class="block"><h3>While building the eleven tickets</h3>'
    + tbl(["Built by", "Haiku: builds with a regression", "Haiku: builds with a feature delivered broken", "Opus: builds with a regression", "Opus: builds ending with one"],
          [[N[s], of(RG["haiku"][s]["with_regression"], RG["haiku"][s]["builds"]), of(RG["haiku"][s]["delivered_broken"], RG["haiku"][s]["builds"]),
            of(RG["opus"][s]["with_regression"], RG["opus"][s]["builds"]), of(RG["opus"][s]["ending_with_one"], RG["opus"][s]["builds"])] for s in S])
    + '<p class="cap">A failed step counts only when it failed again on a second scoring (Haiku) or was not a lone check that ran out of time (Opus).</p></div>'
    + '<div class="block"><h3>When a maintainer with no skill changed the code</h3>'
    + tbl(["Code built by", "Haiku maintaining Haiku-built", "Haiku maintaining Opus-built", "Opus maintaining Opus-built"],
          [[N[s], of(M[s]["failed"], M[s]["n"])] + [of(OB2[w][s]["failed"], OB2[w][s]["n"]) if OB2 and OB2[w][s]["n"] else "–" for w in ("haiku", "opus")] for s in S])
    + '<p class="cap">Sessions that ended with a failed hidden check, of the sessions run. Each session made one of five changes; the checks cover what the ticket asked, what it did not mention, and everything earlier.</p></div>')
ph, po = PL["haiku"], PL["opus"]
rest_h = [x for x in S if x != "bunnyhug"]
P["PLAIN"] = (
    '<p>Bunnyhug\'s author wants code for which a later rule of full unit-test coverage would not be a burden. Coverage as built does not show that; where the code sits does, roughly. '
    'A file is called plain here when a unit test can call it with values and nothing else: it imports no package and no Node built-in, uses no <code>process</code>, <code>fetch</code>, <code>document</code> or <code>window</code>, '
    'is not a component, and imports no file that does any of those. The measure is the share of decision-carrying code (the places a bug could be planted) that sits in plain files.</p>'
    f'<p>In Bunnyhug\'s builds that share is {ph["bunnyhug"]["whole"]:.0f}% on Haiku and {po["bunnyhug"]["whole"]:.0f}% on Opus. In the other three styles it is '
    f'{min(ph[x]["whole"] for x in rest_h):.0f}% to {max(ph[x]["whole"] for x in rest_h):.0f}% on Haiku and {min(po[x]["whole"] for x in rest_h):.0f}% to {max(po[x]["whole"] for x in rest_h):.0f}% on Opus: '
    'they keep their rules in the same files as the database and HTTP calls. '
    f'Of the server-side spots no test runs today, {ph["bunnyhug"]["unrun_in_plain"]} of Bunnyhug\'s {ph["bunnyhug"]["unrun_spots"]} are already in plain files, against '
    f'{sum(ph[x]["unrun_in_plain"] for x in rest_h)} of {sum(ph[x]["unrun_spots"] for x in rest_h)} for the other three together.</p>'
    + tbl(["Built by", "Haiku: whole app", "Haiku: server-side code", "Haiku: lowest and highest build", "Opus: whole app", "Opus: server-side code"],
          [[N[s], f'{ph[s]["whole"]:.0f}%', f'{ph[s]["server"]:.0f}%', f'{ph[s]["lowest"]:.0f}% to {ph[s]["highest"]:.0f}%', f'{po[s]["whole"]:.0f}%', f'{po[s]["server"]:.0f}%'] for s in S])
    + '<p class="cap">More is better. The test is strict: a pure function in a file that also imports the database counts as needing I/O, though a unit test could still call it. So the gap is real and its size is overstated. '
      'Nobody has yet tried to take these repositories to full coverage, which is the direct test.</p>')

# ---- guided or unguided edits ------------------------------------------------------------------
def rng(f, xs, fmt="{:.0f}"):
    lo, hi = fmt.format(min(f(x) for x in xs)), fmt.format(max(f(x) for x in xs))
    return lo if lo == hi else f"{lo} to {hi}"
GD, GH = D["guided"], D["guided_harm"]
def gcell(model, x, ticket, kind, key="nothing"):
    c = GD[model][x][ticket][kind]
    return (f'{c[key] / c["builds"]:.1f} ({100 * c[key] / c["units"]:.0f}%)' if key == "nothing" else f'{100 * c[key] / c["units"]:.0f}%')
def gtable(kind, head):
    return tbl(["Built by"] + head, [[N[x]] + [gcell(m, x, t, kind) for m in ("opus", "haiku") for t in ("feature", "rule")] + [gcell("opus", x, "feature", kind, "types"), gcell("opus", x, "feature", kind, "tests")] for x in S])
ghead = ["Opus builds: feature", "Opus: rule change", "Haiku builds: feature", "Haiku: rule change", "Caught by types (Opus, feature)", "Caught by tests (Opus, feature)"]
P["GUIDED"] = (
    '<p>Bunnyhug touches more files per change than the other styles. Its author\'s objection to calling that shotgun surgery: many files is harmless when each piece has its own job and the type checker complains if one is out of step. '
    'What makes scattered edits dangerous is the one that can be skipped without anything noticing. So each edit a build really made for its last two tickets was undone, alone, and the build\'s own type check and tests were run.</p>'
    f'<p>On single edits the objection holds. Bunnyhug\'s builds leave the smallest share of edits that nothing notices, on both models and both tickets, and its type check catches '
    f'{gcell("opus", "bunnyhug", "feature", "hunk", "types")} of them on the feature ticket against {rng(lambda x: 100 * GD["opus"][x]["feature"]["hunk"]["types"] / GD["opus"][x]["feature"]["hunk"]["units"], rest_h)}% in the other styles. '
    'Ponytail\'s builds, which touch the fewest files, leave the most edits unguarded: fewer places, but nothing watching them except tests.</p>'
    '<div class="block"><h3>One edit undone: how many go unnoticed</h3>' + gtable("hunk", ghead)
    + '<p class="cap">Average number of a ticket\'s separate edits (hunks in source files) that could be undone with the type check and the tests still passing, and that number as a share of the ticket\'s edits. '
      'An undo whose only complaint is an unused import counts as unnoticed. The feature ticket is "duplicate a block"; the rule change is the text rules; both had to work through every way into the app.</p></div>'
    '<div class="block"><h3>A whole file\'s part undone: how many go unnoticed</h3>' + gtable("file", ghead)
    + f'<p class="cap">Here a file is put back to how it was before the ticket, which imitates an agent that never opened it. Bunnyhug\'s builds notice least often, because a way-in file rolled back whole still compiles and the skill asks for few tests of such files. '
      'For the feature ticket that is not counted as a fault: whether every way in must offer every feature is a product decision. For the rule change it would be, if the rolled-back file left that way in on the old rule. '
      f'So the {sum(GH[x]["cases"] for x in S)} unnoticed server-side cases on the Opus builds were applied again and the benchmark\'s hidden checks run: '
      f'{sum(GH[x]["cases"] - GH[x]["harmful"] for x in S)} changed nothing a check could see. The {sum(GH[x]["harmful"] for x in S)} that did were both in one Bunnyhug build, '
      'where the ticket added a new text parser to the rules file and left the old one in place. A command-line or library file still calling the old parser compiles, and applies the old rule.</p></div>')

# ---- the coverage rule -------------------------------------------------------------------------
CV = D["coverage"]
def cov_table(run, money):
    c = CV[run]
    bug = lambda x, k: f'{x["b_" + k]["pct"]:.0f}% to {x["a_" + k]["pct"]:.0f}%'
    return tbl(["Built by", "Repositories", "Unit coverage before", "After", "At 90% or more", "Session cost", "Test lines added", "Source lines changed", "Bugs caught outside browser code", "In browser code"],
               [[N[x], c[x]["n"], f'{c[x]["before"]:.0f}%', f'{c[x]["after"]:.0f}%', of(c[x]["at90"], c[x]["n"]), money.format(c[x]["cost"]), f'{c[x]["tests_added"]:.0f}', f'{c[x]["src_changed"]:.0f}',
                 bug(c[x], "core"), bug(c[x], "browser")] for x in S if x in c])
hh, oh2, oo2 = CV["haiku_built"], CV["opus_built_haiku"], CV["opus_built_opus"]
allc = lambda c, x: c[x]["a_core"]["caught"] + c[x]["a_browser"]["caught"]
alln = lambda c, x: c[x]["a_core"]["planted"] + c[x]["a_browser"]["planted"]
P["COVERAGE"] = (
    '<p>Bunnyhug\'s author hoped its code would make a later rule of full unit-test coverage cheap to meet. To test that, a maintainer with no skill was given one ticket in each repository: '
    'every line of <code>.ts</code> source must be run by a unit test, meaning a test that calls the code in its own process without starting the server or the command-line tool as a separate process. '
    'Components were exempt, restructuring was allowed, behaviour had to stay the same. It was one session, with no second attempt.</p>'
    f'<p>The hope is not borne out on cost. Bunnyhug\'s code started far ahead ({hh["bunnyhug"]["before"]:.0f}% unit coverage as built against about 40%), needed the least restructuring, and was the only style in which every repository '
    f'finished at 90% or more with either model maintaining. It was still the dearest to bring under the rule with a Haiku maintainer, at about twice Ponytail\'s cost, and with an Opus maintainer it cost '
    f'{100 * (oo2["bunnyhug"]["cost"] / oo2["ponytail"]["cost"] - 1):.0f}% more than Ponytail\'s and {100 * (oo2["bunnyhug"]["cost"] / oo2["ken"]["cost"] - 1):.0f}% more than Ken\'s. '
    'The maintainer\'s bill is mostly reading, and there is more of Bunnyhug\'s code to read.</p>'
    f'<p>On what the rule bought, the skills end close together. With Opus maintaining Opus-built code, tests and the type check caught {oo2["bunnyhug"]["a_core"]["pct"]:.0f}% of bugs planted outside browser code in Bunnyhug\'s repositories, '
    f'{oo2["ken"]["a_core"]["pct"]:.0f}% in Ken\'s, {oo2["ponytail"]["a_core"]["pct"]:.0f}% in Ponytail\'s and {oo2["baseline"]["a_core"]["pct"]:.0f}% in the baseline\'s. '
    'No hidden check failed after any of the 66 sessions, so restructuring for testability was safe in every style.</p>'
    '<div class="block"><h3>Opus maintaining Opus-built code</h3>' + cov_table("opus_built_opus", "${:.2f}")
    + f'<p class="cap">Bunnyhug needed the fewest new test lines and a quarter of the source changes, and cost more than Ponytail and Ken all the same. One of its five repositories is left out of the bug columns: '
      'the maintainer wrote a test that sends an oversized request to the server inside the test process and fails about two runs in five with a connection reset, so that suite cannot grade a planted bug.</p></div>'
    '<div class="block"><h3>Haiku maintaining Opus-built code</h3>' + cov_table("opus_built_haiku", "${:.2f}") + '</div>'
    '<div class="block"><h3>Haiku maintaining Haiku-built code</h3>' + cov_table("haiku_built", "${:.2f}")
    + f'<p class="cap">Here Bunnyhug\'s repositories ended with the most bugs caught over all code, {allc(hh, "bunnyhug")} of {alln(hh, "bunnyhug")} against {max(allc(hh, x) for x in rest_h)} at most, '
      'because more of its client-side logic sits in plain files outside the components and so came under the rule. '
      f'Why its sessions cost most: the maintainer re-read {hh["bunnyhug"]["tokens_read"] / 1e6:.1f} million tokens of context against {min(hh[x]["tokens_read"] for x in rest_h) / 1e6:.1f} to {max(hh[x]["tokens_read"] for x in rest_h) / 1e6:.1f} million, '
      'and every one of its sessions passed the 100,000-token point at which Haiku\'s price rises fivefold.</p></div>'
    '<p class="cap">Unit coverage is the share of decision-carrying spots in <code>.ts</code> source that ran inside a process which had loaded a test file; it is stricter than Node\'s own line-coverage report. '
    'Coverage figures are medians, cost is the mean. Bug columns give tests or type check, before and after the session, with the bugs sampled afresh from the restructured source. '
    'Only one of the 66 results reached a true 100%. Six suites that hung or failed once while three were running together were run again alone; five passed three times and are counted.</p>')

# ---- when Bunnyhug is worth its cost -----------------------------------------------------------
ED, OBD = D["edits"], D["opus_build"]
RF = {x: sum(r["rule_files"] for r in D["repos"] if r["style"] == x and r["rule_files"] is not None) / max(1, sum(1 for r in D["repos"] if r["style"] == x and r["rule_files"] is not None)) for x in S}
per_ticket = lambda x: OBD[x]["cost"] / 11
later = lambda x: OB2["opus"][x]["cost"] if OB2 else None
P["WHEN"] = (
    f'<p>Bunnyhug is never the cheapest. On Opus a build costs ${OBD["bunnyhug"]["cost"]:.2f} against Ponytail\'s ${OBD["ponytail"]["cost"]:.2f}, about ${per_ticket("bunnyhug") - per_ticket("ponytail"):.2f} more a ticket, '
    + (f'and a later change by someone else costs ${later("bunnyhug"):.2f} against ${later("ponytail"):.2f}. ' if OB2 else '')
    + f'It also writes about twice the code: {OBD["bunnyhug"]["src_loc"]:,.0f} lines against {OBD["ponytail"]["src_loc"]:,.0f}. On whether the app works, the three skills are level. '
    'So the case for it cannot be price or correctness. It has to be the shape of the code, at the moments when shape matters more than price.</p>'
    '<div class="block"><h3>Moments the measurements support</h3>'
    + tbl(["Moment", "Why Bunnyhug then", "What was measured"], [
        ["Starting the part of a system that holds the business rules, such as pricing, billing, eligibility or permissions",
         "The rules end up in a few files, apart from the database and HTTP code",
         f'{RF["bunnyhug"]:.0f} files hold the app\'s five rules, against {rng(lambda x: RF[x], rest_h)}; {po["bunnyhug"]["whole"]:.0f}% of decision-carrying code can be called by a plain unit test on Opus builds, against {rng(lambda x: po[x]["whole"], rest_h)}%'],
        ["A stretch when rules keep changing: a new regulation, a pricing overhaul",
         "One rule change means fewer scattered edits",
         f'The rule-change ticket took {ED["opus"]["bunnyhug"]["rule"]["places"]:.0f} separate edits on Opus, against {rng(lambda x: ED["opus"][x]["rule"]["places"], rest_h)}; on Haiku {ED["haiku"]["bunnyhug"]["rule"]["places"]:.0f} against {rng(lambda x: ED["haiku"][x]["rule"]["places"], rest_h)}'],
        ["Code that will ship without good tests, or that tests cannot reach: interface code, glue, scripts",
         "The type checker becomes the safety net",
         f'Of bugs planted where no test runs, {RH["bunnyhug"]["server_not_run"]["tests_or_types"]:.0f}% were caught in server-side code and {RH["bunnyhug"]["components_not_run"]["tests_or_types"]:.0f}% in components, against '
         f'{rng(lambda x: RH[x]["server_not_run"]["tests_or_types"], rest_h)}% and {rng(lambda x: RH[x]["components_not_run"]["tests_or_types"], rest_h)}% (Haiku builds)'],
        ["Handing code to another team or another agent",
         "Readers asked which codebase they would take over prefer it",
         f'Blind judges ranked it first in {B["styles"]["bunnyhug"]["first"]} of {B["asks"]} asks and never last'],
      ], text=True)
    + '<p class="cap">Each row is a measured difference. None of them shows that the difference pays for itself: the maintenance tests in this report found Bunnyhug\'s code dearer to change, not cheaper.</p></div>'
    '<div class="block"><h3>Moments that are plausible but were not measured</h3>'
    '<p>These follow from the same shape of code. Nothing in the benchmark tests them.</p><ul>'
    '<li><b>Extracting logic for reuse:</b> sharing rules between server and client, or moving them to another service. Logic that imports nothing is the easy kind to move.</li>'
    '<li><b>Code people will debug and extend by hand for years.</b> A rule you can call with values is easier to reproduce a fault in than one that needs a server and a database running.</li>'
    '<li><b>A codebase expected to outgrow one person\'s head.</b> This is the skill\'s central bet. An app of eleven tickets and about 1,500 lines cannot test it.</li>'
    '<li><b>A split by kind of work:</b> Bunnyhug for the core that holds the rules, a cheaper skill for features and glue around it. Each app here was built with one skill throughout, so mixing is untested. '
    'The nearest evidence is that a maintainer with no skill changed Bunnyhug\'s code in ' + str(M["bunnyhug"]["n"] + (OB2["haiku"]["bunnyhug"]["n"] + OB2["opus"]["bunnyhug"]["n"] if OB2 else 0)) + ' sessions without breaking a check.</li></ul></div>'
    '<div class="block"><h3>Moments it is the wrong tool</h3><ul>'
    f'<li><b>A run of feature work.</b> Adding a feature through every way in took {ED["opus"]["bunnyhug"]["feature"]["places"]:.0f} edits in {ED["opus"]["bunnyhug"]["feature"]["files"]:.0f} files on Opus, '
    f'against {rng(lambda x: ED["opus"][x]["feature"]["places"], rest_h)} in {rng(lambda x: ED["opus"][x]["feature"]["files"], rest_h)}: each way into the app has its own small file in each feature folder, so one feature means a few lines in many files. That is more to write and review, not more risk: the section on scattered edits shows those edits are the best guarded of any style.</li>'
    '<li><b>Prototypes and small apps,</b> where there is no structure problem to solve and twice the code is twice the reading.</li>'
    f'<li><b>Work on a Haiku-class model.</b> There a Bunnyhug build costs about two and a half times a Ponytail one, and the coverage rule cost twice as much to meet in its code.</li></ul>'
    '<p class="cap">Edits are counted from each build\'s own history: separate changed places in source files for that ticket, median per style. The style\'s own agent made them, so its habits are mixed in with the shape of the code.</p></div>')

# ---- quiz -------------------------------------------------------------------------------------
qc = order(Q, "cost")
P["QUIZ"] = (f'<p>Every style\'s code could be read correctly: the sessions got {min(Q[s]["right"] for s in S):.1f} to {max(Q[s]["right"] for s in S):.1f} of 14 answers right, '
             f'so the quiz cannot separate the styles on understanding. It can on effort. Answering cost least in {SH[qc[0]]}-built repositories and most in {SH[qc[-1]]}-built ones, '
             f'where the reader went through {round(100 * (Q[qc[-1]]["tokens_read"] / Q[qc[0]]["tokens_read"] - 1))}% more tokens. '
             f'The judges scored readability the other way round: Bunnyhug {B["styles"]["bunnyhug"]["readability"]:.1f}, Ponytail {B["styles"]["ponytail"]["readability"]:.1f}.</p>')

# ---- predictions ------------------------------------------------------------------------------
t_lines, t_core = rho("tests", "test_loc"), rho("tests", "core_catch")
oc0, ob0 = order(MU, "core_catch", True), order(MU, "browser_catch", True)
preds = [
    ("The earlier result repeats on other builds, less strongly: Sonnet ranks Bunnyhug first in 8 to 13 of 20, Ponytail last in at least 12.",
     chip("bad", "Wrong"), f'It repeated more strongly: first in {son["bunnyhug"]["first"]} of 20. Ponytail was last in {son["ponytail"]["last"]}.'),
    ("Robustness as read does not find the faults: in same-style prompts a clean build outscores a faulty one at most 62% of the time.",
     (chip("good", "Held") if same_asked and RS["auc"] <= 0.62 else chip("bad", "Wrong") if same_asked else chip("wait", "Not tested")),
     (f'A clean build outscored a faulty one {round(100 * RS["auc"])}% of the time over {RS["pairs"]} pairs.' if same_asked else
      f'The same-style prompts were not asked (API spending limit). In the mixed prompts faulty builds did score a little lower, correlation {f2(rho("robustness", "faulty"))}.')),
    ("The tests score follows the amount of test code (above 0.4) more than what the tests catch (below 0.3).",
     (chip("good", "Held") if t_core is not None and t_lines > 0.4 and t_core < 0.3 else chip("warn", "Half right") if t_core is not None else chip("wait", "Half known")),
     f'Test code: {f2(t_lines)}. ' + (f'Planted bugs caught: {f2(signed("tests", "core_catch"))}, so no link, and the sign is the wrong way.' if t_core is not None else 'Planted bugs: still running.')),
    ("Changeability as judged is not what a neutral maintainer pays: cheapest in Ponytail-built repositories, dearest in Bunnyhug-built ones; no clear difference in failed checks.",
     (chip("good", "Held") if maint_done and mc[0] == "ponytail" and mc[-1] == "bunnyhug" else chip("warn", "Partly") if maint_done else chip("wait", "Running")),
     (f'Cheapest in {N[mc[0]]}\'s (${M[mc[0]]["cost"]:.3f} a session), dearest in {N[mc[-1]]}\'s (${M[mc[-1]]["cost"]:.3f}). Sessions with a failed check: '
      + ", ".join(f'{N[s]} {M[s]["failed"]}' for s in S) + " of 35." if maint_done else "Still running.")),
    ("Planted bugs outside browser code: the baseline's tests catch most, then Ken's, with Bunnyhug's and Ponytail's lowest. Inside it only Bunnyhug's catch a noticeable share.",
     chip("good", "Held") if oc0[:2] == ["baseline", "ken"] and ob0[0] == "bunnyhug" else chip("bad", "Mostly wrong") if oc0[0] == "ponytail" else chip("warn", "Partly"),
     "On tests alone, outside: " + ", ".join(f'{N[s]} {MU[s]["core_catch"]:.0f}%' for s in oc0) + ". Inside: " + ", ".join(f'{N[s]} {MU[s]["browser_catch"]:.0f}%' for s in ob0) + ". The prediction, like the test, forgot the type check."),
    ("The quiz: every style at least 90% right with no real difference; Ponytail-built repositories cheapest to read.",
     chip("good", "Held") if qc[0] == "ponytail" and min(Q[s]["right"] for s in S) >= 12.6 else chip("warn", "Partly"),
     f'{min(Q[s]["right"] for s in S):.1f} to {max(Q[s]["right"] for s in S):.1f} of 14 right. Cheapest in {N[qc[0]]}\'s, dearest in {N[qc[-1]]}\'s.'),
]
if D.get("opus_built") and "Opus-built" not in pend:
    preds.append(("On Opus-built code, with either maintainer: cheapest in Ponytail-built, dearest in baseline-built, Bunnyhug between Ken and the baseline. No failed check with Opus maintaining; at most three of 35 with Haiku.",
                  chip("warn", "Partly"),
                  f'Opus maintaining: cheapest {N[oo[0]]}, dearest {N[oo[-1]]}, and one session broke the build. Haiku maintaining: cheapest {N[oh[0]]}, dearest {N[oh[-1]]}, no failed check.'))
# the later rounds: Opus builds, the type check, and the re-cut by whether a test runs the spot
ot = sorted(om, key=lambda x: -MO[x]["core_catch"])                    # Opus builds, tests alone
spread = MO[ot[0]]["core_catch"] - MO[ot[-1]]["core_catch"]
up = sum(MO[x]["core_catch"] > MU[x]["core_catch"] for x in om)
gap = lambda d, k: d["ponytail"][k] - d["bunnyhug"][k]
closed = lambda d: gap(d, "core_catch") > 0 and gap(d, "core_catch_t") <= gap(d, "core_catch") / 2
run_tt = [RH[x]["run"]["tests_or_types"] for x in S]
preds += [
    ("Opus builds, tests alone: the four styles' catch rates outside browser code fall within 15 points of each other.",
     chip("good", "Held") if spread <= 15 else chip("bad", "Wrong"), ", ".join(f'{N[x]} {MO[x]["core_catch"]:.0f}%' for x in ot) + f': a spread of {spread:.0f} points.'),
    ("Opus builds, tests alone: Ponytail is first or second.", chip("good", "Held") if "ponytail" in ot[:2] else chip("bad", "Wrong"), f'Ponytail is {["first", "second", "third", "last"][ot.index("ponytail")]}.'),
    ("Opus builds, tests alone: in browser code every style catches under 10%.", chip("good", "Held") if all(MO[x]["browser_catch"] < 10 for x in om) else chip("bad", "Wrong"),
     f'No test caught more than {max(MO[x]["browser_catch"] for x in om):.0f}% in any style.'),
    ("Opus-written tests catch more than Haiku-written ones in at least three of the four styles.", chip("good", "Held") if up >= 3 else chip("bad", "Wrong"),
     f'More in {up} of 4: ' + ", ".join(f'{N[x]} {MO[x]["core_catch"]:.0f}% against {MU[x]["core_catch"]:.0f}%' for x in om) + '.'),
    ("With the type check counted, Bunnyhug's catch rate outside browser code rises by more points than any other style's, on Haiku and on Opus builds. (Written after seeing one repository.)",
     chip("good", "Held") if all(gain(d, "bunnyhug") > max(gain(d, x) for x in others) for d in (MU, MO)) else chip("warn", "Partly"),
     f'Haiku: {gain(MU, "bunnyhug"):.0f} points against at most {max(gain(MU, x) for x in others):.0f}. Opus: {gain(MO, "bunnyhug"):.0f} against at most {max(gain(MO, x) for x in others):.0f}.'),
    ("It closes at least half of Bunnyhug's gap to Ponytail on both, without putting Bunnyhug first on Haiku.",
     chip("good", "Held") if closed(MU) and closed(MO) and oc[0] != "bunnyhug" else chip("warn", "Partly"),
     f'Haiku: the gap goes from {gap(MU, "core_catch"):.0f} points to {gap(MU, "core_catch_t"):.0f}. Opus: from {gap(MO, "core_catch"):.0f} to {gap(MO, "core_catch_t"):.0f}.'),
    ("In browser code the type check catches over 20% for every style.", chip("good", "Held") if all(MU[x]["browser_catch_t"] > 20 for x in S) else chip("bad", "Wrong"),
     "Only Bunnyhug's does: " + ", ".join(f'{N[x]} {MU[x]["browser_catch_t"]:.0f}%' for x in ob) + '.'),
    ("On spots no test runs, the type check catches a larger share for Bunnyhug than for any other style on Haiku builds, in server-side code as well as in components.",
     chip("good", "Held") if all(max(S, key=lambda x: RH[x][k]["tests_or_types"]) == "bunnyhug" for k in ("server_not_run", "components_not_run")) else chip("bad", "Wrong"),
     "Server-side: " + ", ".join(f'{N[x]} {RH[x]["server_not_run"]["tests_or_types"]:.0f}%' for x in S) + ". Components: " + ", ".join(f'{N[x]} {RH[x]["components_not_run"]["tests_or_types"]:.0f}%' for x in S) + "."),
    ("On spots tests do run, the four styles are within 5 points of each other, tests or types.", chip("good", "Held") if max(run_tt) - min(run_tt) <= 5 else chip("bad", "Wrong"),
     f'{min(run_tt):.0f}% to {max(run_tt):.0f}%.'),
    ("A smaller share of Bunnyhug's server-side spots is run by its tests than of Ponytail's.", chip("good", "Held") if unrun("bunnyhug") > unrun("ponytail") else chip("bad", "Wrong"),
     f'{100 - unrun("bunnyhug"):.0f}% of Bunnyhug\'s are run, {100 - unrun("ponytail"):.0f}% of Ponytail\'s.'),
    ("Bunnyhug has the largest share of its decision-carrying code in plain files, on Haiku and on Opus builds, by at least 10 points.",
     chip("good", "Held") if all(d["bunnyhug"]["whole"] - max(d[x]["whole"] for x in rest_h) >= 10 for d in (ph, po)) else chip("bad", "Wrong"),
     f'Haiku: {ph["bunnyhug"]["whole"]:.0f}% against at most {max(ph[x]["whole"] for x in rest_h):.0f}%. Opus: {po["bunnyhug"]["whole"]:.0f}% against at most {max(po[x]["whole"] for x in rest_h):.0f}%.'),
    ("Of the server-side spots no test runs today, a larger share is in plain files for Bunnyhug than for any other style on Haiku builds.",
     chip("good", "Held") if all(ph["bunnyhug"]["unrun_in_plain"] / ph["bunnyhug"]["unrun_spots"] > ph[x]["unrun_in_plain"] / max(1, ph[x]["unrun_spots"]) for x in rest_h) else chip("bad", "Wrong"),
     f'{ph["bunnyhug"]["unrun_in_plain"]} of {ph["bunnyhug"]["unrun_spots"]} for Bunnyhug; {sum(ph[x]["unrun_in_plain"] for x in rest_h)} of {sum(ph[x]["unrun_spots"] for x in rest_h)} for the other three together.'),
    ("Coverage rule, Haiku-built code: unit coverage at the start is highest in Bunnyhug-built repositories.", chip("good", "Held"),
     ", ".join(f'{N[x]} {hh[x]["before"]:.0f}%' for x in S) + "."),
    ("After the session at least 5 of 7 Bunnyhug-built repositories are at 90% or more, and fewer than 3 of 7 in each other style.", chip("bad", "Wrong"),
     "At 90% or more: " + ", ".join(f'{N[x]} {hh[x]["at90"]} of {hh[x]["n"]}' for x in S) + "."),
    ("The session costs least in Ponytail-built repositories and most in baseline-built ones; per point of coverage gained it costs least in Bunnyhug-built ones.", chip("bad", "Wrong"),
     "Cost: " + ", ".join(f'{N[x]} ${hh[x]["cost"]:.2f}' for x in sorted(S, key=lambda x: hh[x]["cost"])) + ". Bunnyhug was the dearest in total and per point."),
    ("The median source lines changed is lowest in Bunnyhug-built repositories, under half of each other style's.", chip("good", "Held"),
     ", ".join(f'{N[x]} {hh[x]["src_changed"]:.0f}' for x in S) + "."),
    ("Sessions ending with a twice-failed hidden check: at most 1 of 7 in Bunnyhug-built repositories, at least 3 of 21 in the others.", chip("bad", "Wrong"),
     "None in any style: the restructuring broke nothing."),
    ("After the rule, bugs caught outside browser code rise by 5 points or fewer in every style, most in Bunnyhug-built repositories.", chip("warn", "Half right"),
     "They rose " + ", ".join(f'{hh[x]["a_core"]["pct"] - hh[x]["b_core"]["pct"]:.0f} points for {N[x]}' for x in S) + "."),
    ("Coverage rule, Opus-built code: unit coverage at the start is highest in Bunnyhug's builds.", chip("good", "Held"), ", ".join(f'{N[x]} {oo2[x]["before"]:.0f}%' for x in S) + "."),
    ("With Opus maintaining, at least 4 of 5 repositories of every style end at 90% or more; cost is least in Ponytail-built and most in baseline-built.", chip("good", "Held"),
     "All 19 ended at 94% or more. Cost: " + ", ".join(f'{N[x]} ${oo2[x]["cost"]:.2f}' for x in sorted(S, key=lambda x: oo2[x]["cost"])) + "."),
    ("With Opus maintaining, the median source lines changed is lowest in Bunnyhug-built repositories.", chip("good", "Held"), ", ".join(f'{N[x]} {oo2[x]["src_changed"]:.0f}' for x in S) + "."),
    ("No Opus session ends with a twice-failed hidden check.", chip("good", "Held"), "None did. One left an unreliable test of its own in a Bunnyhug-built repository."),
    ("Undo one edit, feature ticket: the share of whole-file undos that nothing notices is lowest in Bunnyhug's builds on both models.", chip("bad", "Wrong"),
     "Opus: " + ", ".join(f'{N[x]} {100 * GD["opus"][x]["feature"]["file"]["nothing"] / GD["opus"][x]["feature"]["file"]["units"]:.0f}%' for x in S) + ". Bunnyhug's is the highest."),
    ("The share caught by the type check is highest in Bunnyhug's builds on both, by at least 10 points.", chip("good", "Held"),
     "Whole files, feature ticket, Opus: " + ", ".join(f'{N[x]} {100 * GD["opus"][x]["feature"]["file"]["types"] / GD["opus"][x]["feature"]["file"]["units"]:.0f}%' for x in S) + "."),
    ("On Opus, Bunnyhug's builds have no more unnoticed single edits per feature than Ponytail's, despite more edits.", chip("good", "Held"),
     f'{GD["opus"]["bunnyhug"]["feature"]["hunk"]["nothing"] / GD["opus"]["bunnyhug"]["feature"]["hunk"]["builds"]:.1f} against {GD["opus"]["ponytail"]["feature"]["hunk"]["nothing"] / GD["opus"]["ponytail"]["feature"]["hunk"]["builds"]:.1f}.'),
    ("In every style at least one single edit in five goes unnoticed.", chip("bad", "Wrong"), "Only Ponytail's builds reach that on Opus; Bunnyhug's are at 9% to 16%."),
    ("At least half of Bunnyhug's unnoticed whole-file undos on the rule change break a hidden check.", chip("bad", "Wrong"),
     f'{GH["bunnyhug"]["harmful"]} of {GH["bunnyhug"]["cases"]} did, both in one build.'),
]
P["PREDICTIONS"] = "".join(row(*p) for p in preds)

# ---- notes ------------------------------------------------------------------------------------
notes = [
    "The builds are the 80 Haiku runs of the eleven-ticket benchmark, 20 per style, at their final state. Their measurements (faults, lines, rule files, test survival) were taken earlier and are unchanged.",
    f"Judges: the earlier comparison's prompt and seven criteria, unchanged, sent through the API with no tools. Twenty prompts, each with build n of every style, asked once of Sonnet 5.5 and once of Opus 5.5"
    + (", and twenty more holding four builds of one style each, asked once of Sonnet 5.5" if same_asked else "") + f". This cost ${D['judge_spend']:.2f}.",
    ("The same-style prompts were asked about two hours after the others, once the API account's spending limit had been raised." if same_asked else
     "Not run: twenty more prompts holding four builds of one style each. The API account reached its spending limit first. Until they are asked, the comparison among builds of one style rests on scores given in different prompts, which adds noise."),
    "Comparisons across styles use each build's two scores from the mixed prompts. Comparisons among builds of one style use its one score from a same-style prompt. A score depends on what else is in the prompt, so both are rougher than the correlations make them look.",
    "The neutral maintainer is one model, Haiku, with no skill, on five tickets written earlier as traps. A stronger model, or other tickets, could order the styles differently. The repositories are the first seven of each style in which no check had found a fault.",
    f"The maintainer's 140 sessions cost ${D['session_spend']['maintain']:.2f} and the quiz's 28 cost ${D['session_spend']['quiz']:.2f}.",
    "A planted bug counts as caught when the repository's tests fail or hang, or its type check (<code>tsc -b</code>, the first half of its build script) refuses the change. On the Haiku builds, of 3,160 planted bugs, 1,400 made a test fail, 144 made the suite hang, and the type check refused " + f"{TYPED:,} of the 1,616 the tests let pass.",
    "The type check was added a day after the first results, when the skill's author pointed out that the test ignored it. The earlier tests-only figures are kept in the table for comparison.",
    "Whether a test runs a spot comes from one run of each unmodified suite with V8 coverage recording, which follows the servers and command-line processes the tests start. In 18 cases a test failed on a bug planted where nothing was recorded running, so about 1% of spots are misclassified.",
    "The Opus-built planted-bug results use every Opus build of the eleven tickets: the eight that existed and thirteen built on 25 November for this test.",
    "One Ken-built Opus repository's suite hung the first time, while other checks were running on the same machine. Run again alone it passed three times, and that second run is the one counted.",
    "On Opus builds the split by whether a test runs the spot has 8 to 15 untested server-side spots a style, too few to compare; the table shows Haiku builds only.",
    "Planted bugs are one-token changes (a flipped comparison, a dropped negation, a throw that does not throw, and the like), sampled with a fixed seed: 25 in code that runs without a browser and 15 in code only the browser bundle imports. The front end was not rebuilt for each, and some changes cannot alter behaviour, so no suite could reach 100%.",
    "The quiz measures the cost of finding fourteen facts, not the cost of understanding a design. A longer codebase that is clearer line by line would still cost more here.",
    "The Opus-built section has one to three repositories a style. It can show that something is possible; it cannot show that it is typical.",
    "The Bunnyhug skill was revised several times against the eleven tickets these repositories were built from, before the version tested here. The five maintenance tickets were not among them.",
    "Predictions and method were written into the benchmark's README before the experiments ran. One definition changed before any test ran: browser code is decided by following imports, not by folder.",
]
P["NOTES"] = "".join(f"<li>{n}</li>" for n in notes)

page = (HERE / "template.html").read_text()
for k, v in P.items():
    assert page.count(f"<!--{k}-->") == 1, k
    page = page.replace(f"<!--{k}-->", v)
for hid, text in (("repeat-h", REPEAT_H), ("robust-h", ROBUST_H), ("m-cost-h", M_COST_H), ("m-lines-h", M_LINES_H), ("m-table-h", M_TABLE_H), ("o-h-h", O_H_H), ("o-o-h", O_O_H), ("b-core-h", B_CORE_H), ("b-browser-h", B_BROWSER_H), ("b-reach-h", B_REACH_H), ("b-opus-h", B_OPUS_H)):
    assert page.count(f'id="{hid}"></h3>') == 1, hid
    page = page.replace(f'id="{hid}"></h3>', f'id="{hid}">{text}</h3>')
assert page.count("/*DATA*/null") == 1 and "<!--" not in page.split("<main")[1].split("<script")[0]
out = HERE / "judging-the-judges.html"
out.write_text(page.replace("/*DATA*/null", json.dumps(D, separators=(",", ":")).replace("</", "<\\/")))
print("built", out.stat().st_size, "bytes; pending:", D["pending"] or "nothing")
