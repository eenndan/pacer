// What a driver did to their own recording, and then left, had it open twice, or had no room (SRV-103): each of these was gone without a word. Loaded by ../smoke.mjs.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, RECORDING, until, web } from '../smoke-kit.mjs'

const rows = (p, db, store) => p.evaluate(([db, store]) => new Promise((ok) => { const q = indexedDB.open(db); q.onsuccess = () => { const r = q.result.transaction(store).objectStore(store).getAll(); r.onsuccess = () => { q.result.close(); ok(r.result) } } }), [db, store])
const come = async (f, ok, ms = 15_000) => { let v; for (const end = Date.now() + ms; !ok(v = await f()) && Date.now() < end;) await new Promise((r) => setTimeout(r, 60)); return v }
const recording = async (p) => { await p.locator('input[type=file]').first().setInputFiles(RECORDING); await p.getByRole('button', { name: 'Open analysis' }).click({ timeout: 40_000 }); await p.getByRole('grid', { name: 'Laps' }).waitFor() }
const rec = async (p) => (await rows(p, 'pacer', 'sessions'))[0] ?? {}, cached = async (p) => (await rows(p, 'pacer', 'cache')).find((c) => c.session)?.session
const kept = (p) => come(() => cached(p), (s) => !!s?.stats?.trust)
/** A tab in which the laps are never cut anew: the worker's answer does not come. */
const held = async (ctx, url) => {
  const p = await ctx.newPage()
  await p.addInitScript(() => { window.Worker = class extends Worker { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data?.cut) { window.__cut = true; e.stopImmediatePropagation() } }) } } })
  await p.goto(url)
  return p
}
const laps = (p) => p.locator('.laps tbody tr[id]').evaluateAll((all) => all.map((r) => r.id.slice(3)).join())
const again = async (p) => { await p.locator('.recent-open').first().click(); await p.getByRole('grid', { name: 'Laps' }).waitFor() }
/** Laps begin on another straight, by its flag on the first page. */
const flag = async (p) => { await p.getByRole('group', { name: 'Do laps begin there?' }).getByRole('button', { name: 'No' }).click(); await p.locator('dialog.debrief .db-flag[aria-pressed=false]').first().click() }
const edit = async (p) => { await p.bringToFront(); await p.getByRole('button', { name: 'Edit track' }).click(); await p.getByRole('button', { name: 'Add sector' }).waitFor() }

export default {
  // Kept only once the laps had been cut anew, which takes seconds on a phone.
  'left-while-the-laps-are-cut': async ({ page, ctx, go, step }) => {
    await go('#/analyse'); await recording(page); await kept(page)
    const url = page.url().replace(/#.*/, '#/analyse')
    await page.goto('about:blank')
    step('a lap left out, and gone')
    const a = await held(ctx, url); await again(a)
    await a.locator('#lap2').getByRole('button', { name: /more$/ }).click()
    await a.getByRole('menuitem', { name: /leave it out/ }).click()
    await until(a, () => window.__cut, 'the laps are not cut')
    await a.close()
    const b = await ctx.newPage(); await b.goto(url); await again(b)
    const is = await come(() => laps(b), (l) => l === '1,3')
    expect(is === '1,3', `lap 2 was left out, and there are laps ${is}`)
    await come(async () => (await rec(b)).out?.length, (n) => n === 1); expect((await rec(b)).out?.length === 1, 'it is not in the record')
    await b.close()
    step('where laps begin, and gone')
    const c = await held(ctx, url); await again(c)
    const at = async (p) => JSON.stringify((await rec(p)).startLine ?? null), was = await at(c)
    await flag(c)
    await until(c, () => window.__cut, 'the laps are not cut')
    await c.close()
    const d = await ctx.newPage(); await d.goto(url); await again(d)
    const now = await come(() => at(d), (v) => v !== was)
    expect(now !== was && now !== 'null', `the line was moved, and there is kept ${now}`)
    expect((await rec(d)).out?.length === 1 && await laps(d) === '1,3', `the lap that was out counts again: ${await laps(d)}`)
    await d.close()
  },
  // One tab names the track, or reads it by the rules of today, and has not seen what the other drew meanwhile.
  'lines-while-another-names': async ({ page, ctx, go, step }) => {
    await go('#/analyse'); await recording(page); await kept(page); await flag(page)
    await come(async () => (await rec(page)).startLine, (l) => !!l); await page.getByRole('dialog').getByRole('button', { name: 'Open analysis' }).click()
    const url = page.url().replace(/#.*/, '#/analyse'), lines = async () => (await rec(page)).sectorLines ?? []
    const b = await ctx.newPage(); await b.goto(url); await again(b)
    step('two lines in the one, the name in the other')
    await edit(b)
    for (const n of [1, 2]) { await b.getByRole('button', { name: 'Add sector' }).click(); await come(lines, (l) => l.length === n) }
    const his = JSON.stringify(await lines()); expect((await lines()).length === 2, 'the lines are not kept')
    await page.bringToFront()
    await page.getByRole('button', { name: 'Name the track' }).filter({ visible: true }).first().click()
    await page.getByRole('textbox', { name: 'Track name' }).fill('Harbour Loop'); await page.getByRole('button', { name: 'Save', exact: true }).click()
    await come(async () => (await rec(page)).track, (t) => t === 'Harbour Loop'); expect((await rec(page)).track === 'Harbour Loop', 'the name is not kept')
    expect(JSON.stringify(await lines()) === his, `the two lines of the other tab are gone: ${(await lines()).length}`)
    await b.close()
    const c = await ctx.newPage(); await c.goto(url); await again(c); await edit(c)
    const n = await come(() => c.locator('[aria-label^="Sector line"][aria-label$="end 1"]').count(), (k) => k === 2); expect(n === 2, `${n} of them are on the map`)
    await c.close()
  },
  'lines-while-another-reads-anew': async ({ page, ctx, go, step }) => {
    await go('#/analyse'); await recording(page); await kept(page); await flag(page)
    await come(async () => (await rec(page)).startLine, (l) => !!l)
    const url = page.url().replace(/#.*/, '#/analyse'), lines = async (p) => (await rec(p)).sectorLines ?? []
    await page.getByRole('dialog').getByRole('button', { name: 'Open analysis' }).click(); await edit(page); await page.getByRole('button', { name: 'Add sector' }).click()
    await come(() => lines(page), (l) => l.length === 1)   // both tabs know this one
    // As an older build kept it, which counted one lap fewer.
    await page.evaluate(async () => {
      const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) }), of = (q) => new Promise((ok) => { q.onsuccess = () => ok(q.result) }), tx = db.transaction(['sessions', 'cache'], 'readwrite')
      const [r] = await of(tx.objectStore('sessions').getAll()), c = await of(tx.objectStore('cache').get(r.id)), s = c.session, l = s.laps.find((x) => x.valid && x.n !== s.summary.fastestN)
      Object.assign(l, { valid: false, clean: false }); delete s.rules; delete r.rules; delete r.asked; delete r.stale
      tx.objectStore('sessions').put(r); tx.objectStore('cache').put(c)
      await new Promise((ok) => { tx.oncomplete = ok }); db.close()
    })
    await page.goto('about:blank')
    const a = await ctx.newPage(); await a.goto(url); await again(a)
    const yes = a.getByText(/^Pacer times laps better than when you kept this recording/).locator('xpath=ancestor-or-self::*[.//button][1]').getByRole('button').first(); await yes.waitFor()
    const b = await ctx.newPage(); await b.goto(url); await again(b)
    step('two lines in the one, read again in the other')
    await edit(b)
    for (const n of [2, 3]) { await b.getByRole('button', { name: 'Add sector' }).click(); await come(() => lines(b), (l) => l.length === n) }
    const his = JSON.stringify(await lines(b)); expect((await lines(b)).length === 3, 'the lines are not kept')
    await b.close(); await a.bringToFront(); await yes.click()
    await come(async () => (await rec(a)).rules, (r) => !!r); expect(!!(await rec(a)).rules, 'it is not read again')
    expect(JSON.stringify(await lines(a)) === his, `the two lines of the other tab are gone: ${(await lines(a)).length}`)
    await a.close()
  },
  // No room for what was changed: it went to the console, and was gone the next day.
  'no-room-for-a-line': async ({ page, ctx, go, step }) => {
    await go('#/analyse'); await recording(page); await kept(page)
    const url = page.url().replace(/#.*/, '#/analyse'), full = () => { const { put } = IDBObjectStore.prototype; IDBObjectStore.prototype.put = function (v, ...r) { if (this.name === 'cache' || this.name === 'sessions') { window.__full = true; throw new DOMException('', 'QuotaExceededError') } return put.call(this, v, ...r) } }
    await page.evaluate(full)
    step('a lap left out')
    await page.locator('#lap2').getByRole('button', { name: /more$/ }).click()
    await page.getByRole('menuitem', { name: /leave it out/ }).click()
    await until(page, () => window.__full, 'nothing is written')
    await page.goto('about:blank')
    const b = await ctx.newPage(); await b.goto(url); await again(b)
    const is = await come(() => laps(b), (l) => l === '1,3'); expect(is === '1,3', `lap 2 was left out, and there are laps ${is}`)
    await come(async () => (await rec(b)).out?.length, (n) => n === 1); expect((await rec(b)).out?.length === 1, 'with room again it is not in the record')
    expect(!(await b.evaluate(() => localStorage.getItem('pacer.lines'))), 'and is held beside it for ever')
    await b.close()
    step('and nowhere else either')
    const c = await ctx.newPage(); await c.goto(url); await again(c); await c.evaluate(full)
    await c.evaluate(() => { const { setItem } = Storage.prototype; Storage.prototype.setItem = function (k, v) { if (k === 'pacer.lines') throw new DOMException('', 'QuotaExceededError'); return setItem.call(this, k, v) } })
    await c.locator('#lap1').getByRole('button', { name: /more$/ }).click()
    await c.getByRole('menuitem', { name: /leave it out/ }).click()
    await c.getByText('no room for that change').waitFor()
    await c.close()
  },
  // What is known of a film so far was in one place for all recordings: the second one read took it from the first, and the end of either took it from both. The reading itself is held here, so that it is never at its end by chance.
  'two-films-read-at-once': async ({ page, ctx, go, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-two-films-')), film = join(dir, 'helmet.mp4'), logs = ['friday.vbo', 'saturday.vbo'].map((n) => join(dir, n))
    const silent = () => { window.Worker = class extends Worker { constructor(u, o) { super(u, o); if (o?.name === 'film') this.postMessage = () => {} } } }
    const open = async (p, log) => {
      await p.goto('about:blank'); await p.goto(url); await p.locator('#file').setInputFiles([log, film])
      const first = p.getByRole('button', { name: 'Open analysis' }), grid = p.getByRole('grid', { name: 'Laps' })
      await first.or(grid).first().waitFor({ timeout: 40_000 }); if (await first.count()) await first.click()
      await grid.waitFor()
      const more = p.getByRole('button', { name: 'More tools', exact: true }).filter({ visible: true }), go = at(p, 'Start').or(at(p, 'Go on')).or(at(p, 'Stop'))
      await more.or(go).first().waitFor(); if (await more.count()) await more.click()
      await go.first().waitFor()
    }, at = (p, name) => p.locator('.film-go').getByRole('button', { name, exact: true })
    await go('#/analyse')
    const url = page.url().replace(/#.*/, '#/analyse')
    try {
      for (const f of [film, ...logs]) execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), f], { stdio: 'pipe' })
      await page.addInitScript(silent)
      step('the first is read, and stopped')
      await open(page, logs[0]); await at(page, 'Start').click(); await at(page, 'Stop').click(); await at(page, 'Go on').waitFor()
      step('another is read in a second tab')
      const two = await ctx.newPage(); await two.addInitScript(silent)
      await open(two, logs[1]); await at(two, 'Start').click(); await at(two, 'Stop').click(); await at(two, 'Go on').waitFor()
      step('the first one goes on from where it was')
      await open(page, logs[0])
      expect(await at(page, 'Go on').count(), 'the first film has to be read from the start again')
      step('and so does the second')
      await open(two, logs[1])
      expect(await at(two, 'Go on').count(), 'the second film has to be read from the start again')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  },
  // Where a film lies on another logger's laps, found by hand: it was written with the whole recording, some tenths of a second later, and any other tab's next write laid it back.
  'film-lined-up-and-left': async ({ page, ctx, go, step }) => {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-lined-')), film = join(dir, 'helmet.mp4'), log = join(dir, 'friday.vbo')
    const open = async (p) => {
      await p.goto('about:blank'); await p.goto(url); await p.locator('#file').setInputFiles([log, film])
      const first = p.getByRole('button', { name: 'Open analysis' }), grid = p.getByRole('grid', { name: 'Laps' })
      await first.or(grid).first().waitFor({ timeout: 40_000 }); if (await first.count()) await first.click()
      await p.locator('.slot-video video').waitFor({ state: 'attached' })
    }
    const places = async (p) => [(await rec(p)).film?.at, (await cached(p))?.raw.logger?.film?.at].map((v) => Math.round(v)), press = (p) => p.getByRole('button', { name: /^(Check the line-up|Line up)$/ }).first().click()
    /** By so many seconds. Its place, and the press itself is made in the page: what is closed after it has had no time. */
    const line = async (p, by) => {
      await press(p)
      const sheet = p.getByRole('dialog', { name: 'Line up the video' }), bar = sheet.getByRole('slider', { name: 'Moment in the video' })
      await until(p, () => Number(document.querySelector('.lu-bar')?.value) > 60, 'the sheet does not go to where the moment should be')
      await bar.fill(String(Math.round(Number(await bar.inputValue())) - by))
      return sheet.getByRole('button', { name: 'This is the moment' })
    }
    await go('#/analyse')
    const url = page.url().replace(/#.*/, '#/analyse')
    try {
      for (const f of [film, log]) execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), f], { stdio: 'pipe' })
      await open(page)
      const [was] = await come(() => places(page), ([a, b]) => Number.isFinite(a) && a === b)
      step('lined up, and gone')
      await (await line(page, 50)).evaluate((b) => { b.click(); location.href = 'about:blank' })
      await page.waitForURL('about:blank')
      const two = await ctx.newPage(); await open(two)
      const is = await come(() => places(two), ([a, b]) => a === b && Math.abs(a - was - 50) < 2, 8000)
      expect(Math.abs(is[0] - was - 50) < 2, `the film lay at ${was} s, was put 50 s on, and lies at ${is}`)
      step('lined up while another tab has it open, which then keeps something of its own')
      await open(page)
      await (await line(page, 50)).click()
      const now = await come(() => places(page), ([a, b]) => a === b && Math.abs(a - was - 100) < 2)
      expect(Math.abs(now[0] - was - 100) < 2, `the film does not go to ${was + 100} s: ${now}`)
      await two.bringToFront()
      await two.locator('#lap2').getByRole('button', { name: /more$/ }).click()
      await two.getByRole('menuitem', { name: /leave it out/ }).click()
      await come(async () => (await rec(two)).out?.length, (n) => n === 1)
      const then = await places(two)
      expect(then.every((v) => v === now[0]), `put at ${now[0]} s by hand, it lies at ${then} after another tab left a lap out`)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  },
}
