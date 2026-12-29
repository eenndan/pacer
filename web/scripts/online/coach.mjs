// A coach of several, two of whom drove yesterday (SRV-97.33; docs/walks/2026-12-29-six-drivers.md): who has a new lap stands first, on Home too; what came of the last advice has the very figure its driver sees, what did not help as plain as what did; from there to their new lap, and on to the next.
// PACER_SERVER=http://localhost:8802 node scripts/online/coach.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), DAY = 864e5
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0, nth = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 14).join(' ')) } }
const at_ = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at_)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at_}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const drive = await sampleDrive(), h = (x) => `${x}_${salt}`, names = ['rob', 'mia', 'jon', 'ana', 'tom', 'eve'], w = Object.fromEntries(await Promise.all(names.map(async (x) => [x, await as(h(x))]))); await monthOld(...Object.values(w))
/** The corners of the sample's track that lose here, a little wider than they are. */
const C = { 1: [.12, .2], 5: [.51, .6], 7: [.695, .795] }, when = (d, hour) => new Date(Date.now() - d * DAY).setHours(hour, 0, 0, 0)
const lap = async (who, d, f, lose, conditions = 'Dry') => {
  const t0 = drive.trace, end = t0.t.length - 1, k = t0.t.map((_, i) => f * (1 + (Object.entries(lose).find(([c]) => i / end >= C[c][0] && i / end <= C[c][1])?.[1] ?? 0))), t = [0]; for (let i = 1; i <= end; i++) t.push(t[i - 1] + (t0.t[i] - t0.t[i - 1]) * k[i])
  const trace = { ...structuredClone(t0), t: t.map((x) => Math.round(x * 1000) / 1000), speed: t0.speed.map((v, i) => v / k[i]) }; delete trace.openMs; delete trace.drift; trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  const x = await w[who].ask('social/share', { key: `coach-${salt}-lap-${++nth}-walk`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Rental', conditions, caption: '', visibility: 'public' }), at = when(d, 12); await db(`UPDATE laps SET created_at = ${at}, open_at = ${at} WHERE id = '${x.id}'`); return x
}
const say = async (l, d, c, text) => { const q = await w.rob.ask('community/reviews/reviewLap', l.id, { key: `coach-${salt}-rv-${++nth}-walk`, notes: [{ atM: Math.round((C[c][0] + C[c][1]) / 2 * drive.trace.lengthM), kind: 'try', text }], first: c, summary: '' }); await db(`UPDATE reviews SET at = ${when(d, 20)} WHERE ask_id = '${q.id}'`); await db(`UPDATE review_asks SET at = ${when(d, 20)} WHERE id = '${q.id}'`) }
await lap('rob', 20, 1.15, {})
{ const a = await lap('mia', 8, 1.155, { 1: .13, 5: .08 }); await say(a, 8, 1, `@${h('mia')} Brake once in C1.`); await lap('mia', 1, 1.155, { 1: .01, 5: .08 }) }
let new_; { const a = await lap('jon', 22, 1.158, { 5: .11 }); await say(a, 22, 5, 'Stay wide into C5.'); await lap('jon', 15, 1.158, { 5: .11 }); await lap('jon', 8, 1.157, { 5: .108 }); new_ = await lap('jon', 1, 1.1581, { 5: .112 }) }
{ const a = await lap('ana', 6, 1.16, { 7: .1 }); await say(a, 5, 7, 'Earlier on the throttle.') }
{ const a = await lap('tom', 11, 1.175, { 7: .12 }); await say(a, 10, 7, 'Later by five metres.'); await lap('tom', 4, 1.32, {}, 'Wet') }
await lap('eve', 28, 1.19, { 1: .1 })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const phone = async (who) => { const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); page.setDefaultTimeout(15_000); page.on('pageerror', (e) => errors.push(`${who} ${e.message}`)); await page.goto(BASE); await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h(who)); await page.reload(); return page }
try {
  const page = await phone('rob'), go = (x) => page.evaluate((y) => { location.hash = y }, x), shot = async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png`, fullPage: true }) } }, card = (x) => page.locator('.dv', { hasText: h(x) }), home = async () => { await page.goto('about:blank'); await page.goto(BASE); await page.locator('.fd-feed').waitFor() }
  await line('who looks after nobody has nothing of it on Home', async () => { await home(); await page.waitForTimeout(1500); return !(await page.locator('a.fd-open[href^="#/drivers"]').count()) })   // nothing is to come: they have no list
  for (const x of names.slice(1)) await w.rob.ask('community/drivers/keepDriver', h(x))
  await line('who has a new lap stands first, with the day; who is waited for by nobody comes after', async () => {
    await go('#/drivers'); await card('jon').getByText('No gain', { exact: true }).waitFor(); await card('mia').getByText('Helped', { exact: true }).waitFor(); await shot('list'); const t = await page.locator('.dv').allInnerTexts(), at = (x) => t.findIndex((y) => y.includes(h(x)))
    return (at('mia') < 2 && at('jon') < 2 && at('tom') === 2 && at('ana') === 3 && at('eve') === 4 && ['mia', 'jon'].every((x) => /New lap yesterday/.test(t[at(x)])) && /Last lap on /.test(t[at('ana')])) || t.join(' | ')
  })
  ok('so many are counted over it', /^3 have a new lap/.test(await page.locator('.dv-due').innerText()), await page.locator('.dv-due').innerText())
  await line('rain, no lap since, and nothing said are each something else than no gain', async () => { await card('tom').getByText('Not known yet').waitFor(); await card('ana').getByText('No lap since', { exact: true }).waitFor(); await card('eve').getByText('Nothing from you yet').waitFor() })
  await line('what was said stands there, and not to whom', async () => { await card('jon').getByText(/Stay wide into C5\./).waitFor(); return !/“@/.test(await card('mia').innerText()) || 'the name stands before it' })
  for (const x of ['mia', 'jon']) await line(`the figure is the one that ${x} has on their own page`, async () => { const p = await phone(x); await p.evaluate(() => { location.hash = '#/me?progress' }); const s = p.locator('.cm-said .cm-what b').first(); await s.waitFor(); const theirs = await s.innerText(); await p.context().close(); const mine = await card(x).locator('.dv-told').first().innerText(); return mine.replace(/\s+/g, ' ').includes(theirs.replace(/\s+/g, ' ').replace('No gain there', 'No gain')) || `${theirs} | ${await card(x).locator('.dv-told').first().innerText()}` })
  await line('Home says it first, at once', async () => { await home(); const l = page.locator('a.fd-open[href^="#/drivers"]'); await l.getByText(/: new laps yesterday/).waitFor(); await shot('home'); const t = await l.innerText(); await l.click(); await card('jon').waitFor(); return (t.includes(h('mia')) && t.includes(h('jon')) && !t.includes(h('tom')) && /1 more/.test(t)) || t })
  await line('a press leads to their new lap, and not to an older, quicker one', async () => { await card('jon').getByRole('link', { name: 'Review the lap of yesterday' }).click(); await page.waitForURL((u) => u.hash.endsWith(new_.id)) })
  await line('that a note is kept is said in sight; and once it is sent the next one stands there', async () => {
    const f = page.getByRole('textbox', { name: /^Note at C/ }); await f.waitFor(); await page.getByLabel('Where this note stands').selectOption('5'); await page.getByRole('textbox', { name: /^Note at C5/ }).fill('Brake later into C5.'); await page.getByRole('button', { name: /^Add note at C5/ }).click(); await page.locator('.rw-kept').getByText('Added at C5: 1 note').waitFor()
    await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio', { name: 'C5' }).click(); await page.getByRole('button', { name: 'Send review, 1 note' }).click(); await page.locator('.rv-went').waitFor(); const x = page.getByRole('link', { name: /^Next: mia.*, new lap yesterday$/ }); await x.waitFor(); await shot('next'); await x.click(); await page.waitForURL(/#\/review\/lap(:|%3A)/, { timeout: 8000 }).catch(async () => { throw new Error(`at ${page.url()}: ${(await page.locator('main').innerText()).slice(0, 300)}`) })
  })
  await line('a word of minutes ago has not failed for three days', async () => { await go('#/drivers'); await card('jon').getByText('No lap since', { exact: true }).waitFor(); await shot('again'); const t = await card('jon').locator('.dv-told').innerText(); return (/Before: no gain/.test(t) && /Told today, first on /.test(t) && !/New lap/.test(await card('jon').innerText())) || t })
  await line('the quickest first is a press away', async () => { await page.getByText('Quickest first').click(); await page.locator('.dv-gap').first().waitFor(); return (await page.locator('.dv').first().innerText()).includes(h('mia')) })
  await line('another one in the same browser reads nothing of it', async () => { await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h('eve')); await home(); await page.waitForTimeout(1500); return !(await page.locator('a.fd-open[href^="#/drivers"]').count()) })   // nothing is to come: it is of who was here before
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
