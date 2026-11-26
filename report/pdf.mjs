// Print the two compiled reports as PDFs laid out for paper. No sessions, no spend.
//
//   node report/pdf.mjs          reads out/benchmark-report.html and out/judging-the-judges.html, writes the .pdf beside each
//
// Needs Google Chrome and seqbench's packages (`npm ci` in seqbench/). The pages are not changed: this opens each one
// with rules for paper added (where pages may break, type sized for print, tables that fit), puts a contents list
// with page numbers under the opening, shows both models where the page has a picker, and adds page numbers.
import { chromium } from '../seqbench/node_modules/playwright-core/index.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out')
const MARGIN = { top: '0.7in', bottom: '0.85in', left: '0.75in', right: '0.75in' }
const WIDTH = Math.round((8.5 - 1.5) * 96)        // the printable width of a Letter page in CSS pixels: charts are drawn to it

const PRINT = `
@page { size: Letter; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { background: #fff !important; }
body { margin: 0 !important; padding: 0 !important; font-size: 10.5pt !important; line-height: 1.5; }
/* the pages lay sections out as flex columns; paper breaks more predictably through ordinary blocks */
.page, .bb, header, .bb-head, section, .bb-section, .block, .bb-block { display: block !important; max-width: none !important; padding: 0 !important; margin: 0; }
section > * + *, .bb-section > * + *, header > * + *, .bb-head > * + * { margin-top: 15pt !important; }
.block > * + *, .bb-block > * + * { margin-top: 7pt !important; }
.lol-row { break-inside: avoid; }
h1 { font-size: 26pt !important; line-height: 1.12; margin: 0 0 10pt !important; }
h2 { font-size: 17pt !important; line-height: 1.2; margin: 0 !important; padding: 0 0 6pt !important; border: 0 !important; border-bottom: 0.75pt solid #d8d5cf !important; break-before: page; break-after: avoid; }
h3 { font-size: 11.5pt !important; line-height: 1.3; margin: 0 !important; break-after: avoid; }
p, li { orphans: 3; widows: 3; }
p { max-width: 6.3in !important; }
.lede, .bb-lede { font-size: 12pt !important; }
.cap, .bb-cap { font-size: 8.75pt !important; max-width: 6.3in !important; break-before: avoid; break-inside: avoid; }
.block, .bb-block { break-inside: avoid; }
.block.long, .bb-block.long { break-inside: auto; }
.scroll, .bb-scroll { overflow: visible !important; }
table { font-size: 8.5pt !important; break-inside: auto; width: 100%; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 4.5pt 6pt !important; white-space: normal !important; min-width: 0 !important; }
table.wide { font-size: 7.4pt !important; } table.wide th, table.wide td { padding: 4pt 4pt !important; }
svg { break-inside: avoid; }
.chart, .bb-chart { break-inside: avoid; min-height: 0 !important; }
.tip, .bb-tip, select, label[for="bb-model"] { display: none !important; }
details > summary { list-style: none; font-size: 17pt; font-weight: 600; padding-bottom: 6pt; border-bottom: 0.75pt solid #d8d5cf; }
details { border: 0 !important; padding: 0 !important; break-before: page; }
details ul { max-width: 6.3in !important; }
.keys, .bb-keys { font-size: 8.75pt !important; }
/* what this script adds */
.pdf-front { margin-top: 12pt !important; font-size: 8.5pt; color: #6b6a65; max-width: 6.3in; }
.pdf-toc { margin-top: 16pt !important; break-after: page; }
.pdf-toc h2 { break-before: auto; font-size: 13pt !important; }
.pdf-toc ol { list-style: none; margin: 4pt 0 0 !important; padding: 0; max-width: 6.3in; }
.pdf-toc li { display: flex; align-items: baseline; gap: 6pt; padding: 1.6pt 0; font-size: 9.5pt; }
.pdf-toc a { color: inherit; text-decoration: none; }
.pdf-toc .dots { flex: 1; border-bottom: 0.75pt dotted #b9b5ad; transform: translateY(-2pt); }
.pdf-toc .pg { font-variant-numeric: tabular-nums; }
.pdf-model { font-size: 9pt; font-weight: 600; margin-top: 8pt !important; }
h2.first { break-before: auto; }
`

// done inside the page, after it has drawn itself
function prepare(doc) {
  document.querySelectorAll('details').forEach((d) => { d.open = true })
  // sentences that only make sense on a screen
  document.querySelectorAll('.cap, .bb-cap').forEach((c) => {
    const kept = c.innerHTML.replace(/\s*(Hover[^.]*\.|The model picker[^.]*\.)/g, '')
    if (kept !== c.innerHTML) c.innerHTML = kept
  })
  document.querySelectorAll('table').forEach((t) => { if ((t.rows[0] || {cells: []}).cells.length >= 8) t.classList.add('wide') })
  document.querySelectorAll('.block, .bb-block').forEach((b) => { if (b.querySelectorAll('tr').length > 14 || b.querySelectorAll('.lol-row').length > 8) b.classList.add('long') })
  // a picker cannot be used on paper: show the chart and table it drives once for each model
  if (window.dash && document.querySelector('#bb-model')) {
    const driven = [...document.querySelectorAll('[data-draw="lines"]'), ...[...document.querySelectorAll('[data-draw="score"]')].map((t) => t.closest('.bb-scroll') || t.closest('table'))]
    const label = (text) => Object.assign(document.createElement('p'), {className: 'pdf-model', textContent: text})
    window.dash.setParams({model: 'opus'})
    driven.forEach((el) => {
      const still = el.cloneNode(true)
      still.removeAttribute('data-draw'); still.querySelectorAll('[data-draw]').forEach((x) => x.removeAttribute('data-draw'))
      still.removeAttribute('id'); still.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'))
      el.before(label('On Opus'), still, label('On Haiku'))
    })
    window.dash.setParams({model: 'haiku'})
  }
  // the opening: where this came from, then a contents list; page numbers are filled in afterwards
  const head = document.querySelector('header')
  const sections = [...document.querySelectorAll('section > h2, details > summary')].filter((h) => !h.closest('.pdf-toc'))
  head.insertAdjacentHTML('beforeend', `<p class="pdf-front">${doc.note}</p>`)
  const toc = document.createElement('section'); toc.className = 'pdf-toc'
  toc.innerHTML = '<h2>Contents</h2><ol>' + sections.map((h, i) => { h.id = h.id || 'pdf-s' + i; return `<li><a href="#${h.id}">${h.textContent.trim()}</a><span class="dots"></span><span class="pg" data-for="${i}"></span></li>` }).join('') + '</ol>'
  head.after(toc)
  return sections.length
}

const pages = (buffer) => (buffer.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length

const DOCS = [
  { file: 'benchmark-report', title: 'Bunnyhug against Ponytail, Ken and no skill: what the benchmark counted',
    note: 'One of two reports from a benchmark of four ways to steer a coding agent, run on 21 to 25 November 2026 with Claude Haiku 5.5 and Opus 5.5. This one counts cost, size, failed checks, trap tickets and one-off tasks. The other, "Judging the judges", checks whether a model\'s opinion of the code tracks anything measurable. Both are built from the saved runs by rebuild.sh.' },
  { file: 'judging-the-judges', title: 'Bunnyhug against Ponytail, Ken and no skill: judging the judges',
    note: 'One of two reports from a benchmark of four ways to steer a coding agent, run on 21 to 25 November 2026 with Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5. This one checks whether a model\'s opinion of a codebase tracks anything measurable, and reports the measurements. The other, "What the benchmark counted", covers cost, size, failed checks and one-off tasks. Both are built from the saved runs by rebuild.sh.' },
]

const browser = await chromium.launch({ channel: 'chrome' })
for (const doc of DOCS) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 1000 } })
  await page.emulateMedia({ media: 'print', colorScheme: 'light' })
  const html = readFileSync(path.join(OUT, doc.file + '.html'), 'utf8')
  await page.setContent(html.replace('</style>', '</style><style>' + PRINT + '</style>'), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800)
  const count = await page.evaluate(prepare, doc)
  await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(600)
  const print = (extra) => page.pdf({ format: 'Letter', margin: MARGIN, printBackground: true, ...extra })
  // which page does each section start on? Every section starts a new page, so print the document cut off after
  // each section in turn and count: the next section starts on the page after.
  const starts = []
  for (let i = 0; i < count; i++) {
    await page.evaluate((keep) => { const tops = [...document.querySelectorAll('section:not(.pdf-toc), details')]; tops.forEach((s, k) => { k < keep ? s.style.removeProperty('display') : s.style.setProperty('display', 'none', 'important') }) }, i)
    starts.push(pages(await print()) + 1)
  }
  await page.evaluate((starts) => {
    document.querySelectorAll('section:not(.pdf-toc), details').forEach((s) => { s.style.removeProperty('display') })
    document.querySelectorAll('.pdf-toc .pg').forEach((el) => { el.textContent = starts[+el.dataset.for] })
  }, starts)
  const foot = `<div style="width:100%;padding:0 0.75in;display:flex;justify-content:space-between;font:7.5pt -apple-system,'Helvetica Neue',sans-serif;color:#8a8780"><span>${doc.title}</span><span><span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`
  const pdf = await print({ displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: foot })
  writeFileSync(path.join(OUT, doc.file + '.pdf'), pdf)
  console.log(`wrote out/${doc.file}.pdf  ${pages(pdf)} pages, ${(pdf.length / 1e6).toFixed(1)} MB; sections start on pages ${starts.join(', ')}`)
  await page.close()
}
await browser.close()
