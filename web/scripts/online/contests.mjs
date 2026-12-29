// A challenge of a club says what one comes for (SRV-98): who won and by how much, with the way to tell the club; who takes part, what counts and who is told, unfolded; and to a driver which quicker lap of theirs is not in it, and why,
// which nobody else is told. PACER_SERVER=http://localhost:8787 node scripts/online/contests.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), DAY = 864e5, now = Date.now(), g = await sampleDrive(), names = { ruth: 'Ruth', hana: 'Hana', milo: 'Milo', pia: 'Pia' }, P = {}
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
for (const k of Object.keys(names)) { P[k] = await as(`cn_${k}_${run}`); await P[k].ask('social/updateMe', { handle: `cn_${k}_${run}`, name: `${names[k]} ${run}`, bio: '' }) }
await monthOld(...Object.values(P))
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`) }
const share = async (who, s, track, days = 0, visibility = 'public') => {
  const f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f), p = await who.ask('social/share', { track, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility })
  if (days) await db(`UPDATE laps SET created_at = created_at - ${days * DAY}, open_at = open_at - ${days * DAY} WHERE id = '${p.id}'`)
  return p
}
const { track } = await share(P.milo, 43.52, { name: `Loop ${run}` }, 12), T = { id: track.id }; await share(P.pia, 43.31, T, 11); await share(P.hana, 44.21, T, 11)
const club = await P.ruth.ask('social/makeClub', { name: `Cup ${run}`, about: '', homeTrackId: T.id }); for (const k of ['hana', 'milo', 'pia']) await P[k].ask('social/joinClub', club.id)
await db(`UPDATE club_members SET joined_at = joined_at - ${30 * DAY} WHERE club_id = '${club.id}'`)
const make = (title) => P.ruth.ask('social/makeChallenge', { title, trackId: T.id, vehicleClass: 'Rental', endsAt: now + 5 * DAY, clubId: club.id }), old = await make('The old one'), on = await make('The one that runs')
await db(`UPDATE challenges SET starts_at = ${now - 20 * DAY}, ends_at = ${now - 5 * DAY} WHERE id = '${old.id}'`); await db(`UPDATE challenges SET starts_at = ${now - DAY} WHERE id = '${on.id}'`)
await share(P.pia, 43.44, T); await share(P.hana, 44.05, T); await share(P.hana, 43.6, T, 0, 'followers'); await share(P.milo, 42.9, { name: `Loop ${run} long` })

const browser = await chromium.launch({ channel: 'chrome', args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(BASE).hostname}`] })
const open = async (who, hash, size = { width: 390, height: 844 }) => {
  const c = await browser.newContext({ viewport: size }), k = who.cookie(), i = k.indexOf('='); await c.addCookies([{ name: k.slice(0, i), value: k.slice(i + 1), url: BASE }])
  const page = await c.newPage(); page.setDefaultTimeout(20_000); page.on('pageerror', (e) => ok('no error on the page', false, e.message)); await page.goto(`${BASE}/#/${hash}`); return page
}
const seen = (on_, text) => on_.getByText(text).first().waitFor().then(() => true, () => false), shot = async (p, n) => { if (shots) await p.screenshot({ path: `${shots}/${n}.png`, fullPage: true }) }
try {
  const r = await open(P.ruth, `challenge/${old.id}`)
  ok('who won, and by how much, in one place', await seen(r.locator('.gr-won'), `0.210 s ahead of Milo ${run}`)); await shot(r, 'won')
  await r.getByRole('button', { name: 'Tell the club who won' }).click(); const words = r.locator('dialog textarea'); await words.waitFor()
  ok('the club is told it in words that are there', (await words.inputValue()).replace(/\s/g, ' ') === `The old one is over. Pia ${run} won, 0:43.310, 0.210 s ahead of Milo ${run}.`, await words.inputValue())
  await r.locator('dialog').getByRole('button', { name: /^Send to 3 drivers/ }).click(); await r.getByText('Sent to everybody in the club').waitFor()
  await r.goto(`${BASE}/#/club/${club.id}?tab=results`); ok('one that ended is among the results', await seen(r.locator('section[aria-labelledby="cl-over"]'), 'The old one'))
  await r.goto(`${BASE}/#/challenge/${on.id}`); await r.getByRole('button', { name: 'Edit' }).click(); ok('that its days stay is said, with what can be done', await seen(r, /You can end it now, and make another/))

  const h = await open(P.hana, `challenge/${on.id}`)
  ok('a quicker lap that is not in it, and why', await seen(h, 'is not in it: only your followers see it. Let everybody see it before the end, and it counts.')); await shot(h, 'not-in-it')
  ok('who takes part, another layout, and who is told: with nothing pressed', await seen(h, /Nobody signs up/) && await seen(h, /another layout, which is a track of its own/) && await seen(h, /when somebody gets ahead of them/))
  await h.getByRole('button', { name: 'Who can see it' }).click(); await h.locator('dialog').getByText('Public', { exact: true }).first().click()
  ok('seen by everybody it is in it, as was said', await seen(h, /You are 2nd of 2, 0\.160/) && await h.getByText('is not in it').waitFor({ state: 'detached' }).then(() => true, () => false))
  const m = await open(P.milo, `challenge/${on.id}`, { width: 1440, height: 900 })
  ok('one of the long layout: said to its driver', await seen(m, `is not in it: it is of Loop ${run} long, which is a track of its own.`)); await shot(m, 'layout')
  const p = await open(P.pia, `challenge/${on.id}`); await p.getByText(/Nobody signs up/).waitFor(); ok('and to nobody else', !(await p.getByText('is not in it').count()))
  for (const x of [r, h, m, p]) ok('no wider than its window', await x.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
} catch (e) { ok('the walk went on', false, String(e.message).split('\n').slice(0, 4).join(' ')) }
await browser.close(); console.log(bad ? `${bad} failed` : 'all is well'); process.exit(bad ? 1 : 0)
