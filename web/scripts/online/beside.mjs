// What stands between two people is in their conversation (SRV-101; docs/walks, "Between two people"): a review asked for and answered, a duel. Each line is something every coach or pupil looked for there. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/beside.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const drive = await sampleDrive(), names = ['rob', 'mia', 'jon', 'eve', 'old'], [rob, mia, jon, eve, old] = await Promise.all(names.map((x) => as(`${x}_${salt}`))), h = (x) => `${x}_${salt}`
await monthOld(rob, mia, jon, eve, old)
for (const p of [rob, mia, jon, eve, old]) await p.ask('social/setPrivacy', { messages: 'everyone' })
const lap = (who, f) => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `beside-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
}
const [, hers, , evil] = await Promise.all([lap(rob, 1.2), lap(mia, 1.22), lap(jon, 1.23), lap(eve, 1.24)])
const askFor = (who, id, ask, to) => who.ask('community/reviews/askReview', { postId: id, ask, corners: [], to, key: `beside-${ask.length}-${salt}` })
const q = await askFor(mia, hers.id, 'Where do I lose it?', { handles: [h('rob')] })
await askFor(eve, evil.id, 'And I, where do I lose mine?', { handles: [h('rob')] })
await old.ask('community/messages/startThread', [h('rob')]); await rob.ask('community/messages/startThread', [h('old')])   // opened, and nothing said

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage()
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h(who)); await page.reload()
  return { page, row: (x) => page.locator('a.ms-row', { hasText: h(x) }), go: (x) => page.evaluate((y) => { location.hash = y }, x), shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
}
try {
  const r = await person('rob')
  await r.go('#/messages')
  await line('who asked for a review is in the list, with the question, though no word was written', async () => { await r.row('mia').getByText('Asks for your review: Where do I lose it?').waitFor(); await r.row('mia').getByRole('img', { name: 'Waits for you' }).waitFor(); await r.shot('list') })
  await line('one only opened stands last, and as one where nothing was said', async () => { const all = await r.page.locator('a.ms-row').allInnerTexts(); return /Nothing said yet/.test(all.at(-1)) && all.at(-1).includes(h('old')) || all.join(' | ') })
  await line('and nobody hears that the list was looked at', async () => { const t = (await mia.ask('community/messages/threads')).items; return !t.length || JSON.stringify(t).slice(0, 200) })
  await line('in the conversation it stands with the question, and leads to it', async () => { await r.row('mia').click(); const x = r.page.locator('.ms-beside'); await x.getByText('Waits for you').waitFor(); await r.shot('asked'); await x.getByRole('link').click(); await r.page.waitForURL(new RegExp(`#/review/${q.id}`)) })
  await line('nor does Mia have a conversation of which nobody wrote a word', async () => { const m = await person('mia'); await m.go('#/messages'); await m.row('rob').getByText('No answer yet to your question').waitFor(); return await m.row('rob').count() === 1 || `${await m.row('rob').count()} rows` })

  await line('what was answered stands there word for word, for both', async () => {
    await rob.ask('community/reviews/sendReview', q.id, { key: `beside-rv-${salt}`, notes: [{ atM: 40, kind: 'try', text: 'Brake at the board, once.' }], first: 1, summary: 'The first corner' })
    await r.go('#/messages'); await r.row('mia').getByText('You: The first corner Brake at the board, once.'.replace('corner B', 'corner · B')).waitFor(); await r.row('mia').click(); await r.page.locator('.ms-beside.mine').getByText('Brake at the board, once.').waitFor(); await r.shot('answered')
    if (await r.page.getByText('Waits for you').count()) return 'it waits still'
    const m = await person('mia'); await m.go('#/messages'); await m.row('rob').click(); await m.page.locator('.ms-beside:not(.mine)').getByText('Brake at the board, once.').waitFor()
    await m.page.locator('.ms-beside:not(.mine)').getByRole('link').click(); await m.page.getByRole('button', { name: /^Write to rob/ }).click(); await m.page.waitForURL(/#\/messages\/./)
  })
  await line('words and the rest stand in the order they came', async () => {
    const th = await mia.ask('community/messages/startThread', [h('rob')]); await mia.ask('community/messages/send', th.id, { key: `beside-m-${salt}`, text: 'Thank you' })
    const all = r.page.locator('.ms-all'); await all.getByText('Thank you').waitFor(); await r.page.waitForTimeout(400)
    const t = await all.innerText(), at = ['Where do I lose it?', 'Brake at the board', 'Thank you'].map((x) => t.indexOf(x)); return (at[0] >= 0 && at[0] < at[1] && at[1] < at[2]) || at.join()
  })
  await line('a challenge is made from there, and stands there for both', async () => {
    await r.go('#/messages'); const th = await rob.ask('community/messages/startThread', [h('jon')]); await r.go(`#/messages/${th.id}`)
    await r.page.getByRole('button', { name: 'Attach a lap or a comparison' }).click(); await r.page.getByRole('dialog').getByRole('button', { name: /^Challenge jon/ }).click(); await r.page.locator('.du-form > .primary').click(); await r.page.waitForURL(/#\/duel\//)
    await r.go(`#/messages/${th.id}`); await r.page.locator('.ms-beside.mine').getByText('not answered yet').waitFor(); await r.shot('duel')
    const j = await person('jon'); await j.go('#/messages'); await j.row('rob').getByText('Challenges you to a duel at').waitFor(); const d = (await jon.ask('community/duels/duels', h('rob'))).find((x) => x.me === 'to'); await jon.ask('community/duels/answerDuel', d.id, true)
    await r.page.locator('.ms-beside').getByText(/^You lead|^Until|leads? by/).first().waitFor()
  })
  await line('whoever is muted or blocked is not in it by this way either', async () => { await rob.ask('social/block', h('eve')); await r.page.reload(); await r.go('#/messages'); await r.row('mia').waitFor(); await r.page.waitForTimeout(800); return !(await r.row('eve').count()) || 'they are' })
  await line('a conversation deleted does not come back by what was before, and by something new it does', async () => {
    await r.go('#/messages'); await r.row('jon').click(); await r.page.getByRole('button', { name: 'More about this conversation' }).click(); await r.page.getByRole('dialog').getByText('Delete conversation').click()
    await r.page.waitForURL(/#\/messages$/); await r.row('jon').waitFor({ state: 'detached' }); await r.page.waitForTimeout(1200); if (await r.row('jon').count()) return 'it is back'
    await askFor(jon, (await jon.ask('social/userLaps', h('jon'))).items[0].id, 'What about this one of mine?', { handles: [h('rob')] }); await r.row('jon').getByText('Asks for your review').waitFor()
  })
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
