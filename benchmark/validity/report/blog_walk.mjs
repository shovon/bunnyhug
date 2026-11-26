// Walks the built verdict page and prints it as Markdown for the blog post: prose and tables as text, charts as <figure> placeholders.
import { chromium } from '/bunnyhug-benchmark/seqbench/node_modules/playwright-core/index.mjs'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1100, height: 900 } })
await p.goto('file://' + process.argv[2]); await p.waitForTimeout(1200)
const md = await p.evaluate(() => {
  const esc = (s) => s.replace(/\s+/g, ' ').replace(/\\/g, '\\\\').replace(/\$/g, '\\$').replace(/\*/g, '\\*').replace(/</g, '&lt;')
  function inline(n, cell) {
    let out = ''
    n.childNodes.forEach((c) => {
      if (c.nodeType === 3) out += cell ? esc(c.textContent).replace(/\|/g, '\\|') : esc(c.textContent)
      else if (c.nodeType !== 1) return
      else if (c.tagName === 'CODE') out += '`' + c.textContent.replace(/\$/g, '\\$') + '`'
      else if (c.tagName === 'B' || c.tagName === 'STRONG' || c.classList.contains('chip')) { const t = inline(c, cell).trim(); out += t ? '**' + t + '**' : '' }
      else if (c.tagName === 'BR') out += ' '
      else out += inline(c, cell)
    })
    return out
  }
  const out = []
  const para = (n) => { const t = inline(n).trim(); if (t) out.push(t) }
  const list = (ul) => out.push([...ul.children].map((li) => '- ' + inline(li).trim()).join('\n'))
  function table(t) {
    const rows = [...t.querySelectorAll('tr')].map((r) => [...r.children].map((c) => inline(c, true).trim() || ' '))
    if (!rows.length) return
    // three tables are prose in columns; on a phone a column of prose is eight characters wide, so in the post they are lists
    const plain = (x) => x.replace(/\*\*/g, '').replace(/\\\|/g, '|'), stop = (x) => /[.?!]$/.test(x) ? x : x + '.'
    const as = {Criterion: (r) => `- **${plain(r[0])}: ${plain(r[1])}.** ${plain(r[2])}`, Prediction: (r) => `- ${stop(plain(r[0]))} **${plain(r[1])}.** ${plain(r[2])}`, Moment: (r) => `- **${stop(plain(r[0]))}** ${stop(plain(r[1]))} ${stop(plain(r[2]))}`}[rows[0][0]]
    if (as && rows[0].length === 3) return out.push(rows.slice(1).map(as).join('\n'))
    const line = (r) => '| ' + r.join(' | ') + ' |'
    out.push('<div style="overflow-x: auto">\n\n' + [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n') + '\n\n</div>')
  }
  const attrs = (el, names) => names.filter((k) => el.dataset[k] != null).map((k) => ` data-${k}="${el.dataset[k].replace(/"/g, '&quot;')}"`).join('')
  function block(el, depth) {
    for (const c of el.children) {
      if (c.matches('h1, ul.keys, script, style')) continue
      if (c.tagName === 'H2') out.push('### ' + inline(c).trim())
      else if (c.tagName === 'H3') out.push('#### ' + inline(c).trim())
      else if (c.tagName === 'P') para(c)
      else if (c.tagName === 'UL') list(c)
      else if (c.tagName === 'TABLE') table(c)
      else if (c.matches('.chart[data-chart="strip"]')) out.push(`<figure class="bb-chart" data-draw="v-strip"${attrs(c, ['src', 'key', 'fmt', 'max', 'label'])}></figure>`)
      else if (c.matches('.chart[data-chart="ranks"]')) out.push('<figure class="bb-chart" data-draw="v-ranks"></figure>')
      else if (c.id === 'lol') out.push('<figure class="bb-chart bb-chart-tall" data-draw="v-lol"></figure>')
      else if (c.tagName === 'DETAILS') { out.push('### ' + inline(c.querySelector('summary')).trim()); c.querySelectorAll(':scope > ul').forEach(list) }
      else block(c, depth + 1)
    }
  }
  block(document.querySelector('main'), 0)
  return out.join('\n\n') + '\n'
})
await b.close()
process.stdout.write(md)
