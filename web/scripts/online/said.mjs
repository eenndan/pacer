// "⋯" beside what somebody said under a comparison, in a duel, in a day, and beside their review (SRV-98), walked in the online build: PACER_SERVER=... node scripts/online/said.mjs [folder for pictures]
import { chromium } from 'playwright'
import { as, monthOld, sampleDrive, unbroken } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], run = Date.now().toString(36).slice(-6), h = (x) => `sw_${x}_${run}`, C = 'community/', [bad, bob] = await Promise.all(['bad', 'bob'].map((x) => as(h(x))))
await monthOld(bad, bob)
await unbroken(864e5, 30)   // a day is made of a lap that was driven on it
const given = await sampleDrive(), share = (who, more = {}) => who.ask('social/share', { track: { name: `Said ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more }), his = await share(bad), hers = await share(bob, { track: { id: his.track.id } })
await bad.ask('social/follow', h('bob')); await bob.ask('social/follow', h('bad'))
const from = Math.floor(Date.now() / 864e5) * 864e5, pair = await bob.ask(`${C}analyses/postAnalysis`, { a: his.id, b: hers.id, title: 'Two', text: '', notes: [], visibility: 'public' }), duel = await bob.ask(`${C}duels/askDuel`, { handle: h('bad'), trackId: his.track.id, vehicleClass: 'Senior', format: 'best', days: 7 }), day = await bob.ask(`${C}days/makeDay`, { key: `sw-${run}`, from, date: new Date(from).toISOString().slice(0, 10), trackId: his.track.id }), q = await bob.ask(`${C}reviews/askReview`, { postId: hers.id, vs: his.id, ask: 'Where?', to: { handles: [h('bad')] } })
await bad.ask(`${C}duels/answerDuel`, duel.id, true); await bob.ask(`${C}days/askToDay`, day.id, [h('bad')]); await bad.ask(`${C}days/joinDay`, day.id, true)
await bad.ask(`${C}analyses/commentAnalysis`, pair.id, 'Late on the brakes into the first one, and then the whole way round.'); await bad.ask(`${C}duels/sayInDuel`, duel.id, 'Rude in a duel'); await bad.ask(`${C}days/sayInDay`, day.id, 'Rude in a day'); await bob.ask(`${C}days/sayInDay`, day.id, 'My own')
await bad.ask(`${C}reviews/sendReview`, q.id, { notes: [{ atM: 20, kind: 'try', text: 'Rude note' }], first: 1, summary: 'Rude review' })
const browser = await chromium.launch({ channel: 'chrome' }), [name, value] = bob.cookie().split('=')
let bad_ = 0
const ok = (what, is) => { if (!is) bad_++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const at = { 'analysis-comment': `#/analysis/${pair.id}`, 'duel-word': `#/duel/${duel.id}`, 'day-word': `#/day/${day.id}`, review: `#/review/${q.id}` }, said = { 'analysis-comment': 'Late on', 'duel-word': 'Rude in a duel', 'day-word': 'Rude in a day', review: 'Rude review' }
await Promise.all([[390, 844, 'dark'], [390, 844, 'light'], [1440, 900, 'dark'], [1440, 900, 'light']].map(async ([width, height, theme]) => {
  const c = await browser.newContext({ viewport: { width, height } }), n = `${width}-${theme}`
  await c.addCookies([{ name, value, url: BASE }])
  const p = await c.newPage(); p.setDefaultTimeout(20000)
  for (const [kind, hash] of Object.entries(at)) try {
    await p.goto(`${BASE}/${hash}`); await p.reload(); await p.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
    const where = kind === 'review' ? p.locator('.ra-by') : p.locator('li', { hasText: said[kind] }).last(), dots = where.getByRole('button', { name: /^Mute, block or report/ })
    // A review's words stand there before its laps, and at a desk once more, in another place, as these come: what was there then is not what is pressed (SRV-104).
    if (kind === 'review') { await where.waitFor(); await p.waitForFunction(() => ![...document.querySelectorAll('main .k-skel')].some((e) => e.checkVisibility())) }
    await dots.waitFor(); await dots.scrollIntoViewIfNeeded()
    if (kind === 'day-word') ok(`${n} ${kind}: none beside one's own`, await p.locator('li', { hasText: 'My own' }).last().getByRole('button', { name: /^Mute/ }).count() === 0)
    ok(`${n} ${kind}: in the page, not over its edge`, await dots.evaluate((e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.width >= 32 && document.documentElement.scrollWidth <= innerWidth }))
    if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${kind}-${n}.png` }) }
    await dots.click()
    await p.getByRole('button', { name: kind === 'review' ? /^Report the review/ : /^Report the comment/ }).click()
    await p.getByLabel('Spam').check(); if (shots && kind === 'review') await p.screenshot({ path: `${shots}/sheet-${n}.png` })
    await p.getByRole('button', { name: 'Report', exact: true }).click()
    await p.getByText('Thank you. We will look at it.').waitFor()
    ok(`${n} ${kind}: reported`, true)
  } catch (e) { ok(`${n} ${kind}: ${String(e).slice(0, 200)}`, false); if (shots) await p.screenshot({ path: `${shots}/fail-${kind}-${n}.png` }) }
  await c.close()
}))
const all = await bob.ask('social/reports')
ok('each is among her reports as what it is', Object.keys(at).every((k) => all.some((r) => r.kind === k)))
await browser.close()
process.exit(bad_ ? 1 : 0)
