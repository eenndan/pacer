// Three laps for the pupils of a coach (SRV-98): a collection begun from Create, the quickest of a track to choose from, a word to each, another one put first; told to a club once everybody may see it;
// and who says that they looked, which nobody else reads. PACER_SERVER=http://localhost:8787 node scripts/online/laid-out.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), g = await sampleDrive(), names = { robin: 'Robin', ana: 'Ana', ben: 'Ben', pia: 'Pia', otto: 'Otto', milo: 'Milo' }, P = {}, L = {}
let bad = 0, T
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
for (const k of Object.keys(names)) { P[k] = await as(`lo_${k}_${run}`); await P[k].ask('social/updateMe', { handle: `lo_${k}_${run}`, name: `${names[k]} ${run}`, bio: '' }) }
await monthOld(...Object.values(P))
// The quickest were there first: among the newest they came last.
for (const [k, s] of [['pia', 42.91], ['otto', 43.12], ['milo', 43.75], ['ana', 44.6], ['ben', 45.1]]) {
  const f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  L[k] = await P[k].ask('social/share', { track: T ?? { name: `Loop ${run}` }, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'public' }); T ??= { id: L[k].track.id }
}
const club = await P.robin.ask('social/makeClub', { name: `School ${run}`, about: '', homeTrackId: T.id }); for (const k of ['ana', 'ben']) { await P[k].ask('social/joinClub', club.id); await P[k].ask('social/follow', `lo_robin_${run}`, true) }

const browser = await chromium.launch({ channel: 'chrome', args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(BASE).hostname}`] })
const open = async (who, hash, size = { width: 390, height: 844 }, theme = 'light') => {
  const c = await browser.newContext({ viewport: size }), k = who.cookie(), i = k.indexOf('='); await c.addInitScript((t) => localStorage.setItem('pacer.theme', t), theme); await c.addCookies([{ name: k.slice(0, i), value: k.slice(i + 1), url: BASE }])
  const page = await c.newPage(); page.setDefaultTimeout(20_000); page.on('pageerror', (e) => ok('no error on the page', false, e.message)); await page.goto(`${BASE}/#/${hash}`); return page
}
const seen = (on, text) => on.getByText(text).first().waitFor().then(() => true, () => false), shot = async (p, n) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${n}.png` }) } }
try {
  const r = await open(P.robin, 'explore', { width: 1440, height: 900 }), top = r.locator('dialog').last(), who = () => r.locator('.cln-note b').allInnerTexts()
  await r.locator('.create').filter({ visible: true }).first().click(); await top.getByText('Put laps together').click(); await r.setViewportSize({ width: 390, height: 844 }); await top.getByLabel('Name').fill('Three to learn from'); await top.getByRole('button', { name: 'Create' }).click()
  const find = r.getByLabel('Find a lap'); await find.fill(`Loop ${run}`)
  ok('the quickest of that track, one a driver, before the newest', await seen(top, /Quickest at Loop/)); const rows = top.locator('.lr'); await rows.nth(2).waitFor()
  ok('in the order of their times', (await rows.allInnerTexts()).slice(0, 3).map((x) => /42.*910|43.*120|43.*750/s.exec(x.replace(/\s/g, ''))?.[0]).every(Boolean) && /910/.test((await rows.first().innerText()).replace(/\s/g, '')), (await rows.allInnerTexts()).slice(0, 3).join(' / ')); await shot(r, 'choose')
  for (const i of [0, 1, 2]) await rows.nth(i).click()
  await top.getByRole('button', { name: 'Done, 3 laps' }).click()
  await r.getByRole('button', { name: 'Say what to look at' }).nth(1).click(); await top.getByLabel('What to look at').fill('How late Otto turns in'); await top.getByRole('button', { name: 'Put it first' }).click()
  await r.waitForFunction(() => document.querySelector('.cln-note b')?.textContent.startsWith('1. Otto'))
  ok('another one first, with the word that was typed', (await who()).map((x) => x.split(' ')[1]).join() === 'Otto,Pia,Milo' && await seen(r.locator('.cln-item').first(), 'How late Otto turns in'), (await who()).join()); await shot(r, 'mine')
  const id = decodeURIComponent(r.url().split('/').at(-1))
  await r.getByRole('button', { name: 'Send', exact: true }).click(); await top.getByRole('button', { name: /^My followers/ }).click(); await seen(top, /Only your followers can open it/)
  ok('for followers alone: a club is not told of it, and it says who opens it', !(await top.getByRole('button', { name: `Tell School ${run}` }).count()) && await seen(top, /A club can be told of it once everybody can/) && await seen(top, /You see there who pressed it/)); await r.keyboard.press('Escape'); await top.waitFor({ state: 'detached' })
  await P.robin.ask('community/collections/putCollection', { id, title: 'Three to learn from', about: 'For Thursday', visibility: 'public' }); await r.reload(); await r.getByRole('button', { name: 'Send', exact: true }).click(); await top.getByRole('button', { name: `Tell School ${run}` }).click()
  await top.getByRole('button', { name: /^Send to 2 drivers/ }).click(); await r.getByText('Sent to everybody in the club').waitFor()

  const a = await open(P.ana, `club/${club.id}`, undefined, 'dark')
  ok('the club is told by a name, not by forty letters', await seen(a.locator('.to-one'), 'See the laps')); await a.locator('.to-one').getByText('See the laps').click()
  ok('in which order, and what to look at', await seen(a, 'In the order Robin put them') && await seen(a, 'How late Otto turns in')); await shot(a, 'theirs')
  await a.getByRole('button', { name: 'I looked at it' }).click(); ok('said, and who reads that', await seen(a, 'Robin sees that, and nobody else. Press again to take it back.'))
  const b = await open(P.ben, `collection/${id}`, { width: 1440, height: 900 }); await b.getByRole('button', { name: 'I looked at it' }).waitFor(); ok('nobody else reads it', !(await b.getByText(`Ana ${run}`).count())); await shot(b, 'theirs-wide')
  await r.goto(`${BASE}/#/collection/${id}`); ok('whose it is reads who said so', await seen(r.locator('.cln-looked'), `Ana ${run}`) && !(await r.locator('.cln-looked').getByText(`Ben ${run}`).count())); await r.locator('.cln-looked').scrollIntoViewIfNeeded(); await shot(r, 'who')
  await a.getByRole('button', { name: 'You said you looked at it' }).click(); await a.getByRole('button', { name: 'I looked at it' }).waitFor(); ok('taken back: by itself where it is open', await r.locator('.cln-looked').getByText('Nobody yet').waitFor().then(() => true, () => false))
  for (const x of [r, a, b]) ok('no wider than its window', await x.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
} catch (e) { ok('the walk went on', false, String(e.message).split('\n').slice(0, 4).join(' ')) }
await browser.close(); console.log(bad ? `${bad} failed` : 'all is well'); process.exit(bad ? 1 : 0)
