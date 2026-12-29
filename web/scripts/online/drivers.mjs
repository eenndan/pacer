// The drivers somebody looks after, on one page that nobody else hears of (SRV-97.9; docs/walks/2026-12-28-own-drivers.md), and a review that begins where its writer says (SRV-97.10). Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/drivers.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const drive = await sampleDrive(), h = (x) => `${x}_${salt}`, [rob, mia, jon, eve] = await Promise.all(['rob', 'mia', 'jon', 'eve'].map((x) => as(h(x))))
await monthOld(rob, mia, jon, eve)
for (const p of [rob, mia, jon]) await p.ask('social/setPrivacy', { messages: 'everyone' })
await eve.ask('social/setPrivacy', { messages: 'nobody' })
const lap = (who, f) => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `drivers-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
}
const [own, hers, his] = await Promise.all([lap(rob, 1.2), lap(mia, 1.22), lap(jon, 1.25)])
const q = await mia.ask('community/reviews/askReview', { postId: hers.id, ask: 'Is my line right?', corners: [], to: { handles: [h('rob')] }, key: `drivers-ask-${salt}` })
{ const t = await jon.ask('community/messages/startThread', [h('rob')]); await jon.ask('community/messages/send', t.id, { key: `drivers-q-${salt}`, text: 'Which tyre pressure on Saturday?' }); await rob.ask('community/messages/readThread', t.id, Date.now()) }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  // Without the app being put by: 800 files, out of a server on the same machine, just as the first pages are pressed (SRV-94). `first`, `person`, `tabs`, `together` and others go with it.
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage(), on = (role, name) => page.getByRole(role, { name }), go = (x) => page.evaluate((y) => { location.hash = y }, x)
  const shot = async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } }, rows = page.locator('.dv'), sheet = page.getByRole('dialog')
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE)
  await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('rob')); await page.reload()
  const way = () => page.locator('a.dw')
  await line('who only drives, and was asked by one, has no way to it in sight', async () => { for (const [at_, there] of [['#/me', '.myt li'], ['#/compare', '.ways'], [`#/track/${drive.track.id}`, '.bd-rows, .bd-podium']]) { await go(at_); await page.locator(there).first().waitFor(); await page.waitForTimeout(900); if (await way().count()) return `it is on ${at_}` } })
  await line('whom one chose is on the list, though the sheet was shut by its cross', async () => {
    await go('#/drivers'); await on('button', 'Choose your drivers').click()
    for (const x of ['jon', 'mia', 'eve']) { await sheet.getByRole('searchbox').fill(h(x)); await sheet.locator('.pp-row', { hasText: `@${h(x)}` }).click() }
    await sheet.getByText('Only you see this list. Nobody is told.').waitFor(); await shot('chosen'); await sheet.getByRole('button', { name: 'Close' }).click(); await rows.nth(2).waitFor()
  })
  await line('the quickest first, with how far behind the others are', async () => { await on('radio', 'Quickest first').or(on('tab', 'Quickest first')).first().click(); await page.getByText(/s behind mia/).first().waitFor(); const t = await rows.allInnerTexts(); await shot('list'); return (t[0].includes(h('mia')) && t[1].includes(h('jon')) && /s behind mia/.test(t[1]) && t[2].includes(h('eve')) && /No lap you can see yet/.test(t[2])) || t.join(' | ') })
  await line('what waits is with whom it waits: a review, and a question read and not answered', async () => { await rows.filter({ hasText: h('mia') }).getByText('Asks for your review').waitFor(); await rows.filter({ hasText: h('jon') }).getByText('Which tyre pressure on Saturday?').waitFor() })
  await line('and in the list of messages that question no longer looks settled', async () => { await go('#/messages'); await page.locator('a.ms-row', { hasText: h('jon') }).getByText('Not answered').waitFor(); await page.locator('a.ms-row', { hasText: 'My drivers' }).click(); await rows.nth(2).waitFor() })
  await line('and with somebody on it the way there is in plain sight: on one’s own page, on Compare, over a ranking', async () => {
    for (const at_ of ['#/me', '#/compare', `#/track/${drive.track.id}`]) { await go(at_); await way().getByText(h('mia')).waitFor(); await shot(at_.replace(/\W/g, '')) }
    await way().click(); await rows.nth(2).waitFor()
  })
  await line('a word to all goes to each alone, and who takes none is named', async () => {
    await on('button', 'Write to all 3').click(); await sheet.getByText('Nobody sees who else gets it.').waitFor(); await sheet.getByRole('textbox', { name: 'Message' }).fill('Training at ten.'); await shot('write'); await sheet.getByRole('button', { name: 'Send to 3' }).click()
    await sheet.getByRole('alert').getByText(`Not sent to ${h('eve')}`).waitFor(); await shot('not-all'); await sheet.getByRole('button', { name: `Send to ${h('eve')}` }).waitFor(); await sheet.getByRole('button', { name: 'Close' }).click()
    const all = await Promise.all([mia, jon].map(async (p) => (await p.ask('community/messages/threads')).items.filter((t) => t.last?.text === 'Training at ten.'))); return all.every((t) => t.length === 1 && !t[0].group && t[0].people.length === 1) || JSON.stringify(all).slice(0, 300)
  })
  await line('a word to all answers nobody: the question waits on, here and in the messages', async () => { await page.waitForTimeout(900); await rows.filter({ hasText: h('jon') }).getByText('Which tyre pressure on Saturday?').waitFor(); await go('#/messages'); await page.locator('a.ms-row', { hasText: h('jon') }).getByText('Not answered').waitFor(); await go('#/drivers'); await rows.filter({ hasText: h('jon') }).getByText('Asked you').waitFor() })
  await line('nor does a second one', async () => {
    await on('button', 'Write to all 3').click(); await sheet.locator('.pp-row', { hasText: h('eve') }).click(); await sheet.getByRole('textbox', { name: 'Message' }).fill('Bring gloves.'); await sheet.getByRole('button', { name: 'Send to 2' }).click(); await sheet.waitFor({ state: 'detached' })
    await page.waitForTimeout(1500); await page.reload(); await rows.filter({ hasText: h('jon') }).getByText('Which tyre pressure on Saturday?').waitFor()
  })
  await line('a line for each goes to them alone, once, also where one takes none; and Enter in it sends nothing', async () => {
    await on('button', 'Write to all 3').click(); await sheet.getByRole('textbox', { name: 'Message' }).fill('At ten past six'); await on('button', 'Add a line for each').click()
    const own = (x) => sheet.getByRole('textbox', { name: `Only for ${h(x)}` }); await own('mia').fill('Yours is C6.'); await own('mia').press('Enter'); await own('jon').fill('Yours is C3.'); await shot('lines'); await sheet.getByRole('button', { name: 'Send to 3' }).click()
    await sheet.getByRole('alert').getByText(`Not sent to ${h('eve')}`).waitFor(); await sheet.getByRole('button', { name: `Send to ${h('eve')}` }).click(); await sheet.getByRole('alert').waitFor(); await page.waitForTimeout(900); await sheet.getByRole('button', { name: 'Close' }).click()
    const said = await Promise.all([mia, jon].map(async (p) => { const t = (await p.ask('community/messages/threads')).items.find((x) => x.people[0]?.handle === h('rob')); return (await p.ask('community/messages/messages', t.id)).items.map((m) => m.text).filter((x) => /ten past six|Yours/.test(x)) }))
    // Shut and opened again, the words are there; the next line begins without them.
    await page.reload(); await rows.nth(2).waitFor(); return JSON.stringify(said) === JSON.stringify([['At ten past six. Yours is C6.'], ['At ten past six. Yours is C3.']]) || JSON.stringify(said)
  })
  await line('answered, it waits no more', async () => { const t = (await rob.ask('community/messages/threads')).items.find((x) => x.people[0].handle === h('jon')); await rob.ask('community/messages/send', t.id, { key: `drivers-a-${salt}`, text: '0.6, cold.' }); await page.waitForFunction(() => document.querySelectorAll('.dv').length === 3 && !document.body.innerText.includes('Which tyre pressure')) })
  await line('two of them beside each other', async () => { await on('button', 'Compare two of them').click(); await rows.nth(1).getByRole('button').click(); await rows.nth(0).getByRole('button').click(); await page.waitForURL(/#\/compare/) })
  await line('off the list again from the driver’s own page', async () => { await go(`#/u/${h('eve')}`); await on('button', /^More about/).first().click(); await sheet.getByText('Take off my drivers').click(); await page.getByText(`${h('eve')} is off your list`).waitFor(); return (await rob.ask('community/drivers/myPeople')).length === 2 })

  await line('no corner chooses itself: a tip where the page happened to begin asks where to', async () => {
    await go(`#/review/${q.id}`); await page.getByRole('textbox', { name: /^Note at C/ }).fill('Look further ahead'); await on('button', 'Send review, 1 note').click()
    await page.getByText(/^Where should mia_.* begin\? Choose a corner, then send\.$/).waitFor(); await shot('where'); return !(await mia.ask('community/reviews/reviewRequest', q.id)).reviews.length || 'it went out'
  })
  await line('and what the line says is where it begins', async () => {
    await on('textbox', 'The review in one sentence').fill('Turn 2 first'); await page.getByText(/reads “C2: work on this first”/).waitFor(); await on('button', 'Send review, 1 note').click(); await page.locator('.rv-went').waitFor()
    const { reviews } = await mia.ask('community/reviews/reviewRequest', q.id); return reviews[0].first === 2 || String(reviews[0].first)
  })
  await line('what they were told stands with them, and of who was told nothing that too', async () => { await go('#/drivers'); await page.reload(); await rows.filter({ hasText: h('mia') }).getByText('No lap since', { exact: true }).waitFor(); await rows.filter({ hasText: h('jon') }).getByText('Nothing from you yet').waitFor(); await shot('told') })
  await line('nobody on it, and a review written: the way is there all the same, and goes where it is not wanted', async () => {
    for (const x of ['mia', 'jon']) await rob.ask('community/drivers/keepDriver', h(x), false)
    await go('#/me'); await way().getByText('Those you look after, on one page').waitFor(); await way().click(); await on('button', 'Not for me').click(); await page.locator('.myt li').first().waitFor(); await page.waitForTimeout(900); return !(await way().count()) || 'it is there still'
  })
  await line('nor where somebody answered before: their first corner is not one’s own', async () => {
    const two = await jon.ask('community/reviews/askReview', { postId: his.id, ask: 'And mine?', corners: [], to: { handles: [h('rob'), h('mia')] }, key: `drivers-ask2-${salt}` })
    await mia.ask('community/reviews/sendReview', two.id, { key: `drivers-rv-${salt}`, notes: [{ atM: 40, kind: 'try', text: 'Brake once.' }], first: 1, summary: '' })
    await go(`#/review/${two.id}`); await page.getByText('Brake once.').first().waitFor(); await on('radio', 'Write yours').click(); const note = page.getByRole('textbox', { name: /^Note at C\d/ }) /* pressed before the laps are there it begins where the most is lost, and after them at the corner that is lit */; await note.fill('Look further ahead'); await on('button', 'Send review, 1 note').click()
    await page.getByText(/^Where should jon_.* begin\? Choose a corner, then send\.$/).waitFor(); await note.fill('')
    const first = page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first(); await first.click(); await page.waitForTimeout(1500); return (await first.getAttribute('aria-checked')) === 'true' || 'the corner that was pressed is not any more'
  })
  await line('another one in the same browser sees nothing of it; three pairs of others beside each other, and they have a way of their own', async () => {
    await rob.ask('community/drivers/keepDriver', h('mia'), true)
    await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('eve')); await page.goto('about:blank'); await page.goto(`${BASE}/#/me`); await page.getByText(`@${h('eve')}`).first().waitFor(); await page.waitForTimeout(1200)
    if (await way().count()) return 'the way of one is shown to another'
    for (const [a, b] of [[own, hers], [hers, his], [own, his]]) { await go(`#/compare/${a.id}/${b.id}`); await page.waitForTimeout(1500) }
    await go('#/me'); await way().getByText('Those you look after, on one page').waitFor()
  })
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
