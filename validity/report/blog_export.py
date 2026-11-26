#!/usr/bin/env python3
"""Export the verdict page ("Judging the Judges") into the blog post as a second appendix. No sessions, no spend.

    python3 validity/analyze.py && python3 validity/report/build.py && python3 validity/report/blog_export.py [--post <file.md>]

Writes verdict.js and verdict.json beside the first appendix's charts.js (public/bunnyhug-benchmark/), and replaces
everything from "## Appendix: checking the judges" to the end of the post with the page's prose and tables as
Markdown and its charts as <figure> lines. The page speaks of "the post" and "the author"; the post speaks as its
author, so a few sentences are reworded here, each checked to occur exactly once. charts.css is kept by hand.
"""
import json, os, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if not os.environ.get("BLOG_DIR"): sys.exit("set BLOG_DIR to the blog's folder (the one holding src/posts and public)")
BLOG = Path(os.environ["BLOG_DIR"])
POST = Path(sys.argv[sys.argv.index("--post") + 1]) if "--post" in sys.argv else BLOG / "src/posts/which-codebase-would-an-llm-rather-maintain.md"
OUT = BLOG / "public/bunnyhug-benchmark"
HEADING = "## Appendix: checking the judges"

page = (HERE / "judging-the-judges.html").read_text()
(HERE / "preview.html").write_text('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' + page + "</body></html>")
md = subprocess.run(["node", str(HERE / "blog_walk.mjs"), str(HERE / "preview.html")], capture_output=True, text=True, check=True).stdout

def swap(old, new):
    global md
    assert md.count(old) == 1, f"expected exactly one of: {old[:80]!r} (found {md.count(old)})"
    md = md.replace(old, new)

first = md.index("\n\n")                                   # the page's opening paragraph is replaced by the appendix's own
md = md[first + 2:]
swap("### Does the earlier result hold on other builds?", "### Does the result above hold on other builds?")
swap("Yes, and more strongly than in the earlier comparison. There,", "Yes, and more strongly than in the body of this post. There,")
swap("that the earlier comparison found is weaker here", "reported above is weaker here")
swap("In the earlier comparison, and in the benchmark behind it,", "In this post, and in the benchmark behind it,")
swap("- The earlier result repeats on other builds", "- The result above repeats on other builds")
swap("the earlier comparison's prompt and seven criteria", "this post's prompt and seven criteria")
swap("**A correction.** This page first counted a bug as caught only when a test failed, and said Bunnyhug's tests caught the fewest. That left out the type check, "
     "which is the first half of every project's build and the thing Bunnyhug tells the agent to lean on before any test. A bug now counts as caught when the tests fail or hang, or the type check refuses it.",
     "A bug counts as caught when the tests fail or hang, or the type check refuses it. The first run of this test counted failing tests alone, and on that count Bunnyhug's tests caught the fewest. "
     "That left out the type check, which is the first half of every project's build and the thing Bunnyhug tells the agent to lean on before any test.")
swap("Bunnyhug's author wants code for which a later rule", "I want Bunnyhug to produce code for which a later rule")
swap("Its author's objection to calling that shotgun surgery:", "My objection to calling that shotgun surgery:")
swap("Bunnyhug's author hoped its code would make a later rule of full unit-test coverage cheap to meet.", "I hoped Bunnyhug's code would make a later rule of full unit-test coverage cheap to meet.")
swap("when the skill's author pointed out that the test ignored it. The earlier tests-only figures", "when I pointed out that the test ignored it. The tests-only figures")
swap("### Predictions written beforehand", "### What Claude predicted beforehand\n\nClaude ran these experiments, and wrote down what it expected before each one.")
md = md.replace("Bunnyhug v8", "Bunnyhug")                 # the post calls the skill Bunnyhug, with no revision number
md = md.replace("V8 coverage", "Node's coverage")         # the JavaScript engine, not the revision; reworded so no "v8" is left to misread
for word in ("author", "This page", "this page", "the post", "The post", "blog post", "v8", "V8"):
    assert word not in md, f"still says {word!r}: …{md[max(0, md.index(word) - 60):md.index(word) + 60]}…"

INTRO = f"""{HEADING}

<script defer src="/bunnyhug-benchmark/verdict.js"></script>

The body of this post rests on one build per style, and on seven scores that nobody had checked. So I had Claude test both: on the benchmark's 80 Haiku builds, 20 per style, and later on 21 Opus builds. This appendix is what it found.

"""
OUTRO_NOTE = ""
appendix = INTRO + md

JS = r"""// Charts for the second appendix of "Which codebase would an LLM rather maintain?": checking the judges.
// Each <figure class="bb-chart" data-draw="v-..."> in the post is filled from verdict.json. Needs d3, loaded before this file.
// Kept in validity/report/blog_export.py in the benchmark folder, adapted from the verdict page's drawing code; edit there, not here.
(function () {
  const HERE = document.currentScript.src;
  let D = null;
  const COLOR = (s) => 'var(--bb-' + s + ')';
  const FMT = {int: d3.format(',.0f'), d1: d3.format('.1f'), d2: d3.format('.2f'), usd3: (v) => '$' + d3.format('.3f')(v), usd2: (v) => '$' + d3.format('.2f')(v), pct: (v) => d3.format('.0f')(v) + '%'};
  const TICK = {int: d3.format(',.0f'), usd3: (v) => '$' + String(+v.toPrecision(2)), usd2: (v) => '$' + String(+v.toPrecision(2)), pct: (v) => v + '%'};
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function makeTip(host) {
    const tip = el('div', 'bb-tip'); tip.hidden = true; host.appendChild(tip);
    return {show(ev, title, lines) {
      tip.replaceChildren(el('div', 'bb-tip-title', title), ...lines.map((l) => el('div', 'bb-tip-line', l))); tip.hidden = false;
      const b = host.getBoundingClientRect();
      tip.style.left = Math.max(0, Math.min(ev.clientX - b.left + 14, b.width - tip.offsetWidth - 2)) + 'px';
      tip.style.top = (ev.clientY - b.top + 18) + 'px';
    }, hide() { tip.hidden = true; }};
  }
  function textW(svg, str, cls) { const t = svg.append('text').attr('class', cls || null).text(str); const w = t.node().getComputedTextLength() || String(str).length * 6.8; t.remove(); return w; }

  // one row per style, one dot per repository
  function strip(host) {
    const key = host.dataset.key, fmt = FMT[host.dataset.fmt], tick = TICK[host.dataset.fmt];
    const groups = D.styles.map((s) => ({s: s, v: (D[host.dataset.src || 'repos'] || []).filter((r) => r.style === s && r[key] != null).map((r) => r[key])})).filter((g) => g.v.length);
    if (!groups.length) return host.appendChild(el('p', 'bb-wait', 'Not measured.'));
    const tip = makeTip(host), W = host.clientWidth || 600;
    const svg = d3.select(host).append('svg').attr('class', 'bb-svg').attr('role', 'img').attr('aria-label', host.dataset.label + ', by the style that built the repository');
    const val = (g) => 'mean ' + fmt(d3.mean(g.v));
    const labW = d3.max(groups, (g) => textW(svg, D.names[g.s])), valW = d3.max(groups, (g) => textW(svg, val(g)));
    const m = {t: 8, l: Math.ceil(labW) + 14, r: Math.ceil(valW) + 16, b: 24}, rh = 30, H = m.t + groups.length * rh + m.b;
    svg.attr('viewBox', '0 0 ' + W + ' ' + H);
    const x = d3.scaleLinear().domain([0, +host.dataset.max || d3.max(groups, (g) => d3.max(g.v))]).range([m.l, Math.max(m.l + 40, W - m.r)]);
    if (!host.dataset.max) x.nice(4);
    const ticks = x.ticks(Math.max(2, Math.min(5, Math.floor((W - m.l - m.r) / 64))));
    const gr = svg.append('g');
    gr.selectAll('line').data(ticks).join('line').attr('class', (t) => t === 0 ? 'bb-axis' : 'bb-grid').attr('x1', (t) => x(t)).attr('x2', (t) => x(t)).attr('y1', m.t - 2).attr('y2', H - m.b + 2);
    gr.selectAll('text').data(ticks).join('text').attr('class', 'bb-tick').attr('text-anchor', 'middle').attr('x', (t) => x(t)).attr('y', H - m.b + 17).text((t) => tick(t));
    const row = svg.append('g').selectAll('g').data(groups).join('g').attr('transform', (g, i) => 'translate(0,' + (m.t + i * rh) + ')');
    row.append('text').attr('x', 0).attr('y', rh / 2 + 4).text((g) => D.names[g.s]);
    row.each(function (g) {
      const s = d3.select(this);
      s.append('line').attr('x1', x(d3.min(g.v))).attr('x2', x(d3.max(g.v))).attr('y1', rh / 2).attr('y2', rh / 2).style('stroke', COLOR(g.s)).style('stroke-width', 2).style('opacity', 0.45);
      s.selectAll('circle').data(g.v).join('circle').attr('cx', (v) => x(v)).attr('cy', rh / 2).attr('r', 4.5).style('fill', COLOR(g.s)).style('stroke', 'var(--bb-surface)').style('stroke-width', 1.5);
      s.append('line').attr('x1', x(d3.mean(g.v))).attr('x2', x(d3.mean(g.v))).attr('y1', 3).attr('y2', rh - 3).style('stroke', 'currentColor').style('stroke-width', 2);
      s.append('text').attr('x', W - m.r + 10).attr('y', rh / 2 + 4).text(val(g));
      s.append('rect').attr('class', 'bb-hit').attr('width', W).attr('height', rh)
        .on('pointerenter pointermove', (ev) => tip.show(ev, D.names[g.s], [host.dataset.label, g.v.length + ' repositories, mean ' + fmt(d3.mean(g.v)), 'lowest ' + fmt(d3.min(g.v)) + ', highest ' + fmt(d3.max(g.v))]))
        .on('pointerleave', () => tip.hide());
    });
  }

  // how each judge ranked each style's build: a stacked bar of ranks per style, a facet per judge
  const OP = [1, 0.62, 0.36, 0.16];
  function ranks(host) {
    const wrap = el('div', 'bb-facets'); host.appendChild(wrap);
    const tip = makeTip(host), full = host.clientWidth || 600, gap = 28, cols = full >= 2 * 320 + gap ? 2 : 1, W = Math.floor((full - gap * (cols - 1)) / cols);
    wrap.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    [['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-opus-5-5', 'Opus 5.5']].forEach(([key, title]) => {
      const j = D.judges[key]; if (!j) return;
      const svg = d3.select(wrap).append('svg').attr('class', 'bb-svg').attr('role', 'img').attr('aria-label', 'Ranks given by ' + title + ' to each style');
      const val = (s) => 'first in ' + j.styles[s].first + ' of ' + j.asks;
      const labW = d3.max(D.styles, (s) => textW(svg, D.names[s])), valW = d3.max(D.styles, (s) => textW(svg, val(s)));
      const m = {t: 28, l: Math.ceil(labW) + 14, r: Math.ceil(valW) + 16, b: 6}, rh = 30, H = m.t + D.styles.length * rh + m.b;
      svg.attr('viewBox', '0 0 ' + W + ' ' + H);
      const x = d3.scaleLinear().domain([0, j.asks]).range([m.l, Math.max(m.l + 40, W - m.r)]);
      svg.append('text').attr('class', 'bb-facet').attr('x', 0).attr('y', 14).text(title + ', ' + j.asks + ' asks');
      const row = svg.append('g').selectAll('g').data(D.styles).join('g').attr('transform', (s, i) => 'translate(0,' + (m.t + i * rh) + ')');
      row.append('text').attr('x', 0).attr('y', rh / 2 + 4).text((s) => D.names[s]);
      row.each(function (s) {
        const g = d3.select(this), c = j.styles[s].ranks; let at = 0;
        c.forEach((n, k) => { if (n) { const x0 = x(at) + (at ? 2 : 0), x1 = x(at + n); g.append('rect').attr('x', x0).attr('y', rh / 2 - 7).attr('width', Math.max(1, x1 - x0)).attr('height', 14).attr('rx', 2).style('fill', COLOR(s)).style('opacity', OP[k]); } at += n; });
        g.append('text').attr('x', W - m.r + 10).attr('y', rh / 2 + 4).text(val(s));
        g.append('rect').attr('class', 'bb-hit').attr('width', W).attr('height', rh)
          .on('pointerenter pointermove', (ev) => tip.show(ev, D.names[s] + ', ' + title, ['first ' + c[0] + ', second ' + c[1] + ', third ' + c[2] + ', last ' + c[3], 'mean rank ' + FMT.d2(j.styles[s].mean_rank)]))
          .on('pointerleave', () => tip.hide());
      });
    });
  }

  // criterion against measurement: one row per pair, signed so that right means the score follows the measure
  function lol(host) {
    const list = el('div', 'bbv-lol'); host.appendChild(list);
    const head = el('div', 'bbv-lol-row bbv-lol-head'); head.append(el('div', 'bbv-lol-name', 'Score, and the measurement it is compared with'), el('div', '', 'opposite  ←  0  →  follows'), el('div', 'bbv-lol-val', 'all / same style'));
    list.appendChild(head);
    const tip = makeTip(host);
    D.validity.forEach((v) => {
      const sign = v.expected_sign || 1, a = v.across == null ? null : v.across * sign, w = v.within == null ? null : v.within * sign;
      const row = el('div', 'bbv-lol-row'), name = el('div', 'bbv-lol-name');
      name.append(el('b', '', v.criterion), el('span', '', 'against ' + v.label));
      const W = 250, H = 26, x = d3.scaleLinear().domain([-1, 1]).range([8, W - 8]);
      const svg = d3.create('svg').attr('class', 'bb-svg').attr('viewBox', '0 0 ' + W + ' ' + H).attr('role', 'img')
        .attr('aria-label', v.criterion + ' against ' + v.label + ': ' + (a == null ? 'not measured' : 'correlation ' + FMT.d2(a) + ' across all builds, ' + (w == null ? 'not available' : FMT.d2(w)) + ' among builds of the same style'));
      if (v.n >= 8) { const band = 1.96 / Math.sqrt(v.n - 1); svg.append('rect').attr('x', x(-band)).attr('width', x(band) - x(-band)).attr('y', 3).attr('height', H - 6).attr('rx', 3).style('fill', 'var(--bb-grid)').style('opacity', 0.55); }
      svg.append('line').attr('class', 'bb-grid').attr('x1', x(-1)).attr('x2', x(1)).attr('y1', H / 2).attr('y2', H / 2);
      svg.append('line').attr('class', 'bb-axis').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 1).attr('y2', H - 1);
      if (w != null) svg.append('circle').attr('cx', x(w)).attr('cy', H / 2).attr('r', 5).style('fill', 'var(--bb-surface)').style('stroke', 'currentColor').style('stroke-width', 2);
      if (a != null) svg.append('circle').attr('cx', x(a)).attr('cy', H / 2).attr('r', 5.5).style('fill', 'currentColor').style('stroke', 'var(--bb-surface)').style('stroke-width', 1.5);
      const val = el('div', 'bbv-lol-val');
      if (a == null) val.append(el('span', 'bbv-lol-dim', 'not measured')); else val.append(el('b', '', FMT.d2(a)), el('span', 'bbv-lol-dim', ' / ' + (w == null ? '–' : FMT.d2(w))));
      const track = el('div'); track.appendChild(svg.node());
      row.append(name, track, val); list.appendChild(row);
      row.addEventListener('pointermove', (ev) => tip.show(ev, v.criterion + ' against ' + v.label, a == null ? ['Not measured'] : [
        'Across all ' + v.n + ' builds: ' + FMT.d2(a), 'Among builds of the same style: ' + (w == null ? 'not available' : FMT.d2(w)),
        'Chance alone stays within ±' + FMT.d2(1.96 / Math.sqrt(v.n - 1)) + ' for ' + v.n + ' builds']));
      row.addEventListener('pointerleave', () => tip.hide());
    });
  }

  // keys above the charts whose marks are not labelled one by one
  const sq = {borderRadius: '2px'};
  const KEYS = {
    'v-ranks': [['ranked first', {background: 'currentColor', ...sq}], ['second', {background: 'currentColor', opacity: OP[1], ...sq}], ['third', {background: 'currentColor', opacity: OP[2], ...sq}], ['last', {background: 'currentColor', opacity: OP[3], ...sq}]],
    'v-lol': [['across all 80 builds', {background: 'currentColor'}], ['among builds of the same style', {background: 'var(--bb-surface)', boxShadow: 'inset 0 0 0 2px currentColor'}], ['what chance alone gives', {background: 'var(--bb-grid)', ...sq}]],
  };
  function key(items) {
    const ul = el('ul', 'bb-keys');
    items.forEach(([label, style]) => { const li = el('li', 'bb-key'), sw = el('i', 'bb-sw'); Object.assign(sw.style, style); li.append(sw, label); ul.appendChild(li); });
    return ul;
  }
  const DRAW = {'v-strip': strip, 'v-ranks': ranks, 'v-lol': lol};
  function run() {
    document.querySelectorAll('.bb-chart[data-draw^="v-"]').forEach((host) => {
      const plot = el('div', 'bb-plot');
      Object.keys(host.dataset).forEach((k) => { plot.dataset[k] = host.dataset[k]; });
      host.replaceChildren(...(KEYS[host.dataset.draw] ? [key(KEYS[host.dataset.draw])] : []), plot);
      DRAW[host.dataset.draw](plot);
    });
  }
  let width = 0;
  window.addEventListener('resize', () => {     // a phone fires this on every scroll; only a new width needs a redraw
    if (document.documentElement.clientWidth === width) return;
    width = document.documentElement.clientWidth;
    run();
  });
  // labels are measured to lay a chart out, so wait for the page's fonts as well as the numbers
  Promise.all([fetch(new URL('verdict.json', HERE)).then((r) => r.json()), document.fonts ? document.fonts.ready : null])
    .then(([d]) => { D = d; width = document.documentElement.clientWidth; run(); }, () => {});
})();
"""

full = json.loads((HERE.parent / "results.json").read_text())
keys = {"repos": ("style", "m_cost", "m_lines", "core_catch_t", "browser_catch_t"), "opus_repos": ("style", "h_cost", "o_cost")}
data = {"styles": full["styles"], "names": {k: v.replace("Bunnyhug v8", "Bunnyhug") for k, v in full["names"].items()}, "validity": full["validity"],
        "judges": {k: {"asks": v["asks"], "styles": {s: {x: v["styles"][s][x] for x in ("first", "ranks", "mean_rank")} for s in full["styles"]}} for k, v in full["judges"].items() if k != "both"},
        **{k: [{x: r.get(x) for x in cols} for r in full[k]] for k, cols in keys.items()}}
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "verdict.js").write_text(JS)
assert "v8" not in json.dumps(data).lower().replace("claude-", "")
(OUT / "verdict.json").write_text(json.dumps(data, separators=(",", ":")))
(HERE / "blog-appendix.md").write_text(appendix)

post = POST.read_text()
at = post.find("\n" + HEADING + "\n")
post = (post[:at + 1] if at >= 0 else post.rstrip("\n") + "\n\n") + appendix
POST.write_text(post)
print(f"wrote {OUT}/verdict.js, verdict.json ({(OUT / 'verdict.json').stat().st_size:,} bytes); appendix {len(appendix.split()):,} words, {appendix.count('<figure')} charts, {appendix.count('<div style')} tables -> {POST}")
