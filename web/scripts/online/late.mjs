// Whoever signed out stays signed out, however late an answer comes (SRV-102): PACER_SERVER=http://localhost:8787 node scripts/online/late.mjs [--times 12] [--slow 4]
// The order that a busy machine makes by chance is made here on purpose: a second tab hears of nothing (`deaf`), and what it asked before is answered after (`hold`).
// --times: so often, each with people and a browser of its own; --slow: the browser's processor so many times slower.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8787', { as, sampleDrive } = await import('../../../server/scripts/client.mjs')
const num = (k, none) => { const i = process.argv.indexOf(k); return i < 0 ? none : Number(process.argv[i + 1]) }, TIMES = num('--times', 1), SLOW = num('--slow', 1)
let bad = 0
const ok = (what, is, saw) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === undefined ? '' : `: ${JSON.stringify(saw)}`}`) }
const WHO = ['social/me', 'more/account/state', 'more/circle/known'], WORD = 'Nobody else may read this'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const drive = await sampleDrive(), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }

for (let t = 0; t < TIMES; t++) {
  const salt = Math.random().toString(36).slice(2, 8), name = (x) => `late_${x}_${salt}`, [ann, bob] = [await as(name('ann')), await as(name('bob'))], ids = { ann: (await ann.ask('social/me')).id, bob: (await bob.ask('social/me')).id }
  const his = await bob.ask('social/share', { key: `late-${salt}`, track: { id: drive.track.id }, lapTimeS: drive.lapTimeS, trace: drive.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
  const asked = await bob.ask('community/reviews/askReview', { postId: his.id, ask: 'Where?', to: { handles: [name('ann')] }, key: `late-ask-${salt}` })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
  ctx.setDefaultTimeout(20_000 * SLOW)
  // Everybody any tab was told is signed in, kept outside of the pages: one that begins anew forgets.
  let told = []
  await ctx.exposeFunction('__tell', (id) => void told.push(id))
  await ctx.addInitScript(() => { addEventListener('storage', (e) => { if (e.key === 'pacer.online.who') void window.__tell(e.newValue ?? ''); if (window.__deaf) e.stopImmediatePropagation() }, true) })
  const tab = async () => { const p = await ctx.newPage(); if (SLOW > 1) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: SLOW }); return p }
  // Beside the pages, with their cookies: one that begins anew just then would take the question with it.
  const into = async (h) => { const r = await ctx.request.post(`${BASE}/api/more/account/local`, { headers: { Origin: BASE }, data: { 0: h } }); if ((await r.json()).error) throw new Error(`not signed in as ${h}`) }
  const who = (p) => p.evaluate(() => localStorage.getItem('pacer.online.who') ?? ''), typed = (p) => p.evaluate(() => Object.keys(sessionStorage).filter((k) => /^pacer\.(typed\.|card\.|analysis-draft)/.test(k)))
  const is = (p, id) => p.waitForFunction((id) => (localStorage.getItem('pacer.online.who') ?? '') === id, id)
  /** All records of the pages' own store, by whose they are; and the last answers. */
  const shelves = (p) => p.evaluate(async () => {
    const all = (db, s) => new Promise((yes) => { const q = indexedDB.open(db); q.onsuccess = () => { const r = q.result.transaction(s).objectStore(s).getAll(); r.onsuccess = () => { q.result.close(); yes(r.result) } } })
    return { records: (await all('pacer-community', 'records')).map((r) => ({ of: /^~?([^|]*)\|/.exec(r.c)?.[1] ?? '', c: r.c, v: JSON.stringify(r.v) })), answers: (await all('pacer-online', 'answers')).map((a) => a.who) }
  })
  /** What this tab asks from now on under one of these is answered by the server at once, and the page has it when `go` is called; what it asks after that has a slow line: it would put right what the late one did before anybody saw it. */
  const hold = async (p, paths) => {
    let go, come, some = 0, gone = false
    const free = new Promise((f) => { go = f }), first = new Promise((f) => { come = f })
    for (const path of paths) await p.route(`**/api/${path}`, async (r) => { const after = gone, a = await r.fetch(); if (!some++) come(); await (after ? new Promise((f) => setTimeout(f, 1500 * SLOW)) : free); await r.fulfill({ response: a }).catch(() => {}) })
    return { first, go: async () => { gone = true; go(); await p.waitForTimeout(2500 * SLOW); await p.unrouteAll({ behavior: 'ignoreErrors' }) } }
  }
  const deaf = (p) => p.evaluate(() => { window.__deaf = true })
  const out = async (p) => { await p.goto(`${BASE}/#/me?privacy`); await p.getByRole('button', { name: /^Sign out Your laps/ }).click(); await p.waitForFunction(() => localStorage.getItem('pacer.online.left') && !localStorage.getItem('pacer.online.who')); await p.getByText('You are signed out').waitFor() }
  const starts = async (p, h, id) => { await into(h); await p.goto('about:blank'); await p.goto(`${BASE}/#/`); await is(p, id) }
  const types = (p) => p.evaluate((w) => sessionStorage.setItem('pacer.typed.x', JSON.stringify({ text: w })), WORD)

  try {
    // 1. A question about who reads, asked before, answered after.
    let one = await tab(), two = await tab()
    await starts(one, name('ann'), ids.ann)
    await types(one)
    await one.waitForTimeout(400 * SLOW)
    await two.goto(`${BASE}/#/`)
    await is(two, ids.ann)
    let late = await hold(two, WHO)
    await two.reload({ waitUntil: 'commit' })
    await late.first
    await deaf(two)
    await out(one)
    told = []
    await late.go()
    await one.waitForTimeout(700 * SLOW)
    ok('an answer from before says of nobody that they are signed in', (await who(one)) === '' && !told.includes(ids.ann), told)
    ok('and nothing that was typed is laid out again', !(await typed(one)).length, await typed(one))
    ok('nor is what was read last kept', !(await shelves(one)).answers.includes(ids.ann))
    await two.close()

    // 2. Somebody else signs in at once.
    await starts(one, name('ann'), ids.ann)
    two = await tab()
    await two.goto(`${BASE}/#/`)
    await is(two, ids.ann)
    late = await hold(two, WHO)
    await two.reload({ waitUntil: 'commit' })
    await late.first
    await deaf(two)
    await out(one)
    await starts(one, name('bob'), ids.bob)
    told = []
    await late.go()
    await one.waitForTimeout(700 * SLOW)
    ok('somebody else signed in at once, and stays it', (await who(one)) === ids.bob && !told.includes(ids.ann), told)
    ok('with none of the words of who left', !(await typed(one)).length && !(await shelves(one)).records.some((r) => r.of === ids.bob && r.v.includes(WORD)))
    await two.close()

    // 3. A tab that has not heard of it yet goes on writing: a review's line, half a second after the last key; how the app looks; what is still to be sent.
    await starts(one, name('ann'), ids.ann)
    two = await tab()
    await two.goto(`${BASE}/#/review/${asked.id}`)
    const line = two.getByRole('textbox', { name: 'The review in one sentence' })
    await line.waitFor()
    await deaf(two)
    await out(one)
    await line.fill(WORD)
    await two.evaluate((w) => { localStorage.setItem('pacer.units', 'mph'); sessionStorage.setItem('pacer.typed.y', JSON.stringify({ text: w })) }, WORD)
    await two.waitForTimeout(900 * SLOW)
    const all = await shelves(one)
    ok('what is written then lies on nobody’s shelf', !all.records.some((r) => r.of === '' && r.v.includes(WORD)), all.records.filter((r) => r.v.includes(WORD)).map((r) => r.c))
    ok('nor is the app as they liked it', (await one.evaluate(() => localStorage.getItem('pacer.units'))) !== 'mph')
    await two.reload()
    await two.waitForFunction(() => document.querySelector('main')?.textContent)
    ok('and as it opens anew nothing typed is in it', !(await typed(two)).length, await typed(two))
    await two.goto(`${BASE}/#/review/${asked.id}`)
    await two.waitForTimeout(700 * SLOW)
    ok('nor on the page of the review', !(await two.locator('input, textarea').evaluateAll((all) => all.map((e) => e.value))).includes(WORD))
    await two.close()

    // 4. What was pressed and is not answered yet does not wait here for the next person.
    await starts(one, name('ann'), ids.ann)
    two = await tab()
    await two.goto(`${BASE}/#/`)
    const like = two.locator('.fd-like').first()
    await like.waitFor()
    await is(two, ids.ann)
    await two.waitForTimeout(500 * SLOW)
    await deaf(two)
    // Pressed in the moment between: the tab still takes them for signed in.
    late = await hold(two, ['social/like'])
    await two.bringToFront()   // a tab behind another draws no frame, and a click waits for two
    await like.click()
    await late.first
    const due = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pacer.online.due.')).length)
    const had = await due(two)
    await out(one)
    await two.evaluate((id) => localStorage.setItem('pacer.online.due.late', JSON.stringify({ who: id, path: 'social/like', body: '{}', at: parseInt(localStorage.getItem('pacer.online.left')) - 1 })), ids.ann)
    await two.reload()
    await two.waitForFunction(() => document.querySelector('main')?.textContent)
    ok('what was still to be sent is gone with them', had === 1 && (await due(two)) === 0, [had, await due(two)])

    await two.close()

    // 5. Their session is over, the page does not know it, and somebody else signs in there: what was half written is not theirs to go on with.
    await starts(one, name('ann'), ids.ann)
    await one.goto(`${BASE}/#/review/${asked.id}`)
    const mine = one.getByRole('textbox', { name: 'The review in one sentence' })
    await mine.fill(WORD)
    await one.waitForTimeout(900 * SLOW)
    two = await tab()
    await into(name('bob'))
    await two.goto(`${BASE}/#/about`, { waitUntil: 'commit' })   // it may be told of him by the other as it loads, and begin anew by itself
    await is(two, ids.bob)
    await one.waitForTimeout(1500 * SLOW)
    ok('somebody else in another tab: this one begins anew, without the words', !(await one.locator('input, textarea').evaluateAll((all) => all.map((e) => e.value))).includes(WORD) && !(await shelves(two)).records.some((r) => r.of === ids.bob && r.v.includes(WORD)))
    await two.close()

    // 6. The same in that very page: what she presses asks who she is, and it is somebody else who answers.
    await ann.ask('more/kept/put', [{ c: 'my-reviews', id: asked.id, at: Date.now(), v: { id: asked.id, notes: [{ key: 'n1', kind: 'try', atM: 60, corner: 1, text: WORD, said: true }], chosen: 1, summary: '' } }], ids.ann)
    await starts(one, name('ann'), ids.ann)
    await one.goto(`${BASE}/#/review/${asked.id}`)
    const send = one.getByRole('button', { name: 'Send review, 1 note' })
    await send.waitFor()
    await mine.fill(WORD)
    await one.waitForTimeout(900 * SLOW)
    await db(`UPDATE users SET email = '${name('bob')}@example.test' WHERE id = '${ids.bob}'`)
    await ctx.clearCookies()
    const sent = []
    one.on('request', (r) => { if (/sendReview$/.test(r.url())) sent.push(r.url()) })
    await send.click()
    const sheet = one.locator('dialog.k-sheet')
    await sheet.getByLabel('E-mail').fill(`${name('bob')}@example.test`)
    await one.keyboard.press('Enter')
    await sheet.getByRole('button', { name: 'Fill in', exact: true }).click()
    await one.getByText('Somebody else is signed in now').waitFor()
    await is(one, ids.bob)
    ok('somebody else in that page: nothing is sent in their name', !sent.length, sent)
    ok('and what was half written is not before them', !(await one.locator('input, textarea').evaluateAll((all) => all.map((e) => e.value))).includes(WORD) && !(await shelves(one)).records.some((r) => r.of === ids.bob && r.v.includes(WORD)))

    // 7. And who only comes back has their own words again.
    await starts(one, name('ann'), ids.ann)
    ok('come back, they have their words', await one.waitForFunction(() => sessionStorage.getItem('pacer.typed.x'), null, { timeout: 15_000 * SLOW }).then(() => true, () => false))
  } catch (e) { ok(`round ${t + 1}`, false, String(e.stack).split('\n').slice(0, 6).join(' | ')) }
  await ctx.close()
}
await browser.close()
process.exit(bad ? 1 : 0)
