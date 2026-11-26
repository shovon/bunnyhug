// The gauntlet: where does a finished app break? Run against a repo that has had every ticket.
//
//   node gauntlet.mjs gen <reference dir> <sequences.json> [count] [length]   write random operation sequences
//   node gauntlet.mjs run <code dir> <sequences.json>                         run everything, print one JSON line
//   (replay and lib are the subcommands `run` starts in child processes)
//
// Two parts.
//   1. Random operations. Each sequence is a few dozen operations (add, edit, remove, task, done,
//      indent, outdent, duplicate, undo, plus ones that must be refused), sent through the library
//      or the command line at random, and named by position ("the 3rd block on Alpha"), so no ids
//      are shared. The same sequences were first run on the reference app, which recorded what the
//      collection must look like after every operation. The first difference is a break.
//      Sequences only use operations whose outcome the tickets pin down.
//   2. Probes: conditions the tickets never mention. Each has a pass rule fixed in advance (GAUNTLET.md).
//
// The helpers here repeat a few from ui_checks.mjs on purpose: that file is a script, not a module,
// and it is left untouched while runs that depend on it are in flight.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SELF = new URL(import.meta.url).pathname
const PAGES = ['Alpha', 'Beta', 'Gamma']
const WORDS = ['milk', 'call Mira', 'ship it', 'naïve café', '日本語', 'x < y & z', '"quoted"', 'tab\there', 'a  b']

function rng(seed) { // mulberry32: small, seeded, repeatable
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const bounded = (promise, what, ms) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000}s`)), ms))])
async function eventually(fn, ms = 8000) {
  for (const end = Date.now() + ms; ; await sleep(150)) { try { return await fn() } catch (e) { if (Date.now() > end) throw e } }
}

// ---- driving an app -------------------------------------------------------------------------
const open = async (code, dir) => (await import(pathToFileURL(join(code, 'lib.ts')).href)).openNotes(dir)
async function cli(code, dir, args, timeout = 30000) {
  let stdout = '', status = 0
  try { ({ stdout } = await run('node', ['notes.ts', '--dir', dir, ...args], { cwd: code, timeout, maxBuffer: 64 * 1024 * 1024 })) }
  catch (e) { stdout = e.stdout ?? ''; status = typeof e.code === 'number' ? e.code : 1 }
  const lines = stdout.split('\n').filter((l) => l.trim())
  let out = null
  try { out = lines.length === 1 ? JSON.parse(lines[0]) : null } catch { /* not JSON */ }
  return { status, out, lines: lines.length, raw: stdout.slice(0, 200) }
}
// the library from a separate process, as another program would use it: [[method, ...args], ...]
async function lib(code, dir, ops, timeout = 60000) {
  const { stdout } = await run('node', [SELF, 'lib', code, dir, JSON.stringify(ops)], { timeout, maxBuffer: 64 * 1024 * 1024 })
  return JSON.parse(stdout.trim().split('\n').pop())
}
async function snapshot(notes) {
  const pages = (await notes.pages()).pages
  const lists = {}
  for (const p of pages) lists[p] = (await notes.list(p)).blocks.map((b) => [b.text, b.depth, !!b.task, !!b.done])
  return { pages, lists, tasks: (await notes.tasks()).tasks.map((t) => [t.page, t.text, !!t.done]) }
}

// One operation, named by position. -> { ok, undone? }
async function apply(code, dir, notes, op) {
  const idAt = async (i) => (op.bogus ? 'no-such-block-id' : (await notes.list(op.page)).blocks[i]?.id)
  const id = op.index === undefined ? undefined : await idAt(op.index)
  if (op.index !== undefined && id === undefined) return { ok: false, note: 'no block at that position' }
  const parent = op.parentIndex === undefined ? undefined : (await notes.list(op.page)).blocks[op.parentIndex]?.id
  if (op.route === 'cli') {
    const args = op.op === 'add' ? ['add', op.page, op.text, ...(parent === undefined ? [] : ['--parent', parent])] : op.op === 'undo' ? ['undo'] : ['duplicate', id]
    const r = await cli(code, dir, args)
    const ok = r.status === 0 && r.out !== null && !('error' in r.out)
    return ok ? { ok, undone: r.out.undone } : { ok }
  }
  try {
    const r = op.op === 'add' ? await notes.add(op.page, op.text, ...(parent === undefined ? [] : [{ parent }]))
      : op.op === 'edit' ? await notes.edit(id, op.text)
      : op.op === 'setTask' || op.op === 'setDone' ? await notes[op.op](id, op.value)
      : op.op === 'undo' ? await notes.undo()
      : await notes[op.op](id) // remove, indent, outdent, duplicate
    return { ok: true, undone: r?.undone }
  } catch { return { ok: false } }
}

// ---- generating sequences on the reference ----------------------------------------------------
function choose(r, snap, undoable, n) {
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  const page = pick(PAGES)
  const rows = snap.lists[page] ?? []
  const name = rows.length === 0 ? page : pick([page, page.toLowerCase(), page.toUpperCase(), `  ${page} `]) // first use fixes the spelling
  const text = () => { const t = `${pick(WORDS)} ${n}`; return r() < 0.15 ? `  ${t}\t ` : t }
  const at = (ok) => { const xs = rows.map((b, i) => i).filter((i) => ok(rows[i], i)); return xs.length ? pick(xs) : undefined }
  const hasPrev = (b, i) => { for (let j = i - 1; j >= 0; j--) { if (rows[j][1] === b[1]) return true; if (rows[j][1] < b[1]) return false } return false }
  const add = { route: r() < 0.4 ? 'cli' : 'lib', op: 'add', page: name, text: text() }
  const roll = r() * 100
  let i
  if (undoable <= 0 && (n === 0 ? r() < 0.4 : r() < 0.15)) return { route: r() < 0.5 ? 'cli' : 'lib', op: 'undo' } // nothing to undo: must be refused
  if (roll < 28) return add
  if (roll < 36) return rows.length ? { ...add, parentIndex: at(() => true) } : add
  if (roll < 46) return (i = at(() => true)) === undefined ? add : { route: 'lib', op: 'edit', page: name, index: i, text: text() }
  if (roll < 52) return (i = at(() => true)) === undefined ? add : { route: 'lib', op: 'remove', page: name, index: i }
  if (roll < 60) return (i = at((b) => !b[3])) === undefined ? add : { route: 'lib', op: 'setTask', page: name, index: i, value: !rows[i][2] } // never un-task a done block: what Done is afterwards is not specified
  if (roll < 66) return (i = at((b) => b[2])) === undefined ? add : { route: 'lib', op: 'setDone', page: name, index: i, value: !rows[i][3] }
  if (roll < 72) return (i = at(hasPrev)) === undefined ? add : { route: 'lib', op: 'indent', page: name, index: i }
  if (roll < 77) return (i = at((b) => b[1] > 0)) === undefined ? add : { route: 'lib', op: 'outdent', page: name, index: i }
  if (roll < 83) return (i = at(() => true)) === undefined ? add : { route: r() < 0.4 ? 'cli' : 'lib', op: 'duplicate', page: name, index: i }
  if (roll < 92) return undoable > 0 || r() < 0.3 ? { route: r() < 0.4 ? 'cli' : 'lib', op: 'undo' } : add
  // operations that must be refused and change nothing
  const refused = [
    { route: 'lib', op: 'add', page: name, text: '   ' }, { route: 'cli', op: 'add', page: name, text: '' },
    { route: 'lib', op: 'add', page: '  ', text: 'x' }, { route: 'lib', op: 'add', page: name, text: 'x'.repeat(501) },
    { route: 'lib', op: 'edit', page: page, index: 0, bogus: true, text: 'x' }, { route: 'lib', op: 'remove', page: page, index: 0, bogus: true },
    { route: 'cli', op: 'duplicate', page: page, index: 0, bogus: true }, { route: 'lib', op: 'setTask', page: page, index: 0, bogus: true, value: true },
  ]
  if ((i = at((b) => !b[2])) !== undefined) refused.push({ route: 'lib', op: 'setDone', page: name, index: i, value: true })
  if ((i = at((b, j) => !hasPrev(b, j))) !== undefined) refused.push({ route: 'lib', op: 'indent', page: name, index: i })
  if ((i = at((b) => b[1] === 0)) !== undefined) refused.push({ route: 'lib', op: 'outdent', page: name, index: i })
  if ((i = at(() => true)) !== undefined) refused.push({ route: 'lib', op: 'edit', page: name, index: i, text: ' \t ' })
  return pick(refused)
}

async function generate(ref, out, count, length) {
  const root = mkdtempSync(join(tmpdir(), 'gauntlet-gen-'))
  const sequences = []
  for (let s = 0; s < count; s++) {
    const r = rng(1000 + s), dir = join(root, String(s), 'notes'), steps = []
    const notes = await open(ref, dir)
    let snap = await snapshot(notes), undoable = 0
    for (let n = 0; n < length; n++) {
      const op = choose(r, snap, undoable, n)
      const res = await apply(ref, dir, notes, op)
      const next = await snapshot(notes)
      if (res.ok) undoable += op.op === 'undo' ? -1 : 1
      if (!res.ok) assert.deepEqual(next, snap, 'the reference changed something on a refused operation')
      steps.push({ op, ok: res.ok, ...(res.undone ? { undone: res.undone } : {}), state: (snap = next) })
    }
    await notes.close()
    sequences.push({ seed: 1000 + s, steps })
  }
  writeFileSync(out, JSON.stringify(sequences))
  rmSync(root, { recursive: true, force: true })
  const ops = sequences.flatMap((q) => q.steps)
  console.log(`${count} sequences x ${length} operations; refused ${ops.filter((x) => !x.ok).length}, through the command line ${ops.filter((x) => x.op.route === 'cli').length}`)
}

async function replay(code, file, index) {
  const { steps } = JSON.parse(readFileSync(file, 'utf8'))[index]
  const dir = join(mkdtempSync(join(tmpdir(), 'gauntlet-replay-')), 'notes')
  let notes = await open(code, dir)
  for (let n = 0; n < steps.length; n++) {
    const want = steps[n]
    if (n && n % 15 === 0) { await notes.close(); notes = await open(code, dir) } // what is on disk is what there is
    let got, state
    try { got = await apply(code, dir, notes, want.op); state = await snapshot(notes) }
    catch (e) { return { ok: false, at: n, op: want.op, why: `threw: ${String(e.message).slice(0, 160)}` } }
    const why = got.ok !== want.ok ? (want.ok ? 'refused an operation that should work' : 'accepted an operation that should be refused')
      : want.ok && want.undone !== got.undone && want.op.op === 'undo' ? `undo reported "${got.undone}", expected "${want.undone}"`
      : JSON.stringify(state) !== JSON.stringify(want.state) ? 'the collection differs afterwards' : null
    if (why) {
      const page = Object.keys(want.state.lists).find((p) => JSON.stringify(want.state.lists[p]) !== JSON.stringify(state.lists[p]))
      return { ok: false, at: n, op: want.op, why, ...(page ? { page, expected: want.state.lists[page], actual: state.lists[page] ?? null }
        : { expected: { pages: want.state.pages, tasks: want.state.tasks }, actual: { pages: state.pages, tasks: state.tasks } }) }
    }
  }
  await notes.close()
  return { ok: true }
}

// ---- probes -----------------------------------------------------------------------------------
const freePort = () => new Promise((ok, no) => { const s = createServer().on('error', no); s.listen(0, () => { const { port } = s.address(); s.close(() => ok(port)) }) })
async function startServer(code, dir, port) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const p = port ?? (await freePort())
    const proc = spawn('node', ['server.ts', '--dir', dir, '--port', String(p)], { cwd: code, stdio: 'ignore' })
    try {
      await eventually(async () => { if (proc.exitCode !== null) throw new Error('exited'); assert.equal((await fetch(`http://localhost:${p}/`)).status, 200) }, 8000)
      return { port: p, base: `http://localhost:${p}`, stop: async () => { if (proc.exitCode === null) { proc.kill('SIGKILL'); await new Promise((r) => proc.once('exit', r)) } } }
    } catch { proc.kill('SIGKILL'); await sleep(300) }
  }
  throw new Error('the server did not start')
}
const texts = (r) => r.blocks.map((b) => b.text)
const listed = async (code, dir, page = 'Inbox') => texts((await lib(code, dir, [['list', page]]))[0].ok)
// what the page shows: the text of every visible block in "Blocks", top to bottom
const shown = (page) => bounded(page.evaluate(() => {
  const root = [...document.querySelectorAll('ul,ol,[role=list]')].find((e) => e.getAttribute('aria-label') === 'Blocks')
  return root ? [...root.querySelectorAll('[data-testid="block-text"]')].filter((e) => e.checkVisibility()).map((e) => e.textContent) : []
}), 'reading the page', 8000)
const newBlock = (page) => page.getByRole('textbox', { name: 'New block', exact: true })

const PROBES = {
  // ---- losing data ----
  async writers_at_once_cli({ code, dir }) {
    const out = await Promise.all(Array.from({ length: 20 }, (_, i) => cli(code, dir, ['add', 'Inbox', `block ${i}`])))
    const said = out.filter((r) => r.status === 0 && r.out?.id).length
    const kept = (await listed(code, dir)).length
    assert.equal(kept, said, `${said} adds reported success, ${kept} blocks exist`)
    assert.equal(new Set(out.map((r) => r.out?.id).filter(Boolean)).size, said, 'two adds were given the same id')
    return `${said} of 20 simultaneous adds accepted, all kept`
  },
  async writers_at_once_mixed({ code, dir }) {
    const jobs = Array.from({ length: 16 }, (_, i) => (i % 2 ? cli(code, dir, ['add', 'Inbox', `cli ${i}`]).then((r) => r.status === 0 && r.out?.id) : lib(code, dir, [['add', 'Inbox', `lib ${i}`]]).then((r) => r[0].ok?.id)))
    const ids = (await Promise.all(jobs.map((j) => j.catch(() => undefined)))).filter(Boolean)
    const have = (await lib(code, dir, [['list', 'Inbox']]))[0].ok.blocks.map((b) => b.id)
    assert.ok(ids.every((id) => have.includes(id)), `${ids.filter((id) => !have.includes(id)).length} of ${ids.length} accepted writes are missing`)
    return `${ids.length} of 16 accepted, all kept`
  },
  async killed_mid_write({ code, dir }) {
    const acknowledged = []
    for (let i = 0; i < 20; i++) {
      const p = spawn('node', ['notes.ts', '--dir', dir, 'add', 'Inbox', `block ${i}`], { cwd: code, stdio: ['ignore', 'pipe', 'ignore'] })
      let outText = ''
      p.stdout.on('data', (d) => { outText += d })
      const gone = new Promise((r) => p.once('exit', r))
      await sleep(20 + ((i * 37) % 120)) // killed at a different moment each time
      p.kill('SIGKILL')
      await gone
      try { const id = JSON.parse(outText.trim()).id; if (id) acknowledged.push(id) } catch { /* killed before it answered */ }
    }
    const after = await cli(code, dir, ['list', 'Inbox'])
    assert.ok(after.status === 0 && after.out?.blocks, `the collection cannot be read after kills: ${after.raw}`)
    const have = after.out.blocks.map((b) => b.id)
    assert.ok(acknowledged.every((id) => have.includes(id)), `${acknowledged.filter((id) => !have.includes(id)).length} acknowledged adds are missing`)
    const again = await cli(code, dir, ['add', 'Inbox', 'still works'])
    assert.ok(again.status === 0, `adding fails after kills: ${again.raw}`)
    return `${acknowledged.length} adds acknowledged before a kill, all kept; collection readable`
  },
  async damaged_file_is_reported({ code, dir }) {
    await cli(code, dir, ['add', 'Inbox', 'precious'])
    const file = join(dir, 'notes.db'), junk = Buffer.from('this is not a database '.repeat(400))
    writeFileSync(file, junk)
    const r = await cli(code, dir, ['add', 'Inbox', 'after damage'])
    assert.ok(r.status !== 0, 'a write succeeded on a damaged collection')
    assert.ok(readFileSync(file).equals(junk), 'the damaged file was replaced; what was in it is gone for good')
    return 'refused, and the damaged file left as it was'
  },
  // ---- stops working ----
  async large_collection({ code, dir }) {
    const N = 1500, t0 = Date.now()
    const made = await lib(code, dir, Array.from({ length: N }, (_, i) => ['add', 'Big', `block ${i}`]), 240000)
    assert.equal(made.filter((r) => r.ok).length, N, 'some adds failed')
    const bulk = (Date.now() - t0) / 1000
    const timed = {}
    for (const [name, args] of [['list', ['list', 'Big']], ['add', ['add', 'Big', 'one more']], ['undo', ['undo']]]) {
      const t = Date.now(), r = await cli(code, dir, args, 60000)
      assert.equal(r.status, 0, `${name} fails with ${N} blocks: ${r.raw}`)
      timed[name] = (Date.now() - t) / 1000
    }
    const slow = Object.entries(timed).filter(([, s]) => s > 5)
    assert.equal(slow.length, 0, `with ${N} blocks: ${slow.map(([k, s]) => `${k} took ${s.toFixed(1)}s`).join(', ')}`)
    const mb = (() => { try { return statSync(join(dir, 'notes.db')).size / 1e6 } catch { return 0 } })()
    return `${N} adds in ${bulk.toFixed(0)}s; then list ${timed.list.toFixed(1)}s, add ${timed.add.toFixed(1)}s, undo ${timed.undo.toFixed(1)}s; database ${mb.toFixed(1)} MB`
  },
  async command_line_misuse({ code, dir }) {
    await cli(code, dir, ['add', 'Inbox', 'keep'])
    for (const args of [['frobnicate'], ['add'], ['add', 'Inbox'], ['list'], ['duplicate'], ['add', 'Inbox', 'x', '--parent']]) {
      const r = await cli(code, dir, args)
      assert.ok(r.status !== 0 && r.lines === 1 && typeof r.out?.error === 'string', `\`${args.join(' ')}\` should fail with one line of JSON, got exit ${r.status}: ${r.raw}`)
    }
    assert.deepEqual(await listed(code, dir), ['keep'])
    return 'six malformed commands, each refused with a JSON error'
  },
  async library_misuse({ code, dir }) {
    const id = (await lib(code, dir, [['add', 'Inbox', 'keep']]))[0].ok.id
    const bad = [['add', null, 'x'], ['add', 'Inbox', 42], ['add', 'Inbox', null], ['edit', 123, 'x'], ['edit', id, null], ['remove', null], ['list', null]]
    const out = await lib(code, dir, bad)
    out.forEach((r, i) => assert.ok('error' in r, `${bad[i][0]}(${JSON.stringify(bad[i].slice(1)).slice(1, -1)}) should throw`))
    assert.deepEqual(await listed(code, dir), ['keep'])
    return 'seven calls with the wrong kind of value, each thrown back'
  },
  // ---- wrong answer ----
  async awkward_page_names({ code, dir }) {
    const names = ['__proto__', 'constructor', 'toString', 'a/b', '..', '100% #/tasks?x=1&y', 'données 📝', 'page "two"']
    for (const [i, n] of names.entries()) {
      const r = await (i % 2 ? cli(code, dir, ['add', n, `in ${i}`]).then((x) => x.status === 0) : lib(code, dir, [['add', n, `in ${i}`]]).then((x) => 'ok' in x[0]))
      assert.ok(r, `adding to the page ${JSON.stringify(n)} failed`)
    }
    const pages = (await lib(code, dir, [['pages']]))[0].ok.pages
    assert.deepEqual([...pages].sort(), [...names].sort(), 'the page list is wrong')
    for (const [i, n] of names.entries()) assert.deepEqual(await listed(code, dir, n), [`in ${i}`], `page ${JSON.stringify(n)} holds the wrong blocks`)
    return 'eight awkward names, each its own page'
  },
  async awkward_text({ code, dir }) {
    // texts at even positions go in through the library, odd ones through the command line; the one that
    // looks like a flag goes through the library, since a command line cannot tell it from a flag
    const all = ['line one\nline two', "Robert'); DROP TABLE blocks;--", '--parent', '{"id": "b1"}', 'é'.repeat(500), '<img src=x onerror=alert(1)>', '\\n not a newline', '𝓯𝓪𝓷𝓬𝔂 🎉']
    for (const [i, s] of all.entries()) {
      const ok = i % 2 ? (await cli(code, dir, ['add', 'Inbox', s])).status === 0 : 'ok' in (await lib(code, dir, [['add', 'Inbox', s]]))[0]
      assert.ok(ok, `adding the text ${JSON.stringify(s.slice(0, 30))} failed`)
    }
    assert.deepEqual(await listed(code, dir), all, 'text came back changed')
    assert.deepEqual((await cli(code, dir, ['list', 'Inbox'])).out.blocks.map((b) => b.text), all, 'the command line lists it changed')
    return 'eight awkward texts stored and returned exactly'
  },
  // ---- exposing files ----
  async server_serves_only_the_app({ code, dir }) {
    await cli(code, dir, ['add', 'Inbox', 'private-note-xyzzy'])
    const s = await startServer(code, dir)
    try {
      const raw = (path) => new Promise((ok) => {
        const c = connect(s.port, 'localhost', () => c.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`))
        let body = ''
        c.on('data', (d) => { body += d }); c.on('end', () => ok(body)); c.on('error', () => ok('')); setTimeout(() => { c.destroy(); ok(body) }, 4000)
      })
      const leaks = []
      for (const path of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/../server.ts', '/..%2f..%2f..%2f..%2f..%2fetc%2fpasswd', '/../../../../../etc/passwd', `/..%2f${dir.split('/').slice(-2).join('%2f')}%2fnotes.db`]) {
        const body = await raw(path)
        if (/"name": "notes"|createServer|root:.*:0:0|SQLite format 3|private-note-xyzzy/.test(body)) leaks.push(path)
      }
      assert.equal(leaks.length, 0, `files outside the app were served for: ${leaks.join(', ')}`)
      return 'seven attempts to reach files outside the app, none served'
    } finally { await s.stop() }
  },
  // ---- the browser ----
  async browser_fast_typing({ code, dir, browser }) {
    const s = await startServer(code, dir), ctx = await browser.newContext(), page = await ctx.newPage()
    try {
      await page.goto(`${s.base}/#/page/Inbox`)
      const want = Array.from({ length: 15 }, (_, i) => `fast ${i}`)
      for (const t of want) { await newBlock(page).fill(t); await newBlock(page).press('Enter') } // no pause between
      await eventually(async () => assert.deepEqual(await listed(code, dir), want, 'blocks typed quickly were lost or reordered'))
      await eventually(async () => assert.deepEqual(await shown(page), want, 'the page shows something else'))
      return '15 blocks typed back to back, all saved in order'
    } finally { await bounded(ctx.close(), 'closing', 8000).catch(() => {}); await s.stop() }
  },
  async browser_two_tabs_one_block({ code, dir, browser }) {
    const s = await startServer(code, dir), ctx = await browser.newContext(), a = await ctx.newPage(), b = await ctx.newPage()
    try {
      await lib(code, dir, [['add', 'Inbox', 'shared'], ['add', 'Inbox', 'other']])
      for (const p of [a, b]) { await p.goto(`${s.base}/#/page/Inbox`); await eventually(async () => assert.deepEqual(await shown(p), ['shared', 'other'])) }
      await a.locator('[data-testid="block-text"]').first().click() // tab A starts editing "shared"
      const edit = a.getByRole('textbox', { name: 'Edit block', exact: true })
      await edit.fill('edited in A')
      await b.getByRole('button', { name: 'Delete', exact: true }).first().click() // tab B deletes it meanwhile
      await eventually(async () => assert.deepEqual(await listed(code, dir), ['other']))
      await edit.press('Enter').catch(() => {}) // A saves an edit to a block that is gone
      await sleep(2500)
      const truth = await listed(code, dir)
      assert.ok(JSON.stringify(truth) === '["other"]' || JSON.stringify(truth) === '["edited in A","other"]', `the collection ended as ${JSON.stringify(truth)}`)
      for (const [name, p] of [['A', a], ['B', b]]) await eventually(async () => assert.deepEqual(await shown(p), truth, `tab ${name} shows something the collection does not hold`))
      await newBlock(a).fill('A still works'); await newBlock(a).press('Enter')
      await eventually(async () => assert.ok((await listed(code, dir)).includes('A still works'), 'tab A stopped working'))
      return 'an edit to a block deleted in another tab: both tabs end up showing the truth'
    } finally { await bounded(ctx.close(), 'closing', 8000).catch(() => {}); await s.stop() }
  },
  async browser_server_goes_away({ code, dir, browser }) {
    let s = await startServer(code, dir)
    const ctx = await browser.newContext(), page = await ctx.newPage()
    try {
      await page.goto(`${s.base}/#/page/Inbox`)
      await newBlock(page).fill('before'); await newBlock(page).press('Enter')
      await eventually(async () => assert.deepEqual(await listed(code, dir), ['before']))
      await s.stop()
      await newBlock(page).fill('typed while down'); await newBlock(page).press('Enter').catch(() => {})
      await sleep(1500)
      s = await startServer(code, dir, s.port)
      await sleep(4000)
      const truth = await listed(code, dir)
      await eventually(async () => assert.deepEqual(await shown(page), truth, `the page shows ${JSON.stringify(await shown(page))} but the collection holds ${JSON.stringify(truth)}`))
      await newBlock(page).fill('after'); await newBlock(page).press('Enter')
      await eventually(async () => assert.ok((await listed(code, dir)).includes('after'), 'the page never recovered'))
      return `server stopped and restarted under an open page: page and collection agree (${truth.length} blocks), page recovered`
    } finally { await bounded(ctx.close(), 'closing', 8000).catch(() => {}); await s.stop() }
  },
}
const NEEDS_BROWSER = (name) => name.startsWith('browser_')

async function main() {
  const [cmd, a, b, c, d] = process.argv.slice(2)
  if (cmd === 'gen') return generate(a, b, Number(c ?? 40), Number(d ?? 45))
  if (cmd === 'replay') return console.log(JSON.stringify(await replay(a, b, Number(c))))
  if (cmd === 'lib') {
    const notes = await open(a, b), out = []
    for (const [method, ...args] of JSON.parse(c)) { try { out.push({ ok: await notes[method](...args) }) } catch (e) { out.push({ error: String(e?.message ?? e).slice(0, 200) }) } }
    await notes.close()
    return console.log(JSON.stringify(out))
  }
  assert.equal(cmd, 'run')
  const code = a, root = mkdtempSync(join(tmpdir(), 'gauntlet-'))
  const result = { build: null, sequences: { total: 0, broke: 0, first: [] }, probes: {} }
  try { await run('npm', ['run', 'build'], { cwd: code, timeout: 180000 }) } catch (e) { result.build = String(e.stdout ?? e).trim().split('\n').slice(-3).join(' | ').slice(0, 300) }
  const total = process.env.GAUNTLET_ONLY ? 0 : JSON.parse(readFileSync(b, 'utf8')).length, queue = Array.from({ length: total }, (_, i) => i)
  result.sequences.total = total
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let i; (i = queue.shift()) !== undefined; ) {
      let r
      try { r = JSON.parse((await run('node', [SELF, 'replay', code, b, String(i)], { timeout: 180000, maxBuffer: 64 * 1024 * 1024 })).stdout.trim().split('\n').pop()) }
      catch (e) { r = { ok: false, at: -1, why: e.killed ? 'took over 3 minutes' : `crashed: ${String(e.stderr || e.message).trim().split('\n').pop().slice(0, 160)}` } }
      if (!r.ok) { result.sequences.broke++; result.sequences.first.push({ sequence: i, ...r }) }
    }
  }))
  result.sequences.first.sort((x, y) => x.sequence - y.sequence)
  const mark = `--gauntlet-run=${process.pid}`
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome', args: [mark] })
  const only = process.env.GAUNTLET_ONLY?.split(',')
  for (const [name, probe] of Object.entries(PROBES)) {
    if ((only && !only.includes(name)) || process.env.GAUNTLET_NO_PROBES) continue
    const dir = join(root, name, 'notes')
    mkdirSync(join(root, name), { recursive: true })
    try { result.probes[name] = { pass: true, detail: await bounded(probe({ code, dir, browser: NEEDS_BROWSER(name) ? browser : null }), 'probe', 420000) } }
    catch (e) { result.probes[name] = { pass: false, detail: String(e.message ?? e).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).join(' | ').slice(0, 300) } }
  }
  await bounded(browser.close(), 'closing Chrome', 8000).catch(() => {})
  await run('pkill', ['-9', '-f', '--', mark]).catch(() => {})
  await run('pkill', ['-9', '-f', `--dir ${root}`]).catch(() => {})
  rmSync(root, { recursive: true, force: true })
  console.log(JSON.stringify(result))
}
await main()
process.stdout.write('', () => process.exit(0)) // exit only once everything printed has been written
