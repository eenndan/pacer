// A review that was sent is put right and says so, and one that nobody asked for is read by its driver alone (SRV-97.20, .21; docs/walks/2026-12-29-write-a-review.md). At a desk. Half a minute.
// A comment kept as advice (SRV-97.29).
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/righted.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** The lines of laps: one by itself is asked for at one address, several in one moment at another (online/gather.ts). */
const LAPS = /\/api\/(social\/telemetry|more\/circle\/telemetries)$/
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 14).join(' ') /* of three lines one read that a button was not there, which was only waited for */) } }
const drive = await sampleDrive(), h = (x) => `${x}_${salt}`, [rob, mia, eve] = await Promise.all(['rob', 'mia', 'eve'].map((x) => as(h(x))))
await monthOld(rob, mia, eve)
const lap = (who, f) => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `righted-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
}
const [own, hers, other] = await Promise.all([lap(rob, 1.2), lap(mia, 1.22), lap(mia, 1.25)]), M = drive.trace.lengthM
const q = await mia.ask('community/reviews/askReview', { postId: hers.id, ask: 'Is my line right?', corners: [], to: { handles: [h('rob')] }, key: `righted-ask-${salt}` })
await rob.ask('community/reviews/sendReview', q.id, { key: `righted-rv-${salt}`, notes: [{ atM: Math.round(0.165 * M), kind: 'try', text: 'Brake later.' }, { atM: Math.round(0.165 * M), kind: 'keep', text: 'Good exit.' }], first: 1, summary: '' })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  // No service worker: on the first visit it fetched every file of the app from the same small server while the review was opening, and on GitHub 8 s went by (SRV-104).
  const desk = async (who) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })).newPage()
    page.setDefaultTimeout(8_000); page.on('pageerror', (e) => errors.push(e.message)); await page.goto(BASE)
    await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h(who)); await page.reload()
    return { page, on: (role, name) => page.getByRole(role, { name }), go: (x) => page.evaluate((y) => { location.hash = y }, x), shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
  }
  const r = await desk('rob'), m = await desk('mia'), of = async () => (await mia.ask('community/reviews/reviewRequest', q.id)).reviews
  await line('who wrote it opens it again with all that was said, and leaves it as it was', async () => {
    await r.go(`#/review/${q.id}`); await r.on('button', 'Change it').click(); await r.page.locator('.rn-one').nth(1).waitFor(); await r.on('button', 'Leave it as it was').click(); await r.on('button', 'Change it').waitFor(); return !(await of())[0].changed || 'it says changed'
  })
  await line('its words are there before the laps are, and also where these cannot be read', async () => {
    let go = () => {}; const held = new Promise((k) => (go = k)); await m.page.route(LAPS, async (x) => { await held; await x.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'not-found', message: "That lap isn't here." } }) }) }); await m.go(`#/review/${q.id}`)
    const read = async () => { for (const x of ['C1', 'Work on this first']) await m.page.locator('.ra').first().getByText(x, { exact: true }).waitFor(); for (const x of ['Brake later.', 'Good exit.']) await m.page.locator('.ra').getByText(x).first().waitFor() }
    await read(); go(); await m.page.locator('.rv-stage').getByText("That lap isn't here.").waitFor(); await read(); await m.shot('no-laps'); await m.page.unroute(LAPS); await m.page.reload()
  })
  await line('a note goes back into the field, with the keys on it, and is put right', async () => {
    await r.on('button', 'Change it').click(); await r.page.locator('.rn-one', { hasText: 'Brake later.' }).getByRole('button', { name: /^Change this note/ }).click()
    const f = r.on('textbox', /^Note at C1/); if (await f.inputValue() !== 'Brake later.' || !(await f.evaluate((e) => e === document.activeElement))) return 'not in the field'
    await f.fill('Brake earlier, and let go sooner.'); await r.on('button', /^Put back at C1/).click(); await r.shot('changing'); await r.on('button', 'Save the changes').click(); await r.page.getByText('changed just now').waitFor(); await r.shot('changed')
    const [v, more] = await of(); return (!more && v.notes.length === 2 && v.notes.some((x) => x.text === 'Brake earlier, and let go sooner.') && v.notes.some((x) => x.text === 'Good exit.')) || JSON.stringify(v.notes)
  })
  await line('its driver reads that it was changed, on the page and in Activity', async () => {
    await m.go(`#/review/${q.id}`); await m.page.getByText('changed just now').waitFor(); await m.page.getByText('Brake earlier, and let go sooner.').first().waitFor(); if (await m.on('button', 'Change it').count()) return 'its driver may change it'
    await m.go('#/activity'); await m.page.getByText('changed their review').first().waitFor(); await m.shot('activity')
  })
  await line('a note that was just added stays as the page is loaded anew in that moment, and is nobody else’s in this browser', async () => {
    await r.go(`#/review/lap:${other.id}`); const add = async (t) => { await r.on('textbox', /^Note at C/).fill(t); await r.page.evaluate(() => { [...document.querySelectorAll('.rw button')].find((x) => /^Add note at/.test(x.textContent.trim())).click(); location.reload() }); await r.page.waitForLoadState() }
    await add('Kept in the moment.'); await r.page.locator('.rn').getByText('Kept in the moment.').waitFor(); await r.page.waitForTimeout(1500)   // nothing is to come: it is taken from beside the store
    const left = () => r.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pacer.at-once.'))); if ((await left()).length) return `it lies there still: ${await left()}`
    const e = await (await r.page.context().newPage()); await e.goto(BASE); await e.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('eve')); await e.goto('about:blank'); await e.goto(`${BASE}/#/review/lap:${other.id}`); await e.getByRole('textbox', { name: /^Note at C/ }).waitFor(); await e.waitForTimeout(1200); const seen = (await e.locator('main').innerText()).includes('Kept in the moment.')   // nothing is to come: it is another's
    await e.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('rob')); await e.close(); await r.page.goto('about:blank'); await r.page.goto(`${BASE}/#/review/lap:${other.id}`); await r.page.locator('.rn').getByText('Kept in the moment.').waitFor(); await r.on('button', /^Take the note out/).first().click(); await r.page.waitForTimeout(700); return !seen || 'another one reads it'   // nothing is to come: it is out
  })
  await line('the button to send lies over no field', async () => {
    await r.go(`#/review/lap:${other.id}`); const f = r.on('textbox', /^Note at C/); await f.click(); await f.fill('Look up'); await r.page.waitForTimeout(400)
    const [a, b] = await Promise.all([f.boundingBox(), r.page.locator('.rw-send').boundingBox()]); return a.y + a.height <= b.y + 1 || a.y >= b.y + b.height || `field ${JSON.stringify(a)}, button ${JSON.stringify(b)}`
  })
  await line('a lap whose driver did not ask is reviewed from its own page', async () => {
    await r.page.reload(); await r.go(`#/lap/${other.id}`); await r.page.getByRole('link', { name: 'Review this lap' }).first().click(); await r.page.waitForURL(/#\/review\/lap/)
    await r.on('textbox', /^Note at C/).fill('Look up at the exit.'); await r.page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click(); await r.shot('unasked'); await r.on('button', 'Send review, 1 note').click(); await r.page.locator('.rv-went').waitFor()
  })
  await line('its driver is told what it is, and reads it', async () => { await m.page.reload(); await m.go('#/activity'); await m.page.getByText('reviewed your lap').first().waitFor(); await m.page.getByText('reviewed your lap').first().click(); await m.page.getByText('Look up at the exit.').first().waitFor(); await m.shot('read') })
  await line('and keeps it for the next session, in the coach’s words and with none of ours over them', async () => {
    const at = m.page.url().split('#')[1]; await m.on('button', /^Keep C\d for next session$/).click(); await m.page.getByText(/is kept for your next session/).waitFor(); await m.page.getByRole('link', { name: 'See what is kept' }).click(); await m.page.getByText(/rob_.*: Look up at the exit\./).or(m.page.locator('textarea.nc-words')).first().waitFor(); await m.shot('kept')
    const t = await m.page.locator('main').innerText(); await m.go(`#${at}`); await m.page.getByText('Look up at the exit.').first().waitFor(); return !/m later/.test(t) || t.slice(0, 400)
  })
  await line('and nobody else', async () => {
    const at = m.page.url().split('#')[1]; if (!/^\/review\/(?!lap)/.test(at)) return `its driver is at ${at}`
    const e = await desk('eve'); await e.go(`#${at}`); await e.page.waitForTimeout(2500); if ((await e.page.locator('body').innerText()).includes('Look up at the exit.')) return 'another one reads it'
    await e.go(`#/lap/${other.id}`); await e.page.getByRole('link', { name: 'Review this lap' }).first().waitFor(); return !(await e.page.locator('body').innerText()).includes('Look up at the exit.') || 'it stands under the lap'
  })
  // `?talk`, as from Activity: in a computer's window the comments are beside the corners, one press away (SRV-103).
  await line('a comment is no advice by itself; one press under it makes it that, and it says so to both', async () => {
    const next = await lap(mia, 1.27); await rob.ask('social/comment', next.id, 'Lovely lap.'); const said = async () => (await mia.ask('community/reviews/reviews', 'mine')).items.filter((x) => x.lap.id === next.id)
    if ((await said()).length) return 'it was advice already'
    // Written as one does, and offered right then.
    await r.page.reload(); await r.go(`#/lap/${next.id}?talk`); await r.page.getByRole('combobox', { name: 'Add a comment' }).fill('Brake five metres later in C1 and let it roll.'); if (await r.page.locator('.cm-line textarea').inputValue() !== 'Brake five metres later in C1 and let it roll.') return 'the words are taken back'; await r.page.locator('.cm-send').waitFor(); /* there, and in its place within 0.3 s; the press waits for the page: 0.5 s at an eighth of the speed, up to 6 at a twentieth, and on GitHub's machine 8 s ran out twice (24 presses looked at) */ await r.page.locator('.cm-send').click({ timeout: 40_000 }); const b = r.page.getByRole('button', { name: /^Keep as advice for C/ }); await b.first().waitFor(); if (await b.count() !== 1) return `offered ${await b.count()} times`
    await r.shot('offered'); await b.click(); await r.page.getByRole('link', { name: 'Advice for C1' }).waitFor(); await r.page.getByText(/reads it as advice for C1/).waitFor(); if (await b.count()) return 'it is offered still'
    const [k, more] = await said(); if (more || k.reviews[0].first !== 1 || k.reviews[0].notes[0].text !== 'Brake five metres later in C1 and let it roll.') return JSON.stringify(k)
    await m.page.reload(); await m.go(`#/lap/${next.id}?talk`); await m.page.getByRole('link', { name: 'Advice for C1' }).click(); await m.page.getByText('Brake five metres later in C1').first().waitFor(); await m.shot('advice')
    await r.page.reload(); await r.page.getByRole('link', { name: 'Advice for C1' }).waitFor(); const e = await desk('eve'); await e.go(`#/lap/${next.id}?talk`); await e.page.getByText('Brake five metres later in C1').waitFor(); await e.page.waitForTimeout(1500)   // nothing is to come: it is between those two
    return !(await e.page.getByRole('link', { name: /^Advice for/ }).count()) || 'another one is told that it is advice'
  })
  await line('taken back and kept again; and what the driver asked waits for a whole answer all the same', async () => {
    const next = await lap(mia, 1.3), k = await mia.ask('community/reviews/askReview', { postId: next.id, ask: 'Is C3 right?', corners: [3], to: { handles: [h('rob')] }, key: `righted-ask2-${salt}` }), c = await rob.ask('social/comment', next.id, 'try c2 a gear lower, and turn 1 later')
    await r.go(`#/lap/${next.id}?talk`); await r.page.getByRole('button', { name: 'Keep as advice for C1' }).waitFor(); const b = r.page.getByRole('button', { name: 'Keep as advice for C2' }), a = r.page.getByRole('link', { name: 'Advice for C2' }); await b.click(); await a.waitFor()
    if (!(await a.evaluate((x) => x === document.activeElement))) return 'the keyboard is nowhere'
    await r.on('button', 'Undo').click(); await b.waitFor(); await b.click(); await a.waitFor(); if ((await mia.ask('community/reviews/reviewRequest', k.id)).state !== 'open') return 'one comment has answered the question'
    await rob.ask('social/editComment', c.id, 'try c2 a gear higher, and turn 1 later'); await r.page.reload(); await r.page.getByRole('button', { name: 'Change it there too' }).click(); await r.page.getByRole('button', { name: 'Change it there too' }).waitFor({ state: 'detached' })
    const all = (await mia.ask('community/reviews/reviews', 'mine')).items.filter((x) => x.lap.id === next.id && x.offered); if (all.length !== 1 || !all[0].reviews[0].notes[0].text.includes('higher')) return JSON.stringify(all).slice(0, 300)
    const c3 = await rob.ask('social/comment', next.id, 'C3 is fine, a little more kerb.'); await r.page.reload(); await r.page.getByRole('button', { name: 'Keep as advice for C3' }).click(); await r.page.getByText(/It answers mia_/).waitFor(); const now = await mia.ask('community/reviews/reviewRequest', k.id)
    return (now.state === 'answered' && now.reviews[0].notes[0].text === c3.text) || JSON.stringify(now).slice(0, 300)
  })
  await line('and a kept comment is no whole review: there is one to write all the same', async () => {
    const next = await lap(mia, 1.31); await rob.ask('social/comment', next.id, 'C1 later, please.'); await r.go(`#/lap/${next.id}?talk`); await r.page.getByRole('button', { name: 'Keep as advice for C1' }).click(); await r.page.getByRole('link', { name: 'Advice for C1' }).waitFor(); await r.go(`#/review/lap:${next.id}`); await r.on('textbox', /^Note at C/).waitFor()
  })
  await line('nor is it offered to who only passes by', async () => {
    const next = await lap(mia, 1.29); await eve.ask('social/comment', next.id, 'C1 looks quick from here.'); const e = await desk('eve'); await e.go(`#/lap/${next.id}?talk`); await e.page.getByText('C1 looks quick from here.').waitFor(); await e.page.waitForTimeout(2000)   // nothing is to come: she looks after nobody
    return !(await e.page.getByRole('button', { name: /^Keep as advice/ }).count()) || 'it is'
  })
  // The laps came late and the words were drawn anew, elsewhere: the focus was gone, and what one was about to press (SRV-104).
  // What comes last is held back by turns: the laps, what came of it, or the words themselves with all else there.
  for (const [what, size, f, last] of [['at a desk', { width: 1440, height: 900 }, 1.32, 'telemetry'], ['on a phone', { width: 390, height: 844 }, 1.34, 'progress'], ['at a desk, the words last', { width: 1440, height: 900 }, 1.35, 'reviewRequest'], ['at a desk with wide letters', { width: 1440, height: 900 }, 1.36, 'progress'], ['on a phone with wide letters', { width: 390, height: 844 }, 1.38, 'telemetry']]) await line(`as the laps come, nothing under the hand moves or is drawn anew, and what is half written stays, ${what}`, async () => {
    // Before the lap is there: the page that stands open asks for it by itself, and then there was nothing to hold back.
    let go = () => {}, come = () => {}; const held = new Promise((y) => (go = y)), met = new Promise((y) => (come = y)), hold = last === 'telemetry' ? LAPS : `**/api/${last === 'reviewRequest' ? 'community/reviews' : 'social'}/${last}`, stop = () => m.page.route(hold, async (x) => { come(true); await held; await x.continue() })
    try {
    if (last !== 'reviewRequest') await stop()
    const late = await lap(mia, f), k = await mia.ask('community/reviews/askReview', { postId: late.id, ask: 'And here?', corners: [], to: { handles: [h('rob')] }, key: `righted-late-${salt}-${Math.round(f * 100)}` }), at = (x) => Math.round(x * M)
    await rob.ask('community/reviews/sendReview', k.id, { key: `righted-late-rv-${salt}-${Math.round(f * 100)}`, notes: [{ atM: at(0.165), kind: 'try', text: 'Later on the brake.' }, { atM: at(0.165), kind: 'question', text: 'Which gear is that?' }, { atM: at(0.6), kind: 'try', text: 'Look up.' }], first: 1, summary: 'Two things.' }); await lap(mia, f - 0.005)   // one since: what came of it stands above the words
    // A machine without our letters has wider ones: what came was 5rem higher there, and the words moved (GitHub's).
    if (what.includes('wide')) await m.page.evaluate(() => { const c = new CSSStyleSheet(); c.replaceSync('* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }'); document.adoptedStyleSheets = [c] })
    await m.page.setViewportSize(size); const there = () => m.page.locator('.rs-player').waitFor({ state: 'attached' })
    if (last === 'reviewRequest') { await m.go(`#/review/${k.id}`); await there(); await m.page.locator('.rb').waitFor({ state: 'attached' }); await m.go('#/reviews'); await m.page.locator('.rs-player').waitFor({ state: 'detached' }); await stop() }
    await m.go(`#/review/${k.id}`); if (last === 'progress') await there(); if (last === 'reviewRequest') go()
    const write = m.page.getByRole('button', { name: /^Write to rob_/ }), ask = m.page.getByRole('button', { name: 'Answer', exact: true }), top = (x) => x.evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY + (e.closest('.rv-side')?.scrollTop ?? 0))); await write.waitFor(); await ask.waitFor(); await m.page.evaluate(() => { scrollTo(0, 0) })
    if (!(await Promise.race([met, new Promise((y) => setTimeout(y, 8000))]))) return `${last} was not asked for`
    if (last !== 'reviewRequest' && await m.page.locator('.rb').count()) return `${last} was held back, and what came of it is there`
    await write.evaluate((e) => { e.focus({ preventScroll: true }); window.was = e }); const y = await top(write), words = await top(m.page.getByText('Two things.'))
    await ask.click(); const field = m.page.getByRole('dialog').getByRole('textbox'); await field.fill('Second, and I'); await field.evaluate((e) => { window.box = e })
    go(); await there(); await m.page.getByText('Did it work?').first().waitFor({ state: 'attached' }); await m.page.locator('.rb').waitFor({ state: 'attached' }); await m.page.locator('.ra-first:not([data-late])').waitFor({ state: 'attached' })
    if (await field.inputValue() !== 'Second, and I' || !(await field.evaluate((e) => e === window.box && e === document.activeElement))) return 'the answer that was being written'
    /* Something is typed in it that nothing keeps: asked about once (SRV-105). */ await m.page.keyboard.press('Escape'); await m.page.getByText('It is still open: what you typed is not kept yet').waitFor(); if (!(await m.page.getByRole('dialog').count())) return 'Escape took the answer along'; await m.page.keyboard.press('Escape'); await m.page.getByRole('dialog').waitFor({ state: 'detached' }); if (!(await ask.evaluate((e) => e === document.activeElement))) return 'the way back from the sheet'
    if (!(await write.evaluate((e) => e === window.was && e.isConnected))) return 'it is another button'
    await m.shot(`late-${Math.round(f * 100)}`); const by = await top(m.page.getByText('Two things.')) - words, down = await top(write) - y; const over = await m.page.evaluate(() => { const b = (x) => document.querySelector(x).getBoundingClientRect(); return b('.rb').bottom > b('.ra-by').top }); if (over) return 'what came of it lies over the words'
    return (Math.abs(by) <= 60 && Math.abs(down) <= 90) || `the words moved by ${by}, the button by ${down}; what came of it is ${await m.page.locator('.rb').evaluate((e) => e.offsetHeight)} high`
    } finally { go(); await m.page.unroute(hold) }
  })
  await m.page.setViewportSize({ width: 1440, height: 900 })
  await line('from a comparison with one who is behind there is a way to it', async () => { await r.go(`#/compare/${own.id}/${other.id}`); const a = r.page.getByRole('link', { name: /^Review mia_.* lap$/ }); await a.waitFor(); return (await a.getAttribute('href')) === `#/review/${encodeURIComponent(`lap:${other.id}`)}` || await a.getAttribute('href') })
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
