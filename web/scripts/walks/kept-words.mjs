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
    // Typed before it was read, and pressed after; and written at one corner, with another chosen then that has a note.
    const again = async (first, then) => {
      await page.locator('button.note-next').first().click()
      const box = page.getByRole('dialog').filter({ hasText: 'Note for next time' }), press = () => box.getByRole('button', { name: 'Keep it for next time' }).click()
      await first(box); await box.getByRole('textbox').fill('Something else'); await then(box); await press()
      await box.getByRole('alert').getByText('“Wait for the kart”').waitFor({ timeout: 15_000 }).catch(async () => { throw new Error(`gone without a word: ${await words(page)}`) })
      expect(await words(page) === 'Wait for the kart', `written over: ${await words(page)}`)
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await box.waitFor({ state: 'detached' }).catch(async () => { await page.getByRole('button', { name: /Discard|Leave|Close/ }).last().click(); await box.waitFor({ state: 'detached' }) })
    }
    await again(async () => {}, () => page.waitForTimeout(3500))   // nothing is to come: it is read after 2.5 s
    await page.evaluate(() => { window.__slow = false })
    await again(async (box) => { await box.getByRole('button', { name: 'Corner 2', exact: true }).click() }, async (box) => { await box.getByRole('button', { name: 'Corner 1', exact: true }).click() })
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
    await b.close(); await come(() => field(a).inputValue(), (v) => v === both)
    step('left for elsewhere in the same moment, and the tab closed')
    await a.evaluate(() => { const f = document.querySelector('.nc-words'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(f, 'In the last moment'); f.dispatchEvent(new Event('input', { bubbles: true })); location.href = 'about:blank' })
    await a.waitForURL('about:blank'); await a.close()
    const c = await open(), was = await come(() => field(c).inputValue(), (v) => v === 'In the last moment'), is = await come(() => words(page), (v) => v === 'In the last moment')
    expect(was === is && is === 'In the last moment', `the card shows "${was}", and there is kept: ${is}`)
  },
  // The second tab keeps its recording again when its g-meter comes: with the lines it had read, over those the first had drawn since.
  'lines-while-another-reads': async ({ page, ctx, go, step }) => {
    const row = async () => (await rows(page, 'pacer', 'sessions'))[0], count = async () => (await row()).sectorLines?.length ?? 0, add = (p) => p.getByRole('button', { name: 'Add sector' })
    await go('#/analyse'); await recording(page); await kept(page)
    await page.getByRole('button', { name: 'Edit track' }).click(); await add(page).click()
    expect(await come(count, (n) => n === 1) === 1, 'the first line is not kept')
    step('opened in another tab, whose g-meter is still to come')
    const two = await ctx.newPage(), was = (await row()).savedAt
    await two.addInitScript(() => { window.Worker = class extends Worker { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data?.type !== 'late' || window.__go) return; e.stopImmediatePropagation(); window.__go = () => this.dispatchEvent(new MessageEvent('message', { data: e.data })) }) } } })
    await two.goto(page.url().replace(/#.*/, '#/analyse')); await recording(two)
    await two.waitForFunction(() => window.__go)
    const before = await come(async () => (await row()).savedAt, (v) => v > was)
    await page.bringToFront(); await add(page).click()
    await come(count, (n) => n === 2); await add(page).click()   // two more: the next one alone is placed alike in both tabs
    expect(await come(count, (n) => n === 3) === 3, 'the other lines are not kept')
    step('and it comes')
    await two.bringToFront(); await two.evaluate(() => window.__go())
    await come(async () => (await row()).savedAt, (v) => v > before)
    expect(await count() === 3, `${await count()} lines are left of the three`)
    step('drawn in that one too, it asks')
    await two.getByRole('button', { name: 'Edit track' }).click(); await add(two).click()
    await two.getByText('changed in another tab meanwhile').waitFor()
    expect(await count() === 3, 'written over all the same')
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
    await b.close(); await c.close()
    // As it is opened most: out of what is kept, with no file read.
    const again = async () => { const p = await ctx.newPage(); await p.goto(page.url().replace(/#.*/, '#/analyse')); await p.locator('.recent-open').first().click(); await p.getByRole('grid', { name: 'Laps' }).waitFor(); return p }, map = async (p) => { await edit(p); return (await p.getByRole('button', { name: /^Sector line \d+, end 1$/ }).count()) || p.locator('[aria-label^="Sector line"][aria-label$="end 1"]').count() }
    step('the last moment, and opened from the list')
    const d = await again(); await edit(d)
    await d.evaluate(() => { const o = new MutationObserver(() => { if (document.querySelector('[aria-label="Sector line 3, end 1"]')) { o.disconnect(); location.href = 'about:blank' } }); o.observe(document.body, { subtree: true, childList: true }) })
    await d.getByRole('button', { name: 'Add sector' }).click(); await d.waitForURL('about:blank'); await d.close()
    const e = await again()
    expect(await come(() => map(e), (n) => n === 3) === 3 && (await lines()).length === 3, `${(await lines()).length} are in the record, and ${await map(e)} on the map`)
    step('quick, and each write slow')
    await e.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, ...k) { if (this.name === 'cache') for (const to = performance.now() + 200; performance.now() < to;); return put.call(this, v, ...k) } })
    for (let i = 0; i < 3; i++) await e.getByRole('button', { name: 'Add sector' }).click({ delay: 40 })
    expect((await come(lines, (l) => l.length === 6)).length === 6, `of 6 lines ${(await lines()).length} are kept`)
    expect(!(await e.getByText('changed in another tab').count()), 'another tab is named, and there is one')
    step('the colours of the map, in a tab that stood open')
    const h = await again(); await edit(e); await e.getByRole('button', { name: /Undo/ }).first().click(); await come(lines, (l) => l.length === 5)
    await h.bringToFront(); const off = h.locator('[data-mode="off"]').first(); await off.waitFor({ state: 'attached' }); await off.evaluate((b) => b.click())
    await come(async () => (await rows(page, 'pacer', 'sessions'))[0].lineMode, (v) => /off/i.test(v ?? '')); await h.close()
    const k = await again(); expect(await come(() => map(k), (n) => n === 5) === 5, `of 5 lines ${await map(k)} are on the map after a press on the colours elsewhere`); await k.close()
    await edit(e); await e.getByRole('button', { name: 'Add sector' }).click(); await come(lines, (l) => l.length === 6)
    step('a tab that stood open, and the recording opened once more meanwhile')
    const f = await again(); await edit(f); await f.getByRole('button', { name: 'Add sector' }).click(); await come(lines, (l) => l.length === 7); await f.close(); const g = await again(); await g.waitForTimeout(1500); await g.close()   // nothing is to come: it is written as it is opened
    await edit(e); await e.getByRole('button', { name: /Undo/ }).first().click()
    await e.getByText('changed in another tab meanwhile').waitFor().catch(async () => { throw new Error(`the other tab's lines are gone without a word: ${(await lines()).length} of 7`) })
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
