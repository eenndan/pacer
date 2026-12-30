// What somebody without a camera is told between two heats (SRV-101, docs/walks/2026-12-30-beginner.md): one corner where one stands out of others' laps, none where none does or few drove, and never anything of the reader.
// PACER_SERVER=http://localhost:8787 node scripts/online/begins.mjs [folder for pictures]
import { chromium } from 'playwright'
import { as, BASE, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const run = Math.random().toString(36).slice(2, 8), shots = process.argv[2], drive = await sampleDrive(), T = drive.trace, n = T.t.length
let bad = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }
/** The sample's lap, slower by `more` seconds in one piece of it, which begins at `from`. */
const slower = (more, from) => { const a = Math.round(from * n), b = Math.round((from + 0.12) * n), f = 1 + more / (T.t[b] - T.t[a]), t = T.t.map((v, i) => Math.round((v + more * Math.min(1, Math.max(0, (T.t[i] - T.t[a]) / (T.t[b] - T.t[a])))) * 1000) / 1000), speed = T.speed.map((v, i) => (i > a && i <= b ? Math.round((v / f) * 100) / 100 : v)); return { ...T, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const people = await Promise.all(Array.from({ length: 13 }, (_, i) => as(`bg_${i}_${run}`))), [pat, ...drivers] = people; await monthOld(...people)
const share = (who, more, name, from = 0.42) => { const trace = slower(more, from); return who.ask('social/share', { track: { name }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
const first = await share(drivers[0], 0, `Begins ${run}`); for (const [i, d] of drivers.slice(1).entries()) await share(d, 0.15 * (i + 1), `Begins ${run}`)
const late = await share(drivers[0], 0, `Later ${run}`, 0.7); for (const [i, d] of drivers.slice(1).entries()) await share(d, 0.15 * (i + 1), `Later ${run}`, 0.7)
const few = await share(pat, 0, `Hardly ${run}`)
const club = await pat.ask('social/makeClub', { name: `Beginners ${run}`, about: '', homeTrackId: first.track.id }), other = await pat.ask('social/makeClub', { name: `Late ${run}`, about: '', homeTrackId: late.track.id }), small = await pat.ask('social/makeClub', { name: `Few ${run}`, about: '', homeTrackId: few.track.id })
for (const d of drivers) await d.ask('social/joinClub', club.id, true)
const race = `rc-begins-${run}-aaaa`; await pat.ask('more/races/put', club.id, race, [{ k: 'day', title: 'Evening race', on: new Date().toISOString().slice(0, 10), heats: 2 }, { k: 'driver', id: '14', kart: '14', name: 'Somebody New' }, { k: 'time', driver: '14', heat: 1, ms: 48412 }], `begins-${run}`)
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })
try {
  const phone = async (who) => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); if (who) await c.addCookies([{ name: who.cookie().split('=')[0], value: who.cookie().split('=').slice(1).join('='), url: BASE }]); const p = await c.newPage(); p.setDefaultTimeout(30_000); return p }
  const asks = async (p, at) => { await p.goto(`${BASE}/${at}`); await p.getByRole('button', { name: 'Where can I get quicker?' }).click(); const s = p.locator('dialog.k-sheet').last(); await s.locator('.fc ol').waitFor(); return s }
  const p = await phone(), s = await asks(p, `#/club/${club.id}`), text = await s.innerText()
  const at = Number(/Look at corner (\d+) first/.exec(text)?.[1]); await s.locator('.fc-pin.on').waitFor()
  ok('nobody signed in: one corner is named, and stands on the map', at > 0 && await s.locator('.fc-pin.on').innerText() === `Corner ${at}`, text)
  ok('by how much, and out of whose laps', /about 0\.\d s a lap/.test(text) && /12 drivers/.test(text), text)
  const later = await (await asks(await phone(), `#/club/${other.id}`)).innerText(), then = Number(/Look at corner (\d+) first/.exec(later)?.[1]); ok('where they lose it further round the lap, it is a later corner', then > at, `${at}, ${then}`)
  ok('what to do is said to be taught to all, and how the reader drives not to be known', /schools say this for any corner/.test(text) && /nobody can tell in which corner you lose/.test(text), text)
  if (shots) await p.screenshot({ path: `${shots}/begins.png` })
  const none = await (await asks(await phone(), `#/club/${small.id}`)).innerText(); ok('one driver there: no corner is named, and what is said is for every corner', /is not known yet/.test(none) && !/Look at corner/.test(none) && /Slow down before the corner/.test(none), none)
  const q = await phone(drivers[3]), own = await asks(q, `#/race/${race}`), said = await own.innerText(); ok('from a race, by who has a lap there: the way to their own corners', new RegExp(`Look at corner ${at} first`).test(said) && await own.getByRole('link', { name: 'see it corner by corner' }).count() === 1, said)
  const r = await phone(pat); await r.goto(`${BASE}/#/race/${race}`); await r.getByText('Somebody New').first().waitFor(); ok('who types the race has no such button in the way', await r.getByRole('button', { name: 'Where can I get quicker?' }).count() === 0)
} finally { await browser.close() }
console.log(bad ? `${bad} wrong` : 'all well'); process.exit(bad ? 1 : 0)
