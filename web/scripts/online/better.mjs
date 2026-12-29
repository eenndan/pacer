// "Am I better now?" over a month (SRV-97.11; docs/walks/2026-12-28-better-now.md): one's own page, Progress, the coach's list and a review say one and the same, from the best of the first day in the same weather. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/better.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), DAY = 864e5
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const drive = await sampleDrive(), h = (x) => `${x}_${salt}`, [rob, mia, ana, leo, jon] = await Promise.all(['rob', 'mia', 'ana', 'leo', 'jon'].map((x) => as(h(x))))
await monthOld(rob, mia, ana, leo, jon)
let nth = 0
/** `lose`: [from, to, by how much] of the lap. */
const lap = async (who, f, lose, ago, conditions = 'Dry') => {
  const t0 = drive.trace, end = t0.t.length - 1, k = t0.t.map((_, i) => f * (lose && i / end >= lose[0] && i / end <= lose[1] ? 1 + lose[2] : 1)), t = [0]; for (let i = 1; i <= end; i++) t.push(t[i - 1] + (t0.t[i] - t0.t[i - 1]) * k[i])
  const trace = { ...structuredClone(t0), t: t.map((x) => Math.round(x * 1000) / 1000), speed: t0.speed.map((v, i) => v / k[i]) }; delete trace.openMs; delete trace.drift; trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  const x = await who.ask('social/share', { key: `better-${salt}-lap-${++nth}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions, caption: '', visibility: 'public' })
  // At noon, so that a walk after midnight finds the same days.
  const at = new Date(Date.now() - Math.floor(ago) * DAY).setHours(12, 0, 0, 0) - Math.round((ago % 1) * DAY); await db(`UPDATE laps SET created_at = ${at}, open_at = ${at} WHERE id = '${x.id}'`); return x
}
await lap(rob, 1.12, null, 40)
await lap(mia, 1.24, [0.1, 0.3, 0.09], 25.01); const first = await lap(mia, 1.225, [0.1, 0.3, 0.09], 25); await lap(mia, 1.33, null, 8, 'Wet'); const now = await lap(mia, 1.219, [0.1, 0.3, 0.03], 2)
await lap(ana, 1.35, null, 25, 'Wet'); await lap(ana, 1.211, null, 14); await lap(ana, 1.2105, null, 2)
const slow = await lap(leo, 1.6, [0.1, 0.3, 0.05], 3); await lap(jon, 1.65, null, 3)
const q = await mia.ask('community/reviews/askReview', { postId: first.id, ask: 'Where do I lose it?', corners: [], to: { handles: [h('rob')] }, key: `better-ask-${salt}` })
await rob.ask('community/reviews/sendReview', q.id, { key: `better-rv-${salt}`, notes: [{ atM: Math.round(0.02 * drive.trace.lengthM), kind: 'try', text: 'Look up at the line.' }, { atM: Math.round(0.165 * drive.trace.lengthM), kind: 'try', text: 'Brake once and later.' }, { atM: Math.round(0.165 * drive.trace.lengthM), kind: 'question', text: 'Which mark do you brake at?' }], first: 1, summary: '' })
await db(`UPDATE review_asks SET at = ${Date.now() - 24.5 * DAY} WHERE id = '${q.id}'`); await db(`UPDATE reviews SET at = ${Date.now() - 24 * DAY} WHERE ask_id = '${q.id}'`)
const again = await mia.ask('community/reviews/askReview', { postId: now.id, ask: 'Am I better now?', corners: [], to: { handles: [h('rob')] }, key: `better-ask2-${salt}` })
for (const x of ['mia', 'ana']) await rob.ask('community/drivers/keepDriver', h(x))
for (const p of [rob, mia]) await p.ask('social/setPrivacy', { messages: 'everyone' })
{ const t = await rob.ask('community/messages/startThread', [h('mia')]); await rob.ask('community/messages/send', t.id, { key: `better-sat-${salt}`, text: 'Are you coming on Saturday?' }); await mia.ask('community/messages/readThread', t.id, Date.now()) }
const by = `${(Math.round((first.lapTimeS - now.lapTimeS) * 1000) / 1000).toFixed(3)}\u00a0s quicker`

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage()
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h(who)); await page.reload()
  return { page, go: (x) => page.evaluate((y) => { location.hash = y }, x), shot: async (what) => { if (shots) { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${++n}-${what}.png`, fullPage: true }) } } }
}
try {
  const m = await person('mia'), of = m.page.locator('.soc-progress')
  await line('one’s own page: from the best of the first day in the same weather', async () => { await m.go('#/me'); await m.page.locator('.myt').getByText(`${by} than the one shared`).waitFor(); await m.shot('me') })
  await line('and Progress says the same', async () => { await m.go('#/me?progress'); await of.getByText(new RegExp(`^Best day, .*: ${by} than on .*, the first day$`)).waitFor() })
  await line('...what was advised, what became of it, and what is left', async () => { const s = of.locator('.cm-said'); await s.getByText(/quicker there since/).waitFor(); await s.getByText('Brake once and later.').waitFor(); if (await s.getByText('Look up at the line.').count()) return 'a tip of another place stands at C1'; await s.getByText(new RegExp(`^Still .* slower there than ${h('rob')}$`)).waitFor(); await m.shot('progress') })
  await line('...what was said and what each day had stays to be read, with its date', async () => { const s = of.locator('.cm-said'); await s.getByText('Helped', { exact: true }).waitFor(); await s.locator('.cm-story summary').first().click(); await s.locator('.cm-story ol').getByText(/^rob.* said: “Brake once and later\.”/).waitFor(); await s.locator('.cm-story ol .gain').first().waitFor(); await m.shot('story'); const t = await s.locator('.cm-story ol li').allInnerTexts(); return t.length >= 2 || t.join(' | ') })
  await line('...a day in the rain is held against no other', async () => (await of.locator('.cm-days').getByText('Wet, so not compared with a dry day').count()) === 1)
  await line('...and all laps are behind a press', async () => { if (await of.locator('canvas').count()) return 'the chart is there'; await of.getByText('All 4 laps').click(); await of.locator('canvas').waitFor() })
  await line('the review says the same of the same two laps', async () => { await m.go(`#/review/${q.id}`); await m.page.locator('.rb').getByText(by).waitFor() })
  await line('the coach is asked about the lap of now, chosen already, against their own', async () => { await m.page.getByRole('button', { name: /^Ask rob.* what next$/ }).click(); const s = m.page.getByRole('dialog'); await s.locator('.rq-card').getByText(h('rob')).first().waitFor(); await s.getByRole('button', { name: `Leave out ${h('rob')}` }).waitFor(); return !(await s.getByRole('button', { name: `Ask ${h('rob')}`, exact: true }).isEnabled()) || 'it can be sent without a question' })
  await m.page.keyboard.press('Escape')
  await line('a question inside a review can be answered, and is settled by it; before that it waits in Activity', async () => {
    await m.go('#/activity'); const w = m.page.getByRole('region', { name: 'Questions to you' }); await w.getByText('Which mark do you brake at?').waitFor(); await m.shot('waits'); await w.getByRole('button', { name: 'Answer' }).click()
    const s = m.page.getByRole('dialog'); await s.getByRole('textbox', { name: 'Your answer' }).fill('The board.'); await s.getByRole('button', { name: 'Send', exact: true }).click()
    await w.getByText('Which mark do you brake at?').waitFor({ state: 'detached' }); await w.getByText('Are you coming on Saturday?').waitFor(); await m.page.waitForTimeout(900); if (!(await w.getByText('Are you coming on Saturday?').count())) return 'what else was asked is gone with it'
    { const t = (await mia.ask('community/messages/threads')).items.find((x) => x.people[0].handle === h('rob')); await mia.ask('community/messages/send', t.id, { key: `better-yes-${salt}`, text: 'Yes, I am.' }) }
    await w.getByText('Nothing in your messages, reviews and duels waits for your answer.').waitFor(); return !!(await rob.ask('community/reviews/reviewRequest', q.id)).reviews[0].notes.find((n) => n.kind === 'question').done || 'the coach is not told'
  })
  await line('what was advised stands where one looks for what to work on, until it has helped', async () => { await m.go('#/me?goals'); await m.page.getByRole('region', { name: 'Next session' }).waitFor(); await m.page.waitForTimeout(1500); return !(await m.page.getByText('Brake once and later.').count()) || 'C1 has helped, and stands there' })
  const said = (await rob.ask('community/messages/messages', (await rob.ask('community/messages/threads')).items.find((t) => t.people[0].handle === h('mia')).id)).items.map((x) => x.text)
  ok('the answer has the question in front', said.includes('“Which mark do you brake at?” The board.'), said.join(' | '))

  const r = await person('rob')
  await line('the coach’s list says the same, and of rain against dry nothing', async () => {
    await r.go('#/drivers'); const row = (x) => r.page.locator('.dv', { hasText: h(x) }); await row('mia').getByText(`${by} than on`).waitFor(); await row('ana').getByText(/^No quicker than on .*, the first dry day \(.* was wet\), as far as GPS can tell$/).waitFor(); await r.shot('drivers')
  })
  await line('and who is asked "am I better now?" sees it beside the lap', async () => { await r.go(`#/review/${again.id}`); const s = r.page.locator('.cm-far'); await s.locator('> summary').getByText(`${by} than on`).waitFor(); await s.locator('> summary').click(); await s.getByText(/quicker there since/).waitFor(); await r.shot('asked') })
  await line('a row of the ranking is its driver’s lap, and the arrows compare', async () => {
    // The first below the podium, by the address of their page. jon is the slowest of all, a ranking shows 43 at first, and another walk goes on beside this one: with one driver more while the lap was looked at,
    // his row was behind "Show all" as the page was come back to (SRV-94). Nor the very first: when a walk beside this one takes a lap from the podium, that row goes up there, and has no arrows of this kind.
    await r.go(`#/track/${drive.track.id}`); const who = await r.page.locator('.bd-row:not(.me) a.bd-over').nth(3).getAttribute('href'), row = r.page.locator('.bd-row', { has: r.page.locator(`a[href="${who}"]`) }); await row.locator('.bd-go').click(); await r.page.waitForURL(/#\/lap\//); await r.page.goBack(); await row.locator('a.bd-to').click(); await r.page.waitForURL(/#\/compare\//); await r.page.goBack(); await r.page.locator('.bd-podium a.bd-two').first().click(); await r.page.waitForURL(/#\/compare\//)
  })
  await line('and what has not helped yet stands there, with its words, and leads to the review', async () => {
    await rob.ask('community/reviews/sendReview', again.id, { key: `better-rv2-${salt}`, notes: [{ atM: Math.round(0.165 * drive.trace.lengthM), kind: 'try', text: 'Throttle at the kerb.' }], first: 1, summary: '' })
    await m.page.reload(); await m.go('#/me?goals'); const a = m.page.locator('a.fd-open', { hasText: 'Throttle at the kerb.' }); await a.getByText(/^No lap here since\./).waitFor(); await m.shot('advised'); return (await a.getAttribute('href')) === `#/review/${again.id}` || await a.getAttribute('href')
  })
  await line('a review says against whom: against its writer, and against the quickest there', async () => {
    const k = await leo.ask('community/reviews/askReview', { postId: slow.id, ask: 'Is it turn 1?', corners: [], to: { handles: [h('mia')] }, key: `better-ask3-${salt}` }); await m.go(`#/review/${k.id}`); const c1 = m.page.locator('.rl-row').first()
    await m.page.getByText(new RegExp(`Beside it against .*, the quickest here, as .* own page has it\\.$`)).waitFor(); await c1.locator('.rl-q').waitFor(); await m.shot('against'); if (!/^C1/.test(await c1.innerText())) return `not the corner that was asked about first: ${await c1.innerText()}`
    const f = m.page.getByRole('textbox', { name: /^Note at C1/ }); await f.click(); await f.pressSequentially('Later.'); await m.page.waitForTimeout(600); return f.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e }).then((is) => is || 'something lies over the field')
  })
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
