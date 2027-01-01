// By hand (SRV-48): the laps timed from the film, as a driver does it, on made-up recordings whose truth is known.
//   <pixi python> scripts/make_line_film.py <dir>/good ; ... <dir>/poor --drift 5 --laps 14 ; ... <dir>/dull --dull ; ... <dir>/beside --log --chapters 1 --laps 12
//   node scripts/film-laps.mjs <address of the page> <dir> <folder for pictures>
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const [BASE, dir, shots] = process.argv.slice(2)
if (!shots) { console.error('usage: node scripts/film-laps.mjs <address> <recordings> <folder for pictures>'); process.exit(2) }
let bad = 0
const btnOf = (page, n) => page.getByRole('button', { name: n, exact: true })
/** What few need is behind this (SRV-82), and stays there for this browser once it is pressed. */
const more = (page) => page.getByRole('button', { name: 'More tools', exact: true }).filter({ visible: true }).click({ timeout: 5000 }).catch(() => {})
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []

for (const [kind, phone] of (process.env.ONLY?.split(',').filter((k) => k !== 'beside').map((k) => [k, false]) ?? [['good', false], ['poor', true], ['dull', true], ['poor', false], ['full', false]])) {
  const name = `${kind}-${phone ? 390 : 1440}`, of = `${dir}/${kind === 'full' ? 'good' : kind}`, files = readdirSync(of).filter((f) => f.endsWith('.MP4')).map((f) => `${of}/${f}`)
  const page = await (await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 } })).newPage()
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' || /\[film\]/.test(m.text())) errors.push(`${name} ${m.text().slice(0, 200)}`) })
  // No room for what the film told.
  if (kind === 'full') await page.addInitScript(() => { const { put } = IDBObjectStore.prototype; IDBObjectStore.prototype.put = function (v, ...a) { if (v?.byFilm) { window.__refused = 1; throw new DOMException('full', 'QuotaExceededError') } return put.call(this, v, ...a) } })
  const open = async (again = false) => {
    await page.goto(`${BASE}/#/analyse`)
    await page.locator('input[type=file]').first().setInputFiles(files)
    const first = page.getByRole('button', { name: 'Open analysis' }), laps = page.getByRole('tab', { name: 'Laps' })
    if (again) await laps.waitFor()
    await first.waitFor({ timeout: again ? 4000 : 60_000 }).then(() => first.click(), () => {})      // a recording's first page comes once
    if (phone) await laps.click()
    if (!again) await more(page)
  }
  const btn = (n) => page.getByRole('button', { name: n, exact: true }), shot = async (n) => { await page.locator('.steadier').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${name}-${n}.png` }) }
  /** What is kept with the recording. */
  const kept = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const t = q.result.transaction(['sessions', 'cache']), a = t.objectStore('sessions').getAll(), h = t.objectStore('cache').getAll(IDBKeyRange.bound('~film', '~film!')); t.oncomplete = () => { q.result.close(); res({ film: a.result[0]?.byFilm, half: h.result[0] && { stopped: !!h.result[0].stopped, n: h.result[0].curves.length } }) } } }))
  /** SRV-56: the video stands at the lap's line, and what is on it, the head, the table and the clock speak of one lap: nobody picked another. */
  const one = async (what, picked = false) => {
    await page.waitForTimeout(picked ? 700 : 1200)
    const r = await page.evaluate(() => { const t = (q) => document.querySelector(q)?.textContent ?? ''; return { head: /lap (\S+) of/i.exec(t('.head-of'))?.[1], label: t('.fs-lap').replace(/\s+/g, ' '), row: document.querySelector('.laps tr[aria-selected=true]')?.querySelector('th, td')?.textContent } })
    ok(`${name}, ${what}: ${picked ? '' : 'head, '}label and table have one lap, at its line (${r.head}, ${r.label}, ${r.row})`, !!r.head && (picked || r.row?.startsWith(r.head)) && r.label.startsWith(`LAP ${parseInt(r.row)} 0:00.0`))
  }
  try {
    await open()
    await btn('Start').waitFor()
    ok(`${name}: it does not begin by itself`, !(await page.locator('.steadier progress').count()))
    await shot('before')
    const before = await page.locator('.laps td.time').allInnerTexts()
    await btn('Start').click()
    await btn('Stop').waitFor()
    if (kind === 'full') {
      await page.getByRole('switch', { name: /^Times from the film/ }).waitFor()
      await page.waitForFunction(() => window.__refused > 0)
      await page.waitForTimeout(500)
      ok(`${name}: with no room for the times, what was read stays`, (await kept()).half)
      continue
    }
    if (kind === 'good') {
      await page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; return v.play() })
      await page.getByText('Waiting while the video plays.').waitFor()
      ok(`${name}: it waits while the video plays`, true)
      await page.evaluate(() => document.querySelector('video').pause())
      await page.getByText('Waiting while the video plays.').waitFor({ state: 'detached' })
      await page.waitForFunction(() => (document.querySelector('.steadier progress')?.value ?? 1) > 0.05)
      await shot('under-way')
      await btn('Stop').click()
      await btn('Go on').waitFor()
      await shot('stopped')
      await page.reload(); await open(true)
      await btn('Go on').waitFor()
      ok(`${name}: stopped is stopped, after a reload too`, (await kept()).half?.stopped)
      await btn('Go on').click(); await btn('Stop').waitFor()
      let half
      while (!(half = (await kept()).half?.n)) await page.waitForTimeout(30)
      await page.reload(); await open(true)
      await page.locator('.steadier progress, .steadier [role=switch]').first().waitFor()
      ok(`${name}: it goes on by itself after a reload (${half} passes were known)`, !(await btn('Start').count()))
    }
    const t = performance.now()
    await page.waitForFunction(() => !document.querySelector('.steadier progress'), null, { timeout: 300_000 })
    console.log(`     ${name}: ${((performance.now() - t) / 1000).toFixed(1)} s`)
    await shot('after')
    const { film, half } = await kept(), after = await page.locator('.laps td.time').allInnerTexts(), words = await page.locator('.steadier').last().innerText()
    ok(`${name}: the half is gone, the whole is kept`, !half && !!film)
    ok(`${name}: no figure that is none`, !/NaN|undefined|Infinity/.test(await page.locator('main, #app').first().innerText()))
    if (kind === 'dull') ok(`${name}: it says that it cannot tell, and no time moved`, /can’t tell/.test(words) && before.join() === after.join() && !film.sure.some(Boolean))
    else {
      // The truth: where the kart was at each moment told. All at one place of the lap.
      const { length, step, ppm, along } = JSON.parse(readFileSync(`${dir}/${kind}/truth.json`, 'utf8')), place = (m) => { const x = m / (1 + ppm * 1e-6) / step, i = Math.floor(x); return along[i] + (along[i + 1] - along[i]) * (x - i) }
      const at = film.at.map((m) => ({ z: place(m) % length, v: (place(m + 0.1) - place(m - 0.1)) / 0.2 })), mid = at.filter((_, i) => film.sure[i]).map((p) => p.z).sort((a, b) => a - b)[film.sure.filter(Boolean).length >> 1]
      const off = at.map((p) => (p.z - mid) / p.v).filter((_, i) => film.sure[i]).map(Math.abs)
      ok(`${name}: ${off.length} of ${film.at.length} passes sure, off by ${(1000 * Math.max(...off)).toFixed(0)} ms at most`, off.length >= 0.8 * film.at.length && Math.max(...off) < 0.05)
      ok(`${name}: the laps show it (${after.filter((x) => /\.\d\d$/.test(x)).length} of ${after.length} to hundredths)`, after.some((x) => /^\d+:\d+\.\d\d$/.test(x.replace(/\s/g, ''))) && (await page.locator('.mark.by-film').count()) > 0)
      const sw = page.getByRole('switch', { name: /Times from the film/ })
      if (!phone) await one('by the film')
      await sw.click()
      if (!phone) await one('as measured')
      const back = await page.locator('.laps td.time').allInnerTexts()
      ok(`${name}: off, the measured times are back`, back.join() === before.join())
      if (kind === 'poor') {
        await page.getByRole('switch', { name: 'Steadier times' }).click()
        if (!phone) await one('steadier')
        ok(`${name}: one of the two is on`, await sw.getAttribute('aria-checked') === 'false' && !(await page.locator('.mark.by-film').count()))
      }
      await sw.click()
      ok(`${name}: on again`, (await page.locator('.mark.by-film').count()) > 0 && (await page.locator('.steadier [aria-checked=true]').count()) === 1)
      for (const what of ['Share', 'Compare']) {
        await page.locator('.head-acts').getByRole('button', { name: what, exact: true }).click()
        await page.getByText('By the measured times', { exact: true }).first().waitFor()
        await (what === 'Share' ? page.getByRole('menuitem', { name: /^Post lap/ }) : page.locator('[data-cmd="Compare laps…"][aria-expanded=true]')).waitFor()
        ok(`${name}: ${what} is there, and puts the measured times back`, await sw.getAttribute('aria-checked') === 'false')
        if (what === 'Share') await page.keyboard.press('Escape'); else await page.locator('[data-cmd="Compare laps…"]').click()
        if (phone) await page.getByRole('tab', { name: 'Laps' }).click()
        await page.waitForTimeout(4500)
        await sw.click()
      }
      // A lap picked by the arrow keys stands at its line, and at the other line when the times change.
      if (!phone && kind === 'poor') for (let i = 0; i < 6; i++) { await page.locator('.laps tr[aria-selected=true]').press('ArrowDown').catch(() => page.keyboard.press('ArrowDown')); await page.waitForTimeout(600); await sw.click(); await one(`picked ${i + 1}, as measured`, true); await sw.click(); await one(`picked ${i + 1}, by the film`, true) }
      await page.waitForTimeout(500)
      await page.reload(); await open(true)
      await page.locator('.mark.by-film').first().waitFor()
      ok(`${name}: kept, on, after a reload, and not read again`, !(await page.locator('.steadier progress').count()))
      if (phone) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${name}-top.png` }) }
    }
  } catch (e) { ok(`${name}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false); await page.screenshot({ path: `${shots}/${name}-fail.png` }) }
  await page.context().close()
}
if (existsSync(`${dir}/beside/log.vbo`)) { // SRV-56: a film beside another logger's laps, laid by hand at one crossing that GPS has some metres off. LOG_FROM of make_line_film.py: 6 s.
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), film = readdirSync(`${dir}/beside`).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/beside/${f}`)[0]
  page.setDefaultTimeout(60_000); page.on('pageerror', (e) => errors.push(`beside ${e.message}`))
  await page.addInitScript(() => { delete window.showOpenFilePicker })
  const { length, step, ppm, along } = JSON.parse(readFileSync(`${dir}/beside/truth.json`, 'utf8')), place = (m) => { const x = m / (1 + ppm * 1e-6) / step, i = Math.floor(x); return along[i] + (along[i + 1] - along[i]) * (x - i) }
  const kept = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const a = q.result.transaction('sessions').objectStore('sessions').getAll(); a.onsuccess = () => { q.result.close(); res(a.result.map((r) => ({ film: r.film, by: r.byFilm, laps: r.lapTimes }))) } } }))
  const at = 'made up, beside'
  try {
    await page.goto(`${BASE}/#/analyse`)
    await page.locator('input[type=file]').first().setInputFiles([`${dir}/beside/log.vbo`])
    await page.getByRole('button', { name: 'Open analysis' }).click()
    ok(`${at}: no film, nothing offered`, !(await page.locator('.film-go').count()))
    const chosen = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Add video' }).click()
    await (await chosen).setFiles(film)
    const sheet = page.getByRole('dialog').filter({ hasText: 'Line up the video' })
    await sheet.getByRole('button', { name: 'it crosses the line' }).click()
    await sheet.getByRole('combobox').selectOption({ index: 3 })
    // As a driver would: the picture at the same place of the track on that lap as where the log's laps begin in the middle, to a frame. The log's own clock tells where that is.
    const lap = Number(await sheet.getByRole('combobox').inputValue()), starts = await page.evaluate(async () => { for (let k = 0; k < 100; k++) { const l = await new Promise((res) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const a = q.result.transaction('cache').objectStore('cache').getAll(); a.onsuccess = () => { q.result.close(); res(a.result.map((r) => r.session?.laps).find(Boolean)) } } }); if (l) return l.filter((x) => x.valid).map((x) => [x.n, x.startT]); await new Promise((ok) => setTimeout(ok, 100)) } return null })
    if (!starts) throw new Error('no laps were kept')
    const where = starts.map(([, t]) => place(t + 6) % length).sort((a, b) => a - b)[starts.length >> 1], from = starts.find(([n]) => n === lap)[1] + 6
    let truth = from - 1.5
    while (((place(truth) % length) - where + length * 1.5) % length - length / 2 < 0) truth += 0.002
    const frame = Math.round(truth * 30000 / 1001) * 1001 / 30000
    await sheet.getByRole('slider').fill(String(frame))
    await sheet.getByRole('button', { name: 'This is the moment' }).click()
    await more(page)
    await btnOf(page, 'Start').click()
    const before = (await kept())[0].film.at
    await page.locator('.mark.by-film').first().waitFor({ timeout: 300_000 })
    await page.waitForTimeout(1500)
    const [{ film: after, by }] = await kept()
    ok(`${at}: ${by.sure.filter(Boolean).length} of ${by.at.length} passes sure`, by.sure.filter(Boolean).length > 0.7 * by.at.length)
    ok(`${at}: laid by hand it was off by ${(1000 * (before + 6)).toFixed(0)} ms, now by ${(1000 * (after.at + 6)).toFixed(0)}`, Math.abs(after.at + 6) < 0.05 && Math.abs(after.at + 6) < Math.abs(before + 6) && after.mark === undefined)
    const t = by.at.filter((_, i) => by.sure[i]).map((m) => m - after.at), z = t.map((m) => place(m) % length), mid = [...z].sort((a, b) => a - b)[z.length >> 1], most = Math.max(...z.map((x, i) => Math.abs(x - mid) / (place(t[i] + 0.5) - place(t[i] - 0.5))))
    ok(`${at}: the crossings are at one place, off by ${(1000 * most).toFixed(0)} ms at most`, most < 0.05)
    await page.screenshot({ path: `${shots}/beside.png` })
  } catch (e) { ok(`${at}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false); await page.screenshot({ path: `${shots}/beside-fail.png` }) }
  await page.context().close()
}
{ // A browser that has no decoder for it: nothing is offered.
  const page = await browser.newPage(), files = readdirSync(`${dir}/dull`).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/dull/${f}`)
  await page.addInitScript(() => { VideoDecoder.isConfigSupported = async (config) => ({ supported: false, config }) })
  await page.goto(`${BASE}/#/analyse`)
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('button', { name: 'Open analysis' }).click()
  await more(page)
  await page.getByText('This browser can’t read this film’s video').waitFor()
  ok('no decoder: it says so and offers nothing', !(await page.getByRole('button', { name: 'Start', exact: true }).count()))
}
// SRV-56: a device that is too slow, or that breaks at the first big picture, says so before anything is begun. The trial's answer is made up; the rest is the page's own.
for (const [what, answer, says] of [['too slow', { ok: 60 }, /too slow for this film: it would take about \d+ min\. Nothing was started/], ['too large', { failed: 'no room' }, /can’t read a film this large\. Nothing was started/]]) {
  const page = await (await browser.newContext()).newPage(), files = readdirSync(`${dir}/dull`).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/dull/${f}`)
  await page.addInitScript((data) => {
    const post = Worker.prototype.postMessage
    window.__asked = []
    Worker.prototype.postMessage = function (m, ...rest) { if (m?.do) __asked.push(m.do); return m?.do === 'try' ? void setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data }))) : post.call(this, m, ...rest) }
  }, answer)
  await page.goto(`${BASE}/#/analyse`)
  await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('button', { name: 'Open analysis' }).click()
  await btnOf(page, 'Start').click()
  const told = await page.getByText(says).waitFor({ timeout: 30_000 }).then(() => true, () => false)
  ok(`${what}: it says so, and has read nothing`, told && !(await page.evaluate(() => __asked.includes('strip'))))
  await page.reload(); await page.waitForTimeout(4000)
  ok(`${what}: nor does it begin after a reload`, !(await page.evaluate(() => __asked.includes('strip'))))
  await page.context().close()
}
ok(`no error${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
