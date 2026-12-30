// What a person writes, draws or sets, against a slow read, a second tab and a page that goes in the same moment (SRV-97.39, docs/walks/2026-12-30-kept.md). Loaded by ../smoke.mjs, which says how to run them.

import { expect, RECORDING, until } from '../smoke-kit.mjs'

const rows = (p, db, store) => p.evaluate(([db, store]) => new Promise((ok) => { const q = indexedDB.open(db); q.onsuccess = () => { const r = q.result.transaction(store).objectStore(store).getAll(); r.onsuccess = () => { q.result.close(); ok(r.result) } } }), [db, store])
const words = async (p) => (await rows(p, 'pacer-community', 'records')).filter((r) => r.c === 'session-cards').flatMap((r) => r.v.corners.map((c) => c.words)).join(' | ')
/** Its value, once `ok` says so of it; else what it was at last. */
const come = async (f, ok, ms = 8000) => { let v; for (const end = Date.now() + ms; Date.now() < end;) { v = await f(); if (ok(v)) break; await new Promise((go) => setTimeout(go, 100)) } return v }
const recording = async (p) => {
  await p.locator('input[type=file]').first().setInputFiles(RECORDING)
  // The first page of a recording lies over it the first time.
  await until(p, () => document.querySelector('dialog.debrief[open]') || document.querySelector('.laps tbody tr'), 'no laps', undefined, 40_000)
  await p.waitForTimeout(600)   // nothing is to come: where it is known already there is no first page
  const x = p.locator('dialog.debrief[open]').getByRole('button', { name: 'Close' }); if (await x.count()) await x.first().click()
  await p.getByRole('grid', { name: 'Laps' }).waitFor()
}
const kept = async (p) => { await p.getByRole('group', { name: 'Do laps begin there?' }).getByRole('button', { name: 'Yes' }).click(); await p.getByRole('textbox', { name: 'Track name' }).fill('Harbour Loop'); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor() }
const note = async (p, text) => {
  if (!(await p.locator('button.note-next').count())) await p.getByRole('tab', { name: 'Coaching' }).click()
  await p.locator('button.note-next').first().click()
  const box = p.getByRole('dialog').filter({ hasText: 'Note for next time' }), f = box.getByRole('textbox')
  await f.fill(text)
  await box.getByRole('button', { name: 'Keep it for next time' }).click()
  return box
}
/** What is kept of the cards is read 2.5 s late, as in a slow browser. */
const slow = () => { const all = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function (...a) { const r = all.apply(this, a); if (this.name !== 'records' || !window.__slow) return r; return { get result() { return r.result }, get error() { return r.error }, set onsuccess(f) { r.onsuccess = () => setTimeout(f, 2500) }, set onerror(f) { r.onerror = f } } } }

export default {
  'a-note-over-an-older-one': async ({ page, go }) => {
    await page.addInitScript(slow)
    await go('#/analyse'); await recording(page); await kept(page)
    await (await note(page, 'Brake at the board')).waitFor({ state: 'detached' })
    expect(await words(page) === 'Brake at the board', `kept: ${await words(page)}`)
    await page.evaluate(() => { window.__slow = true })
    const box = await note(page, 'Wait for the kart')
    await box.getByRole('alert').getByText('“Brake at the board”').waitFor({ timeout: 15_000 }).catch(async () => { throw new Error(`the note there was is gone without a word: ${await words(page)}`) })
    expect(await words(page) === 'Brake at the board', `written over before it was said: ${await words(page)}`)
    await box.getByRole('button', { name: 'Keep it for next time' }).click()
    await box.waitFor({ state: 'detached', timeout: 15_000 })
    expect(await words(page) === 'Wait for the kart', `not put in its place: ${await words(page)}`)
  },
  'a-card-in-two-tabs': async ({ page, ctx, go, step }) => {
    await go('#/analyse'); await recording(page); await kept(page)
    await (await note(page, 'Start')).waitFor({ state: 'detached' })
    const open = async () => { const p = await ctx.newPage(); await p.goto(page.url().replace(/#.*/, '#/card')); await field(p).waitFor(); return p }, field = (p) => p.getByRole('textbox', { name: /in your own words/ }).first()
    step('written in the other tab')
    const a = await open(), b = await open()
    await field(a).fill('From the first')
    const seen = await come(() => field(b).inputValue(), (v) => v === 'From the first')
    await field(b).press('End'); await field(b).pressSequentially(', and the second')
    const both = await come(() => words(page), (v) => v === 'From the first, and the second')
    expect(both === 'From the first, and the second', `the other tab showed "${seen}", and there is kept: ${both}`)
    await b.close()
    step('left for elsewhere in the same moment, and the tab closed')
    await a.evaluate(() => { const f = document.querySelector('.nc-words'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(f, 'In the last moment'); f.dispatchEvent(new Event('input', { bubbles: true })); location.href = 'about:blank' })
    await a.waitForURL('about:blank'); await a.close()
    const c = await open(), was = await come(() => field(c).inputValue(), (v) => v === 'In the last moment'), is = await come(() => words(page), (v) => v === 'In the last moment')
    expect(was === is && is === 'In the last moment', `the card shows "${was}", and there is kept: ${is}`)
  },
  'lines-in-the-last-moment': async ({ page, ctx, go, step }) => {
    const lines = async () => (await rows(page, 'pacer', 'sessions'))[0].sectorLines ?? [], edit = async (p) => { await p.bringToFront(); if (!(await p.getByRole('button', { name: 'Add sector' }).count())) await p.getByRole('button', { name: 'Edit track' }).click(); await p.getByRole('button', { name: 'Add sector' }).waitFor() }
    await go('#/analyse'); await recording(page); await kept(page)
    const open = async () => { const p = await ctx.newPage(); await p.goto(page.url().replace(/#.*/, '#/analyse')); await recording(p); return p }
    step('the tab closed')
    const a = await open(); await edit(a); // In the very moment it stands there: within a tenth of a second it was gone.
    await a.evaluate(() => { const o = new MutationObserver(() => { if (document.querySelector('[aria-label="Sector line 1, end 1"]')) { o.disconnect(); location.href = 'about:blank' } }); o.observe(document.body, { subtree: true, childList: true }) })
    await a.getByRole('button', { name: 'Add sector' }).click(); await a.waitForURL('about:blank'); await a.close()
    // Into the record when it is opened again.
    const b = await open()
    expect((await come(lines, (l) => l.length === 1)).length === 1, `${(await lines()).length} sector lines are kept of one`)
    await edit(b); expect(await b.getByRole('button', { name: 'Sector line 1, end 1' }).count() === 1, 'the line is in the record, and not on the map')
    step('two tabs')
    const c = await open()
    await edit(b); await b.getByRole('button', { name: 'Add sector' }).click()
    await come(lines, (l) => l.length === 2); await b.getByRole('button', { name: 'Add sector' }).click()   // two more: the next one alone is placed alike in both tabs
    const his = JSON.stringify(await come(lines, (l) => l.length === 3)); expect(JSON.parse(his).length === 3, `the first tab's are not kept: ${his}`)
    await edit(c); await c.getByRole('button', { name: 'Add sector' }).click()
    await c.getByText('changed in another tab meanwhile').waitFor().catch(async () => { throw new Error('the lines of the other tab are gone without a word') })
    expect(JSON.stringify(await lines()) === his, 'and written over all the same')
    await c.getByRole('button', { name: 'Keep mine' }).click()
    expect((await come(lines, (l) => l.length === 2)).length === 2, 'mine are not kept when asked for')
  },
  'settings-in-two-tabs': async ({ page, ctx, go }) => {
    await go('#/watch/s20')
    const other = await ctx.newPage(); await other.goto(page.url())
    const press = async (p, what) => { await p.bringToFront(); await p.getByRole('button', { name: 'Playback' }).first().click(); await p.getByRole('dialog').getByRole('button', { name: what }).first().click(); await until(p, () => !!localStorage.getItem('pacer.watch'), 'nothing is kept') }
    await other.getByRole('button', { name: 'Playback' }).first().waitFor()
    await press(page, /^Telemetry/); await press(other, /^Comments as they pass/)
    const is = await come(() => page.evaluate(() => JSON.parse(localStorage.getItem('pacer.watch'))), (v) => v.said === false)
    expect(is.hud === false && is.said === false, `both were switched off, one in each tab: ${JSON.stringify(is)}`)
  },
}
