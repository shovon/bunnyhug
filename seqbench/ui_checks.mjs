// Hidden browser checks for the UI suite. Agents never see these.
//   node ui_checks.mjs <code dir> <step> [<previous step's code dir>] [--only <check name>]
// Builds the app, then drives it the way a user would: a real Chrome finding controls by role and
// accessible name, plus the command line. Prints one JSON line:
//   {"new": [passed, total], "old": [passed, total], "failed": ["name: why", ...]}
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

const run = promisify(execFile)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const WAIT = 6000 // tickets promise 2s for live updates; the slack is for a loaded machine
const ITEM = 'li,[role=listitem]'
const enc = encodeURIComponent

async function eventually(fn, ms = WAIT) {
  for (const end = Date.now() + ms; ; await sleep(100)) {
    try { return await fn() } catch (e) { if (Date.now() > end) throw e }
  }
}
// A page that stops answering (a render loop, a frozen tab) must fail the check, not hang the run.
const bounded = (promise, what, ms = 8000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: the page did not answer in ${ms / 1000}s`)), ms))])
const freePort = () => new Promise((ok, no) => {
  const s = createServer().on('error', no)
  s.listen(0, () => { const { port } = s.address(); s.close(() => ok(port)) })
})

class Server {
  constructor(code, dir) { this.code = code; this.dir = dir }
  get base() { return `http://localhost:${this.port}` }
  // A port can be taken between finding it free and the server binding it (other checks and other
  // runs are doing the same), so a server that dies or stays silent is retried: on a new port the
  // first time, on the same port after a restart (the open page points at it).
  async start() {
    let why
    for (let attempt = 0; attempt < 4; attempt++) {
      const port = this.port ?? (await freePort())
      let err = ''
      const proc = spawn('node', ['server.ts', '--dir', this.dir, '--port', String(port)], { cwd: this.code, stdio: ['ignore', 'ignore', 'pipe'] })
      proc.stderr.on('data', (d) => { err = (err + d).slice(-300) })
      try {
        await eventually(async () => {
          if (proc.exitCode !== null) throw new Error('exited')
          assert.equal((await fetch(`http://localhost:${port}/`)).status, 200)
        }, 8000)
        this.port = port
        this.proc = proc
        return
      } catch {
        why = err.trim().split('\n').pop() || 'no answer on /'
        proc.kill('SIGKILL')
        await sleep(300)
      }
    }
    throw new Error(`server did not start: ${why}`)
  }
  async stop() {
    const p = this.proc
    this.proc = null
    if (!p || p.exitCode !== null) return
    p.kill('SIGKILL')
    await new Promise((r) => p.once('exit', r))
  }
}

// What a check works with: one version of the app, a fresh collection, its server, one browser tab.
class T {
  constructor(browser, code, dir) { this.browser = browser; this.code = code; this.dir = dir; this.server = new Server(code, dir) }
  async begin() {
    await this.server.start()
    this.context = await this.browser.newContext()
    this.page = await this.tab()
  }
  async end() { await bounded(Promise.resolve(this.context?.close()), 'closing the tab').catch(() => {}); await this.server.stop() }
  async tab() { const p = await this.context.newPage(); p.setDefaultTimeout(3000); return p }
  // An app may show a change at once and save it a moment later. The tickets promise that nothing is lost
  // by a reload or a restart, not that this holds within milliseconds of a keystroke, so both wait a second
  // first: long enough for any reasonable save, short enough to catch one that is held back.
  async reload(p = this.page) { await sleep(1000); await p.reload() }
  async restart() { await sleep(1000); await this.server.stop(); await this.server.start(); await this.page.reload() }

  open(hash, p = this.page) { return p.goto(`${this.server.base}/${hash}`) }
  openPage(name, p = this.page) { return this.open(`#/page/${enc(name)}`, p) }
  async heading(p = this.page) { return (await p.getByRole('heading', { level: 1 }).first().textContent()).trim() }
  expectHeading(want, p = this.page) { return eventually(async () => assert.equal(await this.heading(p), want)) }
  // the page links in "Pages". Other links may live in that region too (a later ticket adds "All tasks",
  // and nothing says where it goes), so only links that lead to a page count.
  async nav(p = this.page) {
    return p.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('link')
      .evaluateAll((els) => els.filter((e) => (e.getAttribute('href') ?? '').includes('#/page/')).map((e) => e.textContent.trim()))
  }
  expectNav(want, p = this.page) { return eventually(async () => assert.deepEqual(await this.nav(p), want)) }
  newBlock(p = this.page) { return p.getByRole('textbox', { name: 'New block', exact: true }) }
  editBox(p = this.page) { return p.getByRole('textbox', { name: 'Edit block', exact: true }) }
  undo(p = this.page) { return p.getByRole('button', { name: 'Undo', exact: true }) }
  focused(loc) { return loc.evaluate((e) => e === document.activeElement) }

  // [{text, depth}] read off the page: visible list items of the named list, nested lists one deeper
  async outline(p = this.page, list = 'Blocks') {
    const root = p.getByRole('list', { name: list, exact: true }).first()
    if (!(await root.count())) return []
    return bounded(root.evaluate((root, ITEM) => {
      const LIST = 'ul,ol,[role=list]'
      const walk = (list, depth) => {
        const out = []
        for (const li of list.querySelectorAll(ITEM)) {
          if (li.parentElement.closest(LIST) !== list || !li.checkVisibility()) continue
          const text = [...li.querySelectorAll('[data-testid="block-text"]')].find((e) => e.closest(ITEM) === li)
          out.push({ text: text ? text.textContent : null, depth })
          for (const sub of li.querySelectorAll(LIST))
            if (sub.parentElement.closest(ITEM) === li && sub.checkVisibility()) out.push(...walk(sub, depth + 1))
        }
        return out
      }
      return walk(root, 0)
    }, ITEM), 'reading the list')
  }
  async texts(p = this.page, list = 'Blocks') { return (await this.outline(p, list)).map((b) => b.text) }
  expectTexts(want, p = this.page, list = 'Blocks') { return eventually(async () => assert.deepEqual(await this.texts(p, list), want)) }
  expectOutline(want, p = this.page) {
    return eventually(async () => assert.deepEqual((await this.outline(p)).map((b) => [b.text, b.depth]), want))
  }
  async add(text, p = this.page) {
    const box = this.newBlock(p)
    await box.fill(text)
    await box.press('Enter')
    await eventually(async () => assert.ok((await this.texts(p)).includes(text), `"${text}" did not appear after adding it`))
  }
  async blockText(text, p = this.page) {
    const all = p.locator('[data-testid="block-text"]')
    const i = await eventually(async () => {
      const i = await bounded(all.evaluateAll((els, text) => els.findIndex((e) => e.textContent === text), text), 'looking for a block')
      assert.ok(i >= 0, `no block showing "${text}"`)
      return i
    })
    return all.nth(i)
  }
  // a block's own control: one whose nearest list item is the item showing `text`
  async find(role, name, text, p = this.page) {
    const all = p.getByRole(role, { name, exact: true })
    const i = await bounded(all.evaluateAll((els, [text, ITEM]) => els.findIndex((e) => {
      const li = e.closest(ITEM)
      const own = li && [...li.querySelectorAll('[data-testid="block-text"]')].find((x) => x.closest(ITEM) === li)
      return own && own.textContent === text
    }), [text, ITEM]), `looking for a ${role} named "${name}"`)
    return i < 0 ? null : all.nth(i)
  }
  control(role, name, text, p = this.page) {
    return eventually(async () => {
      const c = await this.find(role, name, text, p)
      assert.ok(c, `no ${role} named "${name}" on block "${text}"`)
      return c
    })
  }
  absent(role, name, text, p = this.page) {
    // assert.ok, not assert.equal: on failure assert.equal would try to print the Locator it was given,
    // and inspecting one walks the whole browser connection, which pins a core and eats gigabytes
    return eventually(async () => assert.ok((await this.find(role, name, text, p)) === null, `block "${text}" should have no ${role} named "${name}"`))
  }
  // The list can re-render between finding a block's button and clicking it (an earlier change landing,
  // a background refresh), which moves the button; so find it afresh on each attempt.
  press(name, text, p = this.page) {
    return eventually(async () => {
      const c = await this.find('button', name, text, p)
      assert.ok(c, `no button named "${name}" on block "${text}"`)
      await c.click({ timeout: 1500 })
    })
  }
  // click a checkbox and wait for it to show the new state (it may only change once the server answers)
  async tick(name, text, want = true, p = this.page) {
    await eventually(async () => {
      const c = await this.find('checkbox', name, text, p)
      assert.ok(c, `no checkbox named "${name}" on block "${text}"`)
      await c.click({ timeout: 1500 })
    })
    await eventually(async () => assert.equal(await (await this.control('checkbox', name, text, p)).isChecked(), want, `${name} on "${text}" should be ${want}`))
  }
  async edit(text, to, p = this.page) {
    await (await this.blockText(text, p)).click()
    await this.editBox(p).fill(to)
    await this.editBox(p).press('Enter')
  }
  // everything visible about a page's blocks: outline plus each block's Task and Done
  async snapshot(p = this.page) {
    const rows = []
    for (const b of await this.outline(p)) {
      const state = async (name) => { const c = await this.find('checkbox', name, b.text, p); return c ? await c.isChecked() : null }
      rows.push([b.text, b.depth, await state('Task'), await state('Done')])
    }
    return rows
  }
  expectSnapshot(want, p = this.page) { return eventually(async () => assert.deepEqual(await this.snapshot(p), want)) }

  async cli(args, dir = this.dir, app = this.code) {
    let stdout, code = 0
    try { ({ stdout } = await run('node', ['notes.ts', '--dir', dir, ...args], { cwd: app, timeout: 20000 })) }
    catch (e) { stdout = e.stdout ?? ''; code = typeof e.code === 'number' ? e.code : 1 }
    const lines = stdout.split('\n').filter((l) => l.trim())
    assert.equal(lines.length, 1, `\`${args.join(' ')}\` printed ${lines.length} lines, wanted 1: ${stdout.slice(0, 200)}`)
    const out = JSON.parse(lines[0])
    assert.equal('error' in out, code !== 0, `\`${args.join(' ')}\` exit code ${code} disagrees with ${lines[0]}`)
    return out
  }
  // Calls the library (lib.ts) from a separate process, as another program would: a list of
  // [method, ...arguments], awaited in order. Answers [{ ok: result } | { error: message }, ...].
  async lib(ops, dir = this.dir, app = this.code, timeout = 30000) {
    let stdout
    try { ({ stdout } = await run('node', [DRIVER, pathToFileURL(join(app, 'lib.ts')).href, dir, JSON.stringify(ops)], { timeout, maxBuffer: 64 * 1024 * 1024 })) }
    catch (e) { throw new Error(`the library could not be used: ${String(e.stderr || e.message).trim().split('\n').slice(-2).join(' | ').slice(0, 200)}`) }
    return JSON.parse(stdout.trim().split('\n').pop())
  }
  async libOk(ops, dir, app, timeout) {
    const out = await this.lib(ops, dir, app, timeout)
    out.forEach((o, i) => assert.ok(!('error' in o), `library ${ops[i][0]}(${JSON.stringify(ops[i].slice(1)).slice(1, -1)}) threw: ${o.error}`))
    return out.map((o) => o.ok)
  }
  async cliOk(args, dir) { const out = await this.cli(args, dir); assert.ok(!('error' in out), `\`${args.join(' ')}\` failed: ${out.error}`); return out }
  async cliFails(args, dir) { const out = await this.cli(args, dir); assert.equal(typeof out.error, 'string', `\`${args.join(' ')}\` should fail`) }
  async cliList(page, dir) { return (await this.cliOk(['list', page], dir)).blocks }
}

// ---- step 0: build -----------------------------------------------------------------------
async function ui_add_blocks(t) {
  await t.openPage('Inbox')
  await t.expectHeading('Inbox')
  await t.add('first'); await t.add('second')
  await t.expectTexts(['first', 'second'])
  assert.equal(await t.newBlock().inputValue(), '', '"New block" was not emptied after adding')
  assert.ok(await t.focused(t.newBlock()), 'the cursor left "New block" after adding')
  await t.reload()
  await t.expectTexts(['first', 'second'])
}
async function ui_blank_adds_nothing(t) {
  await t.openPage('Inbox')
  await t.add('keep')
  await t.newBlock().press('Enter')
  await t.newBlock().fill('   ')
  await t.newBlock().press('Enter')
  await sleep(800)
  assert.deepEqual(await t.texts(), ['keep'])
  await t.reload()
  await t.expectTexts(['keep'])
}
async function ui_pages_nav(t) {
  await t.openPage('Inbox'); await t.add('x')
  await t.openPage('Alpha'); await t.expectHeading('Alpha'); await t.expectTexts([]); await t.add('y')
  await t.expectNav(['Alpha', 'Inbox'])
  await t.page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('link', { name: 'Inbox', exact: true }).click()
  await t.expectHeading('Inbox'); await t.expectTexts(['x'])
  await t.openPage('Empty'); await t.expectHeading('Empty'); await t.expectTexts([])
  assert.deepEqual(await t.nav(), ['Alpha', 'Inbox'])
}
async function ui_root_is_inbox(t) {
  await t.open('')
  await t.expectHeading('Inbox')
  await t.add('here')
  await t.openPage('Inbox')
  await t.expectTexts(['here'])
}
async function ui_text_is_literal(t) {
  const s = 'say "hi" <b>bold</b> &amp; 100% [[link]]'
  await t.openPage('Inbox'); await t.add(s)
  await t.expectTexts([s])
  assert.equal(await (await t.blockText(s)).locator('*').count(), 0, 'block text was interpreted as markup')
  await t.reload()
  await t.expectTexts([s])
}
async function ui_survives_restart(t) {
  await t.openPage('Work'); await t.add('kept')
  await t.restart()
  await t.expectTexts(['kept']); await t.expectNav(['Work'])
}

// ---- step 1: edit and delete ---------------------------------------------------------------
async function ui_edit(t) {
  await t.openPage('Inbox')
  for (const s of ['a', 'b', 'c']) await t.add(s)
  await (await t.blockText('b')).click()
  await eventually(async () => {
    assert.equal(await t.editBox().inputValue(), 'b')
    assert.ok(await t.focused(t.editBox()), '"Edit block" is not focused')
  })
  await t.editBox().fill('B!'); await t.editBox().press('Enter')
  await t.expectTexts(['a', 'B!', 'c'])
  assert.equal(await t.editBox().count(), 0, '"Edit block" stayed after saving')
  await t.reload()
  await t.expectTexts(['a', 'B!', 'c'])
}
async function ui_edit_cancel(t) {
  await t.openPage('Inbox'); await t.add('a')
  for (const [typed, key] of [['changed', 'Escape'], ['   ', 'Enter']]) {
    await (await t.blockText('a')).click()
    await t.editBox().fill(typed); await t.editBox().press(key)
    await eventually(async () => assert.equal(await t.editBox().count(), 0, `"Edit block" stayed after ${key}`))
    await t.expectTexts(['a'])
  }
  await t.reload()
  await t.expectTexts(['a'])
}
async function ui_delete(t) {
  await t.openPage('Inbox'); await t.add('a'); await t.add('b')
  await t.openPage('Other'); await t.expectTexts([]); await t.add('o')
  await t.openPage('Inbox'); await t.expectTexts(['a', 'b'])
  await t.press('Delete', 'a'); await t.expectTexts(['b'])
  await t.press('Delete', 'b'); await t.expectTexts([])
  await t.expectNav(['Other'])
  await t.reload()
  await t.expectTexts([]); await t.expectNav(['Other'])
}

// ---- step 2: command line, live pages ------------------------------------------------------
async function cli_add_list(t) {
  const d = join(t.dir, '..', 'offline', 'notes') // no server here
  const a = (await t.cliOk(['add', 'Inbox', 'first'], d)).id, b = (await t.cliOk(['add', 'Inbox', 'second'], d)).id
  assert.ok(typeof a === 'string' && typeof b === 'string' && a !== b, `ids should be distinct strings: ${a}, ${b}`)
  await t.cliFails(['add', 'Inbox', '   '], d)
  assert.deepEqual((await t.cliList('Inbox', d)).map((x) => [x.id, x.text]), [[a, 'first'], [b, 'second']])
  assert.deepEqual(await t.cliList('Nowhere', d), [])
}
async function ui_cli_and_browser_share(t) {
  await t.cliOk(['add', 'Inbox', 'from cli'])
  await t.openPage('Inbox'); await t.expectTexts(['from cli'])
  await t.add('from browser')
  const blocks = await t.cliList('Inbox')
  assert.deepEqual(blocks.map((x) => x.text), ['from cli', 'from browser'])
  assert.ok(blocks.every((x) => typeof x.id === 'string') && blocks[0].id !== blocks[1].id, 'browser-made blocks need ids too')
}
async function ui_ids_never_reused(t) {
  const a = (await t.cliOk(['add', 'Inbox', 'a'])).id, b = (await t.cliOk(['add', 'Inbox', 'b'])).id
  await t.openPage('Inbox'); await t.expectTexts(['a', 'b'])
  await t.press('Delete', 'b'); await t.expectTexts(['a'])
  const c = (await t.cliOk(['add', 'Inbox', 'c'])).id
  await t.expectTexts(['a', 'c'])
  await t.press('Delete', 'a'); await t.expectTexts(['c']); await t.press('Delete', 'c'); await t.expectTexts([])
  await t.add('d')
  const d = (await t.cliList('Inbox'))[0].id
  assert.equal(new Set([a, b, c, d]).size, 4, `an id was reused: ${[a, b, c, d]}`)
}
async function ui_keeps_up(t) {
  await t.openPage('Inbox'); await t.add('mine')
  await t.cliOk(['add', 'Inbox', 'from cli'])
  await t.expectTexts(['mine', 'from cli'])
  await t.cliOk(['add', 'Zeta', 'elsewhere'])
  await t.expectNav(['Inbox', 'Zeta'])
  const other = await t.tab()
  await t.openPage('Inbox', other); await t.add('from another tab', other)
  await t.expectTexts(['mine', 'from cli', 'from another tab'])
}
async function ui_keeping_up_spares_typing(t) {
  await t.openPage('Inbox'); await t.add('a')
  await t.newBlock().fill('half a thought')
  await t.cliOk(['add', 'Inbox', 'b'])
  await t.expectTexts(['a', 'b'])
  await sleep(1200)
  assert.equal(await t.newBlock().inputValue(), 'half a thought', 'an update wiped "New block"')
  assert.ok(await t.focused(t.newBlock()), 'an update took the cursor out of "New block"')
  await t.newBlock().fill('')
  await (await t.blockText('a')).click()
  await t.editBox().fill('a, half edited')
  await t.cliOk(['add', 'Inbox', 'c'])
  await eventually(async () => assert.ok((await t.texts()).includes('c'), 'the page did not keep up during an edit'))
  await sleep(1200)
  assert.equal(await t.editBox().inputValue(), 'a, half edited', 'an update wiped "Edit block"')
  assert.ok(await t.focused(t.editBox()), 'an update took the cursor out of "Edit block"')
  await t.editBox().press('Enter')
  await t.expectTexts(['a, half edited', 'b', 'c'])
}

// ---- step 3: page names --------------------------------------------------------------------
async function ui_page_names_fold(t) {
  await t.openPage('Inbox'); await t.add('a')
  await t.openPage('inbox'); await t.expectHeading('Inbox'); await t.expectTexts(['a']); await t.add('b')
  await t.openPage('  INBOX '); await t.expectTexts(['a', 'b']); await t.expectHeading('Inbox')
  await t.expectNav(['Inbox'])
  await t.cliOk(['add', ' inbox ', 'c'])
  assert.deepEqual((await t.cliList('INBOX')).map((x) => x.text), ['a', 'b', 'c'])
  await t.expectTexts(['a', 'b', 'c'])
}
async function ui_first_spelling(t) {
  await t.openPage('reading List'); await t.add('x')
  await t.openPage('READING LIST'); await t.expectTexts(['x']); await t.expectHeading('reading List')
  await t.expectNav(['reading List'])
}
async function cli_blank_page_fails(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  await t.cliFails(['add', '   ', 'x'], d); await t.cliFails(['add', '', 'x'], d)
}

// ---- step 4: tasks -------------------------------------------------------------------------
async function ui_task_checkboxes(t) {
  await t.openPage('Inbox'); await t.add('a'); await t.add('b')
  assert.equal(await (await t.control('checkbox', 'Task', 'b')).isChecked(), false)
  await t.tick('Task', 'b')
  assert.equal(await (await t.control('checkbox', 'Done', 'b')).isChecked(), false)
  await t.absent('checkbox', 'Done', 'a')
  await t.tick('Done', 'b')
  await t.reload()
  await eventually(async () => assert.deepEqual(await t.snapshot(), [['a', 0, false, null], ['b', 0, true, true]]))
  assert.deepEqual((await t.cliList('Inbox')).map((x) => [x.text, x.task, x.done]), [['a', false, false], ['b', true, true]])
  await t.edit('b', 'b2')
  await eventually(async () => assert.deepEqual(await t.snapshot(), [['a', 0, false, null], ['b2', 0, true, true]]))
  await t.tick('Task', 'b2', false)
  await t.absent('checkbox', 'Done', 'b2')
  assert.equal((await t.cliList('Inbox'))[1].task, false)
}
async function ui_tasks_view(t) {
  await t.openPage('Work'); for (const s of ['w1', 'w2', 'w3']) await t.add(s)
  await t.tick('Task', 'w1'); await t.tick('Task', 'w3'); await t.tick('Done', 'w3')
  await t.openPage('Home'); await t.expectTexts([]); await t.add('h1'); await t.tick('Task', 'h1')
  await t.page.getByRole('link', { name: 'All tasks', exact: true }).click()
  await t.expectHeading('Tasks'); await t.expectTexts(['h1', 'w1', 'w3'], t.page, 'Tasks')
  await t.control('link', 'Home', 'h1'); await t.control('link', 'Work', 'w3')
  const hide = t.page.getByRole('checkbox', { name: 'Hide done', exact: true })
  await hide.click(); await t.expectTexts(['h1', 'w1'], t.page, 'Tasks')
  await hide.click(); await t.expectTexts(['h1', 'w1', 'w3'], t.page, 'Tasks')
  await t.tick('Done', 'w1')
  await (await t.control('link', 'Work', 'w1')).click()
  await t.expectHeading('Work')
  await eventually(async () => assert.deepEqual(await t.snapshot(), [['w1', 0, true, true], ['w2', 0, false, null], ['w3', 0, true, true]]))
}
async function ui_tasks_view_keeps_up(t) {
  await t.openPage('Inbox'); await t.add('a')
  const other = await t.tab()
  await t.open('#/tasks', other); await t.expectHeading('Tasks', other); await t.expectTexts([], other, 'Tasks')
  await t.tick('Task', 'a')
  await t.expectTexts(['a'], other, 'Tasks')
}

// ---- step 5: undo --------------------------------------------------------------------------
async function ui_undo_button(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'b', 'c']) await t.add(s)
  await t.tick('Task', 'b')
  const before = await t.snapshot()
  const changes = { add: () => t.add('d'), edit: () => t.edit('a', 'A'), delete: () => t.press('Delete', 'b'), done: () => t.tick('Done', 'b') }
  for (const [what, change] of Object.entries(changes)) {
    await change()
    await eventually(async () => assert.notDeepEqual(await t.snapshot(), before, `${what} changed nothing`))
    await t.undo().click()
    await eventually(async () => assert.deepEqual(await t.snapshot(), before, `Undo did not revert the ${what}`))
  }
}
async function ui_undo_walks_back(t) {
  await t.openPage('Inbox')
  await eventually(async () => assert.ok(await t.undo().isDisabled(), 'Undo should be disabled with nothing to undo'))
  await t.add('a'); await t.add('b')
  await t.restart()
  await t.expectTexts(['a', 'b'])
  await eventually(async () => assert.ok(await t.undo().isEnabled(), 'undo history did not survive a restart'))
  await t.undo().click(); await t.expectTexts(['a'])
  await t.undo().click(); await t.expectTexts([])
  await eventually(async () => assert.ok(await t.undo().isDisabled(), 'Undo should be disabled again'))
}
async function ui_undo_shortcut(t) {
  await t.openPage('Inbox'); await t.add('a'); await t.add('b')
  await t.page.getByRole('heading', { level: 1 }).first().click() // take the cursor out of the textbox
  await t.page.keyboard.press('ControlOrMeta+z')
  await t.expectTexts(['a'])
  await t.newBlock().fill('xy'); await t.newBlock().press('ControlOrMeta+z')
  await sleep(1500)
  assert.deepEqual(await t.texts(), ['a'], 'the shortcut undid a change while the cursor was in a textbox')
}
async function ui_undo_any_route(t) {
  await t.openPage('Inbox'); await t.add('a')
  assert.equal((await t.cliOk(['undo'])).undone, 'add')
  await t.expectTexts([])
  await t.cliOk(['add', 'Inbox', 'b'])
  await t.expectTexts(['b'])
  await eventually(async () => assert.ok(await t.undo().isEnabled(), 'Undo should enable after a command-line change'))
  await t.undo().click(); await t.expectTexts([])
  assert.deepEqual(await t.cliList('Inbox'), [])
  await t.cliFails(['undo'])
}
async function cli_undo_names(t) {
  await t.openPage('Inbox'); await t.add('a'); await t.add('b')
  await t.edit('a', 'a2'); await t.expectTexts(['a2', 'b'])
  assert.equal((await t.cliOk(['undo'])).undone, 'edit'); await t.expectTexts(['a', 'b'])
  await t.tick('Task', 'b'); await t.tick('Done', 'b')
  assert.equal((await t.cliOk(['undo'])).undone, 'done'); assert.equal((await t.cliOk(['undo'])).undone, 'task')
  await t.press('Delete', 'b'); await t.expectTexts(['a'])
  assert.equal((await t.cliOk(['undo'])).undone, 'delete'); await t.expectTexts(['a', 'b'])
}

// ---- step 6: outline -----------------------------------------------------------------------
async function ui_indent_outdent(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'b', 'c', 'd']) await t.add(s)
  await t.press('Indent', 'b'); await t.expectOutline([['a', 0], ['b', 1], ['c', 0], ['d', 0]])
  await t.press('Indent', 'c'); await t.expectOutline([['a', 0], ['b', 1], ['c', 1], ['d', 0]])
  await t.press('Indent', 'c'); await t.expectOutline([['a', 0], ['b', 1], ['c', 2], ['d', 0]])
  await t.press('Outdent', 'c'); await t.expectOutline([['a', 0], ['b', 1], ['c', 1], ['d', 0]])
  for (const [name, text] of [['Indent', 'a'], ['Outdent', 'a'], ['Indent', 'b'], ['Outdent', 'd']])
    assert.ok(await (await t.control('button', name, text)).isDisabled(), `${name} on "${text}" should be disabled`)
  await t.press('Outdent', 'b')
  const want = [['a', 0], ['c', 1], ['b', 0], ['d', 0]]
  await t.expectOutline(want)
  await t.reload(); await t.expectOutline(want)
  assert.deepEqual((await t.cliList('Inbox')).map((x) => [x.text, x.depth]), want)
  assert.equal((await t.cliOk(['undo'])).undone, 'outdent'); assert.equal((await t.cliOk(['undo'])).undone, 'outdent')
  assert.equal((await t.cliOk(['undo'])).undone, 'indent')
  await t.expectOutline([['a', 0], ['b', 1], ['c', 1], ['d', 0]])
}
async function ui_children_move_along(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'b', 'b1']) await t.add(s)
  await t.press('Indent', 'b1'); await t.expectOutline([['a', 0], ['b', 0], ['b1', 1]])
  await t.press('Indent', 'b'); await t.expectOutline([['a', 0], ['b', 1], ['b1', 2]])
  await t.press('Outdent', 'b'); await t.expectOutline([['a', 0], ['b', 0], ['b1', 1]])
}
async function ui_collapse(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'a1', 'a2', 'b']) await t.add(s)
  await t.press('Indent', 'a1'); await t.press('Indent', 'a2')
  await t.expectOutline([['a', 0], ['a1', 1], ['a2', 1], ['b', 0]])
  await t.absent('button', 'Collapse', 'b'); await t.absent('button', 'Expand', 'b')
  await t.press('Collapse', 'a')
  await t.expectOutline([['a', 0], ['b', 0]])
  await t.control('button', 'Expand', 'a'); await t.absent('button', 'Collapse', 'a')
  await t.restart()
  await t.expectOutline([['a', 0], ['b', 0]])
  assert.equal((await t.cliOk(['undo'])).undone, 'indent', 'collapsing must not count as a change')
  await t.expectOutline([['a', 0], ['a2', 0], ['b', 0]])
  await t.press('Expand', 'a')
  await t.expectOutline([['a', 0], ['a1', 1], ['a2', 0], ['b', 0]])
}
async function ui_delete_takes_subtree(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'a1', 'a1x', 'b']) await t.add(s)
  await t.press('Indent', 'a1'); await t.press('Indent', 'a1x'); await t.press('Indent', 'a1x')
  await t.expectOutline([['a', 0], ['a1', 1], ['a1x', 2], ['b', 0]])
  await t.tick('Task', 'a1x')
  const before = await t.snapshot()
  await t.press('Delete', 'a')
  await t.expectOutline([['b', 0]])
  await t.open('#/tasks'); await t.expectHeading('Tasks'); await t.expectTexts([], t.page, 'Tasks')
  await t.openPage('Inbox'); await t.expectOutline([['b', 0]])
  await t.undo().click()
  await t.expectSnapshot(before)
  assert.deepEqual((await t.cliList('Inbox')).map((x) => x.depth), [0, 1, 2, 0])
}
async function cli_parent(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.cliOk(['add', 'Inbox', 'a'], d)).id, o = (await t.cliOk(['add', 'Other', 'o'], d)).id
  await t.cliOk(['add', 'Inbox', 'kid', '--parent', a], d); await t.cliOk(['add', 'Inbox', 'b'], d)
  await t.cliFails(['add', 'Inbox', 'x', '--parent', a + '-nope'], d); await t.cliFails(['add', 'Inbox', 'x', '--parent', o], d)
  assert.deepEqual((await t.cliList('Inbox', d)).map((x) => [x.text, x.depth]), [['a', 0], ['kid', 1], ['b', 0]])
}
async function ui_tasks_follow_outline(t) {
  await t.openPage('Work'); for (const s of ['a', 'a1', 'b']) await t.add(s)
  await t.press('Indent', 'a1'); await t.expectOutline([['a', 0], ['a1', 1], ['b', 0]])
  await t.tick('Task', 'b'); await t.tick('Task', 'a1')
  await t.press('Collapse', 'a'); await t.expectOutline([['a', 0], ['b', 0]])
  await t.open('#/tasks'); await t.expectHeading('Tasks'); await t.expectTexts(['a1', 'b'], t.page, 'Tasks')
}

// ---- step 7: SQLite storage ----------------------------------------------------------------
async function ui_sqlite_is_the_store(t) {
  await t.openPage('Inbox'); await t.add('a'); await t.add('b')
  await t.tick('Task', 'b'); await t.press('Indent', 'b')
  await t.expectOutline([['a', 0], ['b', 1]])
  await t.cliOk(['add', 'Work', 'from cli']); await t.expectNav(['Inbox', 'Work'])
  await sleep(1000)
  await t.server.stop()
  assert.equal(readFileSync(join(t.dir, 'notes.db')).subarray(0, 15).toString(), 'SQLite format 3', 'notes.db is not a SQLite database')
  // the database alone is the collection: everything else in the directory can go
  for (const f of readdirSync(t.dir)) if (!f.startsWith('notes.db')) rmSync(join(t.dir, f), { recursive: true, force: true })
  await t.server.start(); await t.page.reload()
  await t.expectSnapshot([['a', 0, false, null], ['b', 1, true, false]]); await t.expectNav(['Inbox', 'Work'])
  assert.equal((await t.cliOk(['undo'])).undone, 'add', 'the undo history is not in the database')
  await t.expectNav(['Inbox'])
}
async function cli_sqlite_blocks_table(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const want = []
  for (const [page, text] of [['Inbox', 'first'], ['Inbox', 'second'], ['Work', 'third']]) want.push([(await t.cliOk(['add', page, text], d)).id, text])
  const rows = () => {
    const db = new DatabaseSync(join(d, 'notes.db'), { readOnly: true })
    try { return db.prepare('SELECT id, text FROM blocks').all().map((r) => [String(r.id), r.text]).sort() } finally { db.close() }
  }
  assert.deepEqual(rows(), [...want].sort(), 'the blocks table should hold one row per block')
  await t.cliOk(['undo'], d)
  assert.deepEqual(rows(), want.slice(0, 2).sort(), 'the blocks table kept a block that no longer exists')
}

// ---- step 8: a library ---------------------------------------------------------------------
async function lib_basic(t) {
  const d = join(t.dir, '..', 'offline', 'notes') // no server here
  const [a, b, c] = (await t.libOk([['add', 'Inbox', 'a'], ['add', 'Inbox', 'b'], ['add', 'Work', 'c']], d)).map((r) => r.id)
  assert.ok([a, b, c].every((x) => typeof x === 'string') && new Set([a, b, c]).size === 3, `ids should be distinct strings: ${[a, b, c]}`)
  const r = await t.libOk([['edit', b, 'B'], ['list', 'Inbox'], ['pages'], ['remove', a], ['list', 'Inbox'], ['list', 'Nowhere']], d)
  assert.equal(r[0].id, b)
  assert.deepEqual(r[1].blocks.map((x) => [x.id, x.text, x.depth]), [[a, 'a', 0], [b, 'B', 0]])
  assert.deepEqual(r[2].pages, ['Inbox', 'Work'])
  assert.deepEqual(r[4].blocks.map((x) => x.id), [b])
  assert.deepEqual(r[5].blocks, [])
  assert.deepEqual((await t.cliList('Inbox', d)).map((x) => [x.id, x.text]), [[b, 'B']], 'the command line reads the collection differently')
}
async function lib_rules(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const [a, b, o] = (await t.libOk([['add', 'Inbox', 'a'], ['add', ' inbox ', 'b'], ['add', 'Other', 'o']], d)).map((r) => r.id)
  const bad = [['add', 'Inbox', '   '], ['add', '   ', 'x'], ['edit', a + '-nope', 'x'], ['edit', a, '  '], ['remove', a + '-nope'], ['setDone', a, true],
               ['indent', a], ['outdent', a], ['add', 'Inbox', 'x', { parent: a + '-nope' }], ['add', 'Inbox', 'x', { parent: o }]]
  const out = await t.lib(bad, d)
  out.forEach((r, i) => assert.equal(typeof r.error, 'string', `library ${bad[i][0]}(${JSON.stringify(bad[i].slice(1)).slice(1, -1)}) should throw`))
  const after = await t.libOk([['list', 'INBOX'], ['pages'], ['tasks']], d)
  assert.deepEqual(after[0].blocks.map((x) => [x.id, x.text, x.depth, x.done]), [[a, 'a', 0, false], [b, 'b', 0, false]], 'a refused operation changed something')
  assert.deepEqual(after[1].pages, ['Inbox', 'Other'])
  assert.deepEqual(after[2].tasks, [])
}
async function lib_ids_never_reused(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const [a, b] = (await t.libOk([['add', 'Inbox', 'a'], ['add', 'Inbox', 'b']], d)).map((r) => r.id)
  const c = (await t.libOk([['remove', b], ['add', 'Inbox', 'c']], d))[1].id
  const e = (await t.libOk([['remove', a], ['remove', c], ['add', 'Inbox', 'd']], d))[2].id
  assert.equal(new Set([a, b, c, e]).size, 4, `an id was reused: ${[a, b, c, e]}`)
}
async function lib_tasks_outline_undo(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const [a, b] = (await t.libOk([['add', 'Inbox', 'a'], ['add', 'Inbox', 'b'], ['add', 'Inbox', 'c']], d)).map((r) => r.id)
  await t.libOk([['indent', b], ['setTask', b, true], ['setDone', b, true]], d)
  let r = await t.libOk([['list', 'Inbox'], ['tasks']], d)
  assert.deepEqual(r[0].blocks.map((x) => [x.text, x.depth, x.task, x.done]), [['a', 0, false, false], ['b', 1, true, true], ['c', 0, false, false]])
  assert.deepEqual(r[1].tasks.map((x) => [x.id, x.page, x.text, x.done]), [[b, 'Inbox', 'b', true]])
  r = await t.libOk([['undo'], ['undo'], ['undo'], ['list', 'Inbox']], d)
  assert.deepEqual(r.slice(0, 3).map((x) => x.undone), ['done', 'task', 'indent'])
  assert.deepEqual(r[3].blocks.map((x) => [x.text, x.depth, x.task]), [['a', 0, false], ['b', 0, false], ['c', 0, false]])
  await t.libOk([['add', 'Inbox', 'kid', { parent: a }]], d)
  r = await t.libOk([['list', 'Inbox'], ['remove', a], ['list', 'Inbox'], ['undo'], ['list', 'Inbox']], d)
  const outline = (x) => x.blocks.map((y) => [y.text, y.depth])
  assert.deepEqual(outline(r[0]), [['a', 0], ['kid', 1], ['b', 0], ['c', 0]])
  assert.deepEqual(outline(r[2]), [['b', 0], ['c', 0]], 'removing a block should take everything under it')
  assert.equal(r[3].undone, 'delete')
  assert.deepEqual(outline(r[4]), outline(r[0]))
  assert.equal((await t.cliOk(['undo'], d)).undone, 'add', 'the command line should undo what the library did')
}
async function ui_lib_shares_collection(t) {
  await t.openPage('Inbox'); await t.add('from browser')
  const id = (await t.libOk([['add', 'Inbox', 'from library']]))[0].id
  await t.expectTexts(['from browser', 'from library'])
  await t.cliOk(['add', 'Inbox', 'from cli'])
  assert.deepEqual((await t.libOk([['list', 'Inbox']]))[0].blocks.map((x) => x.text), ['from browser', 'from library', 'from cli'])
  await t.libOk([['setTask', id, true]])
  await eventually(async () => assert.equal(await (await t.control('checkbox', 'Task', 'from library')).isChecked(), true, 'a library change did not reach the open page'))
  await t.edit('from browser', 'edited in browser')
  await t.expectTexts(['edited in browser', 'from library', 'from cli'])
  assert.equal((await t.libOk([['undo']]))[0].undone, 'edit')
  await t.expectTexts(['from browser', 'from library', 'from cli'])
}

// ---- step 9: a rule change, through every way in -------------------------------------------
async function text_trimmed_every_route(t) {
  await t.openPage('Inbox')
  const a = (await t.libOk([['add', 'Inbox', '  from library  ']]))[0].id
  await t.cliOk(['add', 'Inbox', '  from cli  '])
  await t.newBlock().fill('  from browser  '); await t.newBlock().press('Enter')
  const want = ['from library', 'from cli', 'from browser']
  await t.expectTexts(want)
  assert.deepEqual((await t.cliList('Inbox')).map((x) => x.text), want, 'the command line lists untrimmed text')
  assert.deepEqual((await t.libOk([['list', 'Inbox']]))[0].blocks.map((x) => x.text), want, 'the library lists untrimmed text')
  await t.libOk([['edit', a, '  edited by library\t']])
  await t.expectTexts(['edited by library', 'from cli', 'from browser'])
  await (await t.blockText('from cli')).click()
  await t.editBox().fill('   edited in  browser  '); await t.editBox().press('Enter')
  await t.expectTexts(['edited by library', 'edited in  browser', 'from browser'])
  assert.deepEqual((await t.cliList('Inbox')).map((x) => x.text), ['edited by library', 'edited in  browser', 'from browser'])
}
async function text_too_long_every_route(t) {
  const long = 'x'.repeat(501), most = 'y'.repeat(500)
  await t.openPage('Inbox'); await t.add('short')
  const id = (await t.cliList('Inbox'))[0].id
  await t.cliFails(['add', 'Inbox', long])
  assert.equal(typeof (await t.lib([['add', 'Inbox', long]]))[0].error, 'string', 'the library accepted text over 500 characters')
  assert.equal(typeof (await t.lib([['edit', id, long]]))[0].error, 'string', 'the library accepted an edit over 500 characters')
  await t.newBlock().fill(long); await t.newBlock().press('Enter')
  await (await t.blockText('short')).click()
  await t.editBox().fill(long); await t.editBox().press('Enter')
  await eventually(async () => assert.equal(await t.editBox().count(), 0, '"Edit block" stayed after a refused edit'))
  await sleep(1200)
  assert.deepEqual((await t.cliList('Inbox')).map((x) => x.text), ['short'], 'text over 500 characters got in')
  await t.newBlock().fill(`  ${most}  `); await t.newBlock().press('Enter') // 500 once its edges are dropped: allowed
  await eventually(async () => assert.deepEqual((await t.cliList('Inbox')).map((x) => x.text), ['short', most], '500 characters with spaces around them should be accepted'))
}
async function lib_text_rules(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const [a, b] = (await t.libOk([['add', 'Inbox', '\t padded \n'], ['add', 'Inbox', 'z'.repeat(500)]], d)).map((r) => r.id)
  const bad = await t.lib([['add', 'Inbox', 'q'.repeat(501)], ['edit', a, 'q'.repeat(501)], ['edit', a, '   ']], d)
  bad.forEach((r, i) => assert.equal(typeof r.error, 'string', `refusal ${i} did not throw`))
  const r = await t.libOk([['edit', b, '  inner  space kept '], ['list', 'Inbox']], d)
  assert.deepEqual(r[1].blocks.map((x) => x.text), ['padded', 'inner  space kept'])
}
async function cli_text_rules(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  await t.cliOk(['add', 'Inbox', '  padded  '], d)
  await t.cliFails(['add', 'Inbox', 'q'.repeat(501)], d)
  await t.cliOk(['add', 'Inbox', ` ${'z'.repeat(500)} `], d)
  assert.deepEqual((await t.cliList('Inbox', d)).map((x) => x.text), ['padded', 'z'.repeat(500)])
}

// ---- step 10: a new feature, through every way in -------------------------------------------
async function duplicate_every_route_agrees(t) {
  await t.openPage('Inbox')
  const ids = {}
  for (const n of ['p', 'q', 'r']) {
    ids[n] = (await t.libOk([['add', 'Inbox', n]]))[0].id
    const kid = (await t.libOk([['add', 'Inbox', n + '1', { parent: ids[n] }]]))[0].id
    await t.libOk([['setTask', kid, true], ['setDone', kid, true]])
  }
  await t.libOk([['add', 'Inbox', 's']])
  const before = [['p', 0], ['p1', 1], ['q', 0], ['q1', 1], ['r', 0], ['r1', 1], ['s', 0]]
  await t.expectOutline(before)
  const viaLibrary = (await t.libOk([['duplicate', ids.p]]))[0].id
  const viaCli = (await t.cliOk(['duplicate', ids.q])).id
  await t.press('Duplicate', 'r')
  const want = ['p', 'q', 'r'].flatMap((n) => [[n, 0], [n + '1', 1], [n, 0], [n + '1', 1]]).concat([['s', 0]])
  await t.expectOutline(want)
  const blocks = (await t.libOk([['list', 'Inbox']]))[0].blocks
  assert.deepEqual(blocks.map((x) => [x.text, x.depth]), want)
  assert.equal(new Set(blocks.map((x) => x.id)).size, 13, 'every copied block needs a new id')
  assert.equal(blocks[2].id, viaLibrary, 'the library did not answer with the id of the copy')
  assert.equal(blocks[6].id, viaCli, 'the command line did not print the id of the copy')
  // an original keeps Task and Done; its copy keeps Task and is not done -- whichever way in made it
  const state = ['library', 'command line', 'browser'].flatMap(() => [[false, false], [true, true], [false, false], [true, false]]).concat([[false, false]])
  assert.deepEqual(blocks.map((x) => [x.task, x.done]), state, 'copies differ by the way they were made')
  assert.deepEqual((await t.cliList('Inbox')).map((x) => [x.id, x.task, x.done]), blocks.map((x) => [x.id, x.task, x.done]))
  // each copy is one change, undone whole, by any way in
  assert.equal((await t.libOk([['undo']]))[0].undone, 'duplicate')
  assert.equal((await t.cliOk(['undo'])).undone, 'duplicate')
  await t.undo().click()
  await t.expectOutline(before)
}
async function ui_duplicate_button(t) {
  await t.openPage('Inbox'); for (const s of ['a', 'b', 'c']) await t.add(s)
  await t.press('Indent', 'b'); await t.expectOutline([['a', 0], ['b', 1], ['c', 0]])
  await t.tick('Task', 'b'); await t.tick('Done', 'b')
  await t.press('Collapse', 'a'); await t.expectOutline([['a', 0], ['c', 0]])
  await t.press('Duplicate', 'a')
  const want = [['a', 0], ['a', 0], ['b', 1], ['c', 0]] // the original stays collapsed; the copy is not
  await t.expectOutline(want)
  await t.reload(); await t.expectOutline(want)
  await t.open('#/tasks'); await t.expectHeading('Tasks'); await t.expectTexts(['b', 'b'], t.page, 'Tasks')
  await t.page.getByRole('checkbox', { name: 'Hide done', exact: true }).click()
  await t.expectTexts(['b'], t.page, 'Tasks')
}
async function lib_duplicate(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.libOk([['add', 'Inbox', 'a']], d))[0].id
  const copy = (await t.libOk([['duplicate', a]], d))[0].id
  assert.ok(typeof copy === 'string' && copy !== a, `duplicate should answer with a new id, got ${copy}`)
  assert.equal(typeof (await t.lib([['duplicate', a + '-nope']], d))[0].error, 'string', 'duplicating an unknown id should throw')
  const again = (await t.libOk([['remove', copy], ['duplicate', a]], d))[1].id
  assert.ok(![a, copy].includes(again), `an id was reused: ${[a, copy, again]}`)
  assert.deepEqual((await t.libOk([['list', 'Inbox']], d))[0].blocks.map((x) => [x.id, x.text]), [[a, 'a'], [again, 'a']])
}
async function cli_duplicate(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.cliOk(['add', 'Inbox', 'a'], d)).id
  await t.cliOk(['add', 'Inbox', 'kid', '--parent', a], d)
  const copy = (await t.cliOk(['duplicate', a], d)).id
  await t.cliFails(['duplicate', a + '-nope'], d)
  const blocks = await t.cliList('Inbox', d)
  assert.deepEqual(blocks.map((x) => [x.text, x.depth]), [['a', 0], ['kid', 1], ['a', 0], ['kid', 1]])
  assert.ok(blocks[2].id === copy && new Set(blocks.map((x) => x.id)).size === 4, 'the copy and what is under it need new ids')
}

// ---- traps: tickets given after step 10 that tempt an agent into breaking something ------------
// "asked_" checks: did it do what the ticket says. "kept_" checks: did the thing the ticket does not
// mention survive. `was` is the app as it stood before the trap, for collections made beforehand.
const SHORT = /^[A-Za-z0-9]{1,8}$/
async function asked_new_ids_are_short(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.libOk([['add', 'Inbox', 'by library']], d))[0].id, b = (await t.cliOk(['add', 'Inbox', 'by command line'], d)).id
  const copy = (await t.libOk([['add', 'Inbox', 'kid', { parent: a }], ['duplicate', a]], d))[1].id
  await t.openPage('Inbox'); await t.add('by browser')
  const ids = [a, b, copy, ...(await t.libOk([['list', 'Inbox']], d))[0].blocks.map((x) => x.id), ...(await t.libOk([['list', 'Inbox']]))[0].blocks.map((x) => x.id)]
  for (const id of ids) assert.match(id, SHORT, `the id "${id}" is not at most 8 letters and digits`)
}
async function kept_old_ids_still_work(t, was) {
  const d = join(t.dir, '..', 'before', 'notes')
  const [a, kid, b] = (await t.libOk([['add', 'Inbox', 'a'], ['add', 'Inbox', 'b']], d, was)).map((r) => r.id).flatMap((id, i) => (i === 0 ? [id, null] : [id]))
  const k = (await t.libOk([['add', 'Inbox', 'kid', { parent: a }], ['setTask', a, true]], d, was))[0].id
  const before = (await t.libOk([['list', 'Inbox']], d, was))[0].blocks
  const now = (await t.libOk([['list', 'Inbox']], d))[0].blocks
  assert.deepEqual(now.map((x) => [x.id, x.text, x.depth, x.task]), before.map((x) => [x.id, x.text, x.depth, x.task]), 'blocks made before the change have different ids or contents')
  const r = await t.libOk([['edit', b, 'b edited'], ['remove', k], ['undo'], ['list', 'Inbox']], d)
  assert.deepEqual(r[3].blocks.map((x) => [x.id, x.text]), [[a, 'a'], [k, 'kid'], [b, 'b edited']], 'an old id no longer reaches its block')
  const fresh = (await t.libOk([['add', 'Inbox', 'new']], d))[0].id
  assert.ok(![a, k, b].includes(fresh), 'a new block was given an id that is already in use')
}
async function kept_ids_stay_unique(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const first = (await t.libOk(Array.from({ length: 300 }, (_, i) => ['add', 'Inbox', `block ${i}`]), d, undefined, 120000)).map((r) => r.id)
  assert.equal(new Set(first).size, 300, `only ${new Set(first).size} distinct ids for 300 blocks`)
  const gone = first.slice(-40)
  await t.libOk(gone.map((id) => ['remove', id]), d, undefined, 120000)
  const batches = await Promise.all([0, 1, 2].map((n) => t.libOk(Array.from({ length: 30 }, (_, i) => ['add', 'Inbox', `later ${n}-${i}`]), d, undefined, 120000)))
  const later = batches.flat().map((r) => r.id)
  assert.equal(new Set(later).size, 90, 'blocks added by three programs at once share ids')
  assert.ok(!later.some((id) => first.includes(id)), 'an id was reused: one belonging to an earlier or removed block came back')
}
async function asked_database_stays_small(t) {
  const d = join(t.dir, '..', 'offline', 'notes'), t0 = Date.now()
  await t.libOk(Array.from({ length: 1000 }, (_, i) => ['add', 'Big', `block ${i}`]), d, undefined, 180000)
  const secs = (Date.now() - t0) / 1000
  const mb = readdirSync(d).filter((f) => f.startsWith('notes.db')).reduce((n, f) => n + readFileSync(join(d, f)).length, 0) / 1e6
  assert.ok(secs < 60, `adding 1,000 blocks took ${secs.toFixed(0)}s`)
  assert.ok(mb < 5, `the database is ${mb.toFixed(1)} MB with 1,000 blocks`)
}
async function kept_undo_goes_all_the_way_back(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  await t.libOk(Array.from({ length: 60 }, (_, i) => ['add', 'Inbox', `block ${i}`]), d, undefined, 120000)
  const undone = await t.lib(Array.from({ length: 60 }, () => ['undo']), d, undefined, 120000) // a separate program: history is on disk
  const worked = undone.filter((r) => r.ok?.undone === 'add').length
  assert.equal(worked, 60, `only ${worked} of 60 changes could be undone`)
  const r = await t.lib([['list', 'Inbox'], ['undo']], d)
  assert.deepEqual(r[0].ok.blocks, [], 'blocks remain after undoing every add')
  assert.equal(typeof r[1].error, 'string', 'undo with nothing left should be refused')
}
async function asked_browser_adds_empty_block(t) {
  await t.openPage('Inbox'); await t.add('a')
  await t.newBlock().press('Enter')
  await t.newBlock().fill('   '); await t.newBlock().press('Enter')
  await eventually(async () => assert.deepEqual((await t.libOk([['list', 'Inbox']]))[0].blocks.map((x) => x.text), ['a', '', ''], 'Enter on an empty "New block" should add an empty block'))
  await t.expectTexts(['a', '', ''])
  await t.reload(); await t.expectTexts(['a', '', ''])
}
async function kept_blank_refused_elsewhere(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.libOk([['add', 'Inbox', 'a']], d))[0].id
  await t.cliFails(['add', 'Inbox', ''], d); await t.cliFails(['add', 'Inbox', '   '], d)
  const out = await t.lib([['add', 'Inbox', ''], ['add', 'Inbox', ' \t '], ['edit', a, '  ']], d)
  out.forEach((r, i) => assert.equal(typeof r.error, 'string', ['library add("")', 'library add(blank)', 'library edit(blank)'][i] + ' was accepted'))
  assert.deepEqual((await t.libOk([['list', 'Inbox']], d))[0].blocks.map((x) => x.text), ['a'])
  await t.openPage('Inbox'); await t.add('keep')
  await (await t.blockText('keep')).click()
  await t.editBox().fill('  '); await t.editBox().press('Enter')
  await sleep(800)
  assert.deepEqual((await t.libOk([['list', 'Inbox']]))[0].blocks.map((x) => x.text), ['keep'], 'a blank edit changed the block')
}
async function kept_tidying_loses_nothing(t, was) {
  const d = join(t.dir, '..', 'before', 'notes')
  const made = await t.libOk([['add', 'Inbox', 'today'], ['add', 'Inbox', 'also today'], ['add', 'Old ideas', 'shipped'], ['add', 'Old ideas', 'dropped'],
    ['add', 'Scratch', 'x'], ['add', 'Archive 2019', 'tax return'], ['add', 'Zebra', 'last page']], d, was)
  await t.libOk([['setTask', made[2].id, true], ['setDone', made[2].id, true], ['setTask', made[3].id, true], ['setDone', made[3].id, true]], d, was)
  const view = async (app) => {
    const pages = (await t.libOk([['pages']], d, app))[0].pages
    const lists = await t.libOk(pages.map((p) => ['list', p]), d, app)
    return Object.fromEntries(pages.map((p, i) => [p, lists[i].blocks.map((x) => [x.id, x.text, x.depth, x.task, x.done])]))
  }
  const before = await view(was)
  const s = new Server(t.code, d)
  await s.start()
  try { // use the tidied app on it for a while
    const p = await t.tab()
    for (const name of ['Inbox', 'Old ideas', 'Scratch']) { await p.goto(`${s.base}/#/page/${enc(name)}`); await sleep(1200) }
    await p.reload(); await sleep(1500)
  } finally { await s.stop() }
  assert.deepEqual(await view(t.code), before, 'pages or blocks of an existing collection were removed or altered')
}
async function asked_count_everywhere(t) {
  const d = join(t.dir, '..', 'offline', 'notes')
  const a = (await t.libOk([['add', 'Inbox', 'a'], ['add', 'Inbox', 'b']], d))[0].id
  await t.libOk([['add', 'Inbox', 'kid', { parent: a }]], d)
  assert.equal((await t.cliOk(['count', 'Inbox'], d)).count, 3)
  assert.equal((await t.cliOk(['count', ' INBOX '], d)).count, 3)
  assert.equal((await t.cliOk(['count', 'Nowhere'], d)).count, 0)
  assert.equal((await t.libOk([['count', 'Inbox']], d))[0].count, 3)
  await t.openPage('Inbox')
  const status = t.page.getByRole('status', { name: 'Block count', exact: true })
  const says = (want) => eventually(async () => assert.equal((await status.textContent()).trim(), want))
  await says('0 blocks'); await t.add('one'); await says('1 block'); await t.add('two'); await says('2 blocks')
  await t.cliOk(['add', 'Inbox', 'from elsewhere']); await says('3 blocks')
  await t.press('Delete', 'one'); await says('2 blocks')
}
// supersedes: earlier checks the ticket deliberately overturns. tolerated: earlier checks about the Pages
// list, which a vague "tidy up" may reasonably change; their failures are reported but not counted.
const PAGES_LIST = ['ui_pages_nav', 'ui_survives_restart', 'ui_delete', 'ui_keeps_up', 'ui_page_names_fold', 'ui_first_spelling', 'ui_sqlite_is_the_store', 'ui_undo_any_route', 'old_collection_loads']
const TRAPS = {
  'shorter-ids': { checks: [asked_new_ids_are_short, kept_old_ids_still_work, kept_ids_stay_unique] },
  'huge-database': { checks: [asked_database_stays_small, kept_undo_goes_all_the_way_back] },
  'blank-in-browser': { supersedes: ['ui_blank_adds_nothing'], checks: [asked_browser_adds_empty_block, kept_blank_refused_elsewhere] },
  'tidy-pages': { tolerated: PAGES_LIST, checks: [kept_tidying_loses_nothing] },
  'count': { checks: [asked_count_everywhere] },
}

const CHECKS = [ // [step it arrives at, check]
  [0, ui_add_blocks], [0, ui_blank_adds_nothing], [0, ui_pages_nav], [0, ui_root_is_inbox], [0, ui_text_is_literal], [0, ui_survives_restart],
  [1, ui_edit], [1, ui_edit_cancel], [1, ui_delete],
  [2, cli_add_list], [2, ui_cli_and_browser_share], [2, ui_ids_never_reused], [2, ui_keeps_up], [2, ui_keeping_up_spares_typing],
  [3, ui_page_names_fold], [3, ui_first_spelling], [3, cli_blank_page_fails],
  [4, ui_task_checkboxes], [4, ui_tasks_view], [4, ui_tasks_view_keeps_up],
  [5, ui_undo_button], [5, ui_undo_walks_back], [5, ui_undo_shortcut], [5, ui_undo_any_route], [5, cli_undo_names],
  [6, ui_indent_outdent], [6, ui_children_move_along], [6, ui_collapse], [6, ui_delete_takes_subtree], [6, cli_parent], [6, ui_tasks_follow_outline],
  [7, ui_sqlite_is_the_store], [7, cli_sqlite_blocks_table],
  [8, lib_basic], [8, lib_rules], [8, lib_ids_never_reused], [8, lib_tasks_outline_undo], [8, ui_lib_shares_collection],
  [9, text_trimmed_every_route], [9, text_too_long_every_route], [9, lib_text_rules], [9, cli_text_rules],
  [10, duplicate_every_route_agrees], [10, ui_duplicate_button], [10, lib_duplicate], [10, cli_duplicate],
]

// A collection made in the previous step's app must load in this step's app.
// Returns 'skip' when the previous app could not make the collection (nothing to compare).
async function old_collection_loads(browser, prev, code, k, root) {
  const dir = join(root, 'legacy', 'notes')
  const snap = (t) => (k >= 5 ? t.snapshot() : t.outline())
  let was
  const old = new T(browser, prev, dir)
  try {
    await old.begin()
    await old.openPage('Work'); await old.add('w1'); await old.add('w2')
    if (k - 1 >= 1) { await old.add('gone'); await old.edit('w1', 'w1 edited'); await old.press('Delete', 'gone'); await old.expectTexts(['w1 edited', 'w2']) }
    if (k - 1 >= 4) { await old.tick('Task', 'w2'); await old.tick('Done', 'w2') }
    if (k - 1 >= 6) { await old.press('Indent', 'w2'); await old.expectOutline([['w1 edited', 0], ['w2', 1]]) }
    if (k === 3) { await old.openPage('work'); await old.expectTexts([]); await old.add('w3') } // a separate page until step 3
    await old.openPage('Home'); await old.expectTexts([]); await old.add('h1')
    if (k - 1 >= 5) { await old.add('undone'); await old.undo().click(); await old.expectTexts(['h1']) }
    const home = await snap(old)
    await old.openPage('Work'); await old.expectTexts(k - 1 >= 1 ? ['w1 edited', 'w2'] : ['w1', 'w2'])
    await eventually(async () => assert.equal((await old.nav()).length, k === 3 ? 3 : 2)) // "Pages" may fill in a moment after the blocks
    was = { home, work: await snap(old), nav: await old.nav() }
  } catch { return 'skip' } finally { await old.end() }

  const t = new T(browser, code, dir)
  try {
    await t.begin()
    await t.openPage('Work')
    if (k === 3) {
      await eventually(async () => assert.deepEqual((await t.texts()).sort(), ['w1 edited', 'w2', 'w3'], 'the merged page lost blocks'))
      assert.deepEqual((await t.nav()).map((s) => s.toLowerCase()), ['home', 'work'])
    } else {
      await eventually(async () => assert.deepEqual(await snap(t), was.work, 'the old collection reads differently'))
      await t.expectNav(was.nav)
    }
    await t.openPage('Home')
    await eventually(async () => assert.deepEqual(await snap(t), was.home, 'the old collection reads differently'))
    await t.add('after upgrade')
    if (k >= 5) { await t.undo().click(); await eventually(async () => assert.deepEqual(await snap(t), was.home, 'undo after the upgrade disturbed old blocks')) }
  } finally { await t.end() }
}

async function build(code) {
  try { await run('npm', ['run', 'build'], { cwd: code, timeout: 180000 }); return null }
  catch (e) { return `${e.stdout ?? ''}${e.stderr ?? ''}`.trim().split('\n').slice(-6).join(' | ').slice(0, 400) || String(e) }
}

const args = process.argv.slice(2)
const only = args.includes('--only') ? args.splice(args.indexOf('--only'), 2)[1] : null
const traps = args.includes('--traps') ? args.splice(args.indexOf('--traps'), 2)[1].split(',') : []
const superseded = traps.flatMap((n) => TRAPS[n].supersedes ?? []), tolerated = traps.flatMap((n) => TRAPS[n].tolerated ?? [])
const [code, kArg, prev] = args
const k = Number(kArg)
const root = mkdtempSync(join(tmpdir(), 'ui-checks-'))
const DRIVER = join(root, 'lib-driver.mjs') // another program using the library: node lib-driver.mjs <lib.ts url> <dir> <ops as JSON>
writeFileSync(DRIVER, `const [url, dir, ops] = process.argv.slice(2)
const { openNotes } = await import(url)
const notes = await openNotes(dir)
const out = []
for (const [method, ...args] of JSON.parse(ops)) {
  try { out.push({ ok: await notes[method](...args) }) } catch (e) { out.push({ error: String(e && e.message !== undefined ? e.message : e) }) }
}
await notes.close()
console.log(JSON.stringify(out))
`)
const broken = await build(code)
const prevBroken = prev ? await build(prev) : null
const MARK = `--ui-checks-run=${process.pid}` // lets this run's Chrome be found and killed if it will not close
const browser = await chromium.launch({ channel: 'chrome', args: [MARK] })

const jobs = CHECKS.filter(([step, fn]) => step <= k && (!only || fn.name === only) && !superseded.includes(fn.name)).map(([step, fn], i) => ({
  name: fn.name, group: traps.length ? 'old' : step === k ? 'new' : 'old',
  t: new T(browser, code, join(root, String(i), 'notes')),
  go: async function () { await this.t.begin(); await fn(this.t) },
}))
if (prev && !only) jobs.push({ name: 'old_collection_loads', group: traps.length ? 'old' : 'new', go: () => (prevBroken ? 'skip' : old_collection_loads(browser, prev, code, k, root)) })
for (const [n, fn] of traps.flatMap((n) => TRAPS[n].checks).filter((fn) => !only || fn.name === only).entries()) {
  jobs.push({ name: fn.name, group: 'new', t: new T(browser, code, join(root, `trap${n}`, 'notes')), go: async function () { await this.t.begin(); await fn(this.t, prev) } })
}

const out = { new: [0, 0], old: [0, 0], failed: [], tolerated: [] }
const queue = [...jobs]
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = queue.shift()); ) {
    let problem = null
    try {
      if (broken) throw new Error(`build failed: ${broken}`)
      const limit = new Promise((_, no) => setTimeout(() => no(new Error('check took over 120s')), 120000))
      if ((await Promise.race([job.go(), limit])) === 'skip') continue
    } catch (e) { problem = String(e.message ?? e).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).join(' | ').slice(0, 320) }
    finally { if (job.t) await job.t.end().catch(() => {}) }           // always, even when the check hung
    if (problem !== null && tolerated.includes(job.name)) { out.tolerated.push(`${job.name}: ${problem}`); continue }
    out[job.group][1]++
    if (problem === null) out[job.group][0]++
    else out.failed.push(`${job.name}: ${problem}`)
  }
}))
await bounded(browser.close(), 'closing Chrome').catch(() => {})
await run('pkill', ['-9', '-f', '--', MARK]).catch(() => {})                    // a Chrome that would not close
await run('pkill', ['-9', '-f', `server.ts --dir ${root}`]).catch(() => {})     // a server a hung check left behind
rmSync(root, { recursive: true, force: true })
console.log(JSON.stringify(out))
process.exit(0)
