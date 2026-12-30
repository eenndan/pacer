// A review as the driver who asked reads it, on a phone (SRV-97.8; docs/walks, "Who asked, and reads"): the newest answer first, who says what, the corner, its film, and what became of it. Each line is something three of three went looking for. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/answered.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const drive = await sampleDrive(), names = ['mia', 'rob', 'jon'], [mia, rob, jon] = await Promise.all(names.map((x) => as(`${x}_${salt}`))), h = (x) => `${x}_${salt}`
await monthOld(mia, rob, jon)
const lap = (who, f, more = {}) => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `answered-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
}
const hers = await lap(mia, 1.22), his = await lap(rob, 1.2), len = hers.trace.lengthM
const q = await mia.ask('community/reviews/askReview', { postId: hers.id, vs: his.id, ask: 'Where do I lose it?', corners: [], to: { handles: [h('rob'), h('jon')] }, key: `answered-${salt}` })
const answer = (who, first, summary, notes) => who.ask('community/reviews/sendReview', q.id, { key: `answered-${salt}-${summary.length}`, notes, first, summary }), read = async (who = mia) => who.ask('community/reviews/reviewRequest', q.id)
await answer(rob, 1, 'Begin at the start of the lap', [{ atM: Math.round(len * 0.164), kind: 'try', text: 'Go sooner.' }])
await line('no lap yet, no word of what became of it', async () => !(await read()).after)
// The weather, and which of them: the first one after was six seconds slower, in the wet, and stood there as what the advice had done.
await lap(mia, 1.1, { conditions: 'Wet' }); await lap(mia, 1.215)
const best = await lap(mia, 1.18); await lap(mia, 1.19)
await line('since then: her quickest in the same weather, not the next one and not the wet one', async () => { const a = (await read()).after; return a?.id === best.id || JSON.stringify(a) })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), page = await ctx.newPage()
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  await page.evaluate((x) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: x }) }), h(who)); await page.goto(`${BASE}/#/review/${q.id}`); await page.reload()
  return { page, main: page.getByRole('main'), shot: async (what) => { if (shots) { await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
}
try {
  const m = await person('mia'), top = async (l) => (await l.boundingBox()).y
  await line('what one is to do stands over the films, and map and curves are shut', async () => { await m.main.getByText('Go sooner.').first().waitFor(); const film = m.page.locator('.rs-player'); await film.waitFor(); await m.shot('one'); return await top(m.main.locator('.ra-first')) < await top(film) && !(await m.page.locator('.rs-chart').isVisible()) || 'it does not' })
  await line('"Did it work?": over the lap, by the quickest since', async () => { await m.main.getByRole('region', { name: 'Did it work?' }).getByText(new RegExp(`${(hers.lapTimeS - best.lapTimeS).toFixed(3)}\\ss quicker`)).waitFor() })
  await line('an answer that comes while one reads does not take the place of what one reads', async () => {
    await answer(jon, 2, 'No, the second one', [{ atM: Math.round(len * 0.9), kind: 'try', text: 'Between corners, perhaps.' }, { atM: Math.round(len * 0.268), kind: 'question', text: 'Do you lift?' }])
    const all = m.main.getByRole('group', { name: 'Answers, the newest first' }).getByRole('button'); await all.nth(1).waitFor()
    const says = await all.allInnerTexts(); await m.shot('two')
    return /jon[^]*Newest[^]*C2 first/.test(says[0]) && /rob[^]*C1 first/.test(says[1]) && await all.nth(1).getAttribute('aria-pressed') === 'true' && await m.main.getByText('Go sooner.').first().isVisible() || says.join(' | ')
  })
  await line('and who comes anew has the newest', async () => { await m.page.reload(); await m.main.getByText('No, the second one').waitFor(); return !(await m.main.getByText('Go sooner.').count()) || 'the old one is open' })
  await line('a press on a note has the film in sight, and its words under it', async () => {
    const note = m.main.getByRole('listitem').filter({ hasText: 'Between corners, perhaps.' }).getByRole('button', { name: /^Play/ }); await note.click(); await m.page.waitForTimeout(500); await m.shot('played')
    const y = await top(m.page.locator('.rs-player')), said = await m.page.locator('.rv-says').innerText()
    return y > -40 && y < 200 && /Between corners, perhaps\./.test(said) || `the film at ${Math.round(y)}, "${said}"`
  })
  await line('its corner is kept for the next session, with the words of who said it, and the keyboard goes on from there', async () => {
    await m.main.getByRole('button', { name: /^rob/ }).click(); await m.main.getByRole('button', { name: 'Keep C1 for next session' }).click()
    const see = m.main.getByRole('link', { name: 'See what is kept' }); await see.waitFor(); if (!(await see.evaluate((e) => e === document.activeElement))) return 'the focus is lost'
    await see.click(); await m.page.waitForURL(/#\/card/); await m.shot('card'); await m.main.getByText('C1', { exact: true }).first().waitFor()
    // The words come a moment after the corner's name: read at once they were not there yet, on web/main too with a quarter of a processor (SRV-100).
    return await m.page.waitForFunction(() => /Go sooner\./.test(document.querySelector('main').innerText + [...document.querySelectorAll('main textarea, main input')].map((e) => e.value).join(' ')), null, { timeout: 10_000 }).then(() => true, () => 'without his words')
  })
  const r = await person('rob')
  await line('whoever answered reads that it was not said yet, then that it was tried and helped', async () => {
    await r.main.getByText(`${h('mia')} has not said whether it was tried.`).waitFor(); await r.shot('wrote')
    const v = (await read()).reviews.find((x) => x.by.handle === h('rob')); await mia.ask('community/reviews/noteDone', v.notes[0].id, true); await mia.ask('community/reviews/markHelped', v.id, true)
    await r.main.getByText(`${h('mia')} says it helped. ${h('mia')} has tried it.`).waitFor().catch(async () => { throw new Error(await r.page.locator('.ra-became').innerText()) }); await r.main.getByText(`${h('mia')} tried it`).waitFor()
  })
  await line('a third person reads neither', async () => { const j = await person('jon'); await j.main.getByRole('button', { name: /^rob/ }).click(); await j.main.getByText('Go sooner.').first().waitFor(); return !(await j.main.getByText(/tried it/).count()) || 'told' })
} catch (e) { ok('the walk came to its end', false, e.message.split('\n').slice(0, 4).join(' ')) }
ok('no error on any page', !errors.length, [...new Set(errors)].join(' / '))
await browser.close()
process.exit(bad ? 1 : 0)
