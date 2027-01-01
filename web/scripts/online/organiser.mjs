// What stopped whoever runs a club (SRV-104's list of what is dear, 8, 10, 16 and 18): a timekeeper's table with two heats, a day that is moved before anybody answered, who got quicker this year, and the race of a day that is planned.
// PACER_SERVER=http://localhost:8787 node scripts/online/organiser.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), h = (x) => `og_${x}_${run}`, NAMES = ['ruth', 'hana', 'milo', 'jon', 'far'], [ruth, hana, milo, jon, far] = await Promise.all(NAMES.map((x) => as(h(x)))), g = await sampleDrive(); await monthOld(ruth, hana, milo, jon, far)
let bad = 0, n = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
// On the first days of a year there are no days of this year to be held against each other (red on 1 January 2027): then these laps lie a few days ahead.
const gone = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 864e5), lead = Math.max(0, 4 - gone)
const share = async (w, s, track, ago = 0) => { const f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f), l = await w.ask('social/share', { track, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'public' }); if (ago) await db(`UPDATE laps SET created_at = ${Date.now() + (lead - ago) * 864e5} WHERE id = '${l.id}'`); return l }
await Promise.all([[ruth, 'ruth', 'Ruth'], [hana, 'hana', 'Hana'], [milo, 'milo', 'Milo'], [jon, 'jon', 'Jon']].map(([w, k, name]) => w.ask('social/updateMe', { handle: h(k), name: `${name} ${run}`, bio: '' })))
// The year begins on another day for each run: what is held against it lies in the last days that are of this year.
const span = Math.min(20, gone + lead - 1)
const one = await share(hana, 45.9, { name: `Loop ${run}` }, span), track = { id: one.track.id }
await share(hana, 44.1, track, 1); await share(milo, 43.4, track, span); await share(milo, 43.9, track, 1); await share(jon, 44.8, track, 2)
const club = await ruth.ask('social/makeClub', { name: `Organised ${run}`, about: '', homeTrackId: track.id }); for (const w of [hana, milo, jon]) await w.ask('social/joinClub', club.id)
const pad = (x) => String(x).padStart(2, '0'), iso = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }, race = `rc-${run}-organiser`
await ruth.ask('more/races/put', club.id, race, [{ k: 'day', title: 'December race', on: iso(0), heats: 2 }])
await ruth.ask('more/clubs/tell', club.id, { text: 'Practice', on: iso(5) })
await ruth.ask('more/clubs/planDay', club.id, { day: ['Rental', 'Dry', iso(9), iso(9)].reduce((a, b) => `${a}~${b}`, track.id), title: 'January practice' })
const day = (await ruth.ask('more/clubs/days', club.id))[0]

const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), errors = []
const phone = async (who, hash, size = { width: 390, height: 844 }) => { const c = await browser.newContext({ viewport: size, serviceWorkers: 'block' }), [name, value] = who.cookie().split('='); await c.addCookies([{ name, value, url: BASE }]); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${BASE}/${hash}`); return p }
const shot = async (p, what) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${++n}-${what}.png` }) } }, flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ')
const line = async (what, f) => { try { const is = await f(); ok(what, is === undefined || is === true, String(is)) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }

const page = await phone(ruth, `#/race/${race}`), main = page.locator('main.soc'), sheet = page.locator('dialog.k-sheet').last()
const TABLE = `Kart\tDriver\tHeat 1\tHeat 2\n12\tHana ${run}\t44.905\t44.105\n8\tMilo ${run}\t\t43.905\n32\tPia\t43.391\tDNS`
await line('a table with two heats: it is said that this is why, and nothing is guessed', async () => {
  await main.getByRole('radio', { name: 'Heat 2' }).or(main.getByRole('tab', { name: 'Heat 2' })).first().click(); await main.getByRole('button', { name: 'Paste a list' }).click(); await main.getByRole('textbox', { name: /^The list of heat 2/ }).fill(TABLE)
  await main.getByText('More than one time in a line').waitFor(); await shot(page, 'which'); return await main.getByRole('button', { name: /^Put in/ }).isDisabled() || 'it can be put in'
})
await line('the column is chosen by what stands in it, and its headings are no mistake', async () => {
  await main.getByRole('group', { name: /Which is heat 2/ }).getByRole('button', { name: 'Heat 2: 44.105' }).click(); await main.getByRole('button', { name: 'Put in 2 times' }).waitFor(); await shot(page, 'chosen'); const t = await flat(main.locator('.rd-list')); return !/could not be read/.test(t) || t
})
await line('and it is that heat, each time with whose it is', async () => {
  await main.getByRole('button', { name: 'Put in 2 times' }).click(); await main.getByText('43.905').first().waitFor()
  for (let i = 0; i < 40; i++) { const r = await ruth.ask('more/races/at', race), of = (d) => r.drivers.find((x) => x.id === d)?.name; if (r.times.length === 2) return r.times.map((t) => `${of(t.driver)?.split(' ')[0]} ${t.heat} ${t.ms}`).sort().join() === 'Hana 2 44105,Milo 2 43905' || JSON.stringify(r.times); await page.waitForTimeout(150) }
  return 'not there'
})
await line('a day that is moved before anybody answered: that nobody is told, before and after, with the way to tell them', async () => {
  await page.goto(`${BASE}/#/club/${club.id}`); await main.getByRole('button', { name: 'Change', exact: true }).first().click(); await sheet.getByRole('group', { name: 'Day' }).getByRole('button', { pressed: false }).first().click(); await sheet.getByText('Nobody has answered yet: as it is, nobody is told.').waitFor(); await shot(page, 'moved'); await sheet.getByRole('button', { name: 'Change it for everybody' }).click()
  await page.locator('.k-toast').getByRole('button', { name: 'Tell the club' }).click(); const box = sheet.getByRole('textbox').first(); await box.waitFor(); await shot(page, 'tell'); const t = await box.inputValue(); return /^Not on \w+day, .* any more: now on \w+day, /.test(t) || t
})
await page.keyboard.press('Escape')
await line('the page of a day that is planned begins its race, on that day', async () => {
  await page.goto(`${BASE}/#/clubday/${club.id}/${encodeURIComponent(day.day)}`); await page.reload(); await main.getByRole('button', { name: 'Add a race' }).click(); const d = await sheet.getByLabel('Day', { exact: true }).inputValue(); await shot(page, 'race'); if (d !== iso(9)) return d
  await sheet.getByLabel('Name').fill('January race'); await sheet.getByRole('button', { name: 'Begin' }).click(); await page.waitForURL(/#\/race\//); await page.goto(`${BASE}/#/clubday/${club.id}/${encodeURIComponent(day.day)}`); await main.getByText('January race').waitFor()
})
await line('and is no button for who does not run the club', async () => { const p = await phone(hana, `#/clubday/${club.id}/${encodeURIComponent(day.day)}`); await p.getByText('January race').waitFor(); return await p.getByRole('button', { name: 'Add a race' }).count() === 0 })
await line('who got quicker this year: by how much and since when; of who did not no name', async () => {
  const p = await phone(jon, `#/club/${club.id}?tab=ranking`), it = p.getByRole('region', { name: /^Who got quicker/ }); await it.scrollIntoViewIfNeeded(); await it.getByRole('listitem').first().waitFor(); await shot(p, 'quicker'); const t = await flat(it), rows = await it.getByRole('listitem').count(); return (rows === 1 && /Hana .*Best day, .*: 1\.800 s quicker than on .*, the first day/.test(t) && !/Milo/.test(t) && /One more was there this year and no quicker/.test(t) && /[Oo]ne .*one day/.test(t)) || `${rows}: ${t}`
})
await line('and to nobody outside the club', async () => { const p = await phone(far, `#/club/${club.id}?tab=ranking`); await p.getByText('Best laps of all time').waitFor(); await p.waitForTimeout(1500)   // nothing is to come: what must not come
  return await p.getByText('Who got quicker').count() === 0 && await far.fails('forbidden', 'more/clubs/came', club.id, track.id, 'Rental') })
if (shots) { const w = await phone(ruth, `#/club/${club.id}?tab=ranking`, { width: 1440, height: 900 }); await w.getByRole('region', { name: /^Who got quicker/ }).waitFor().catch(() => {}); await shot(w, 'wide') }
ok('no error on the page', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
