// Phone and laptop, one account (SRV-99.40): PACER_SERVER=... node scripts/online/devices.mjs [folder for pictures]. The laptop has "Edit profile" open since before the phone changed something in it: what each changed is there, and what
// both changed is said to the second, in the form, with their words still in it. And badges put away on each while neither had a line. What the server holds of each kind of form: server/scripts/try/devices.mjs.
import { chromium } from 'playwright'
import { BASE, as, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Date.now().toString(36).slice(-5), browser = await chromium.launch({ channel: 'chrome' }), pat = await as(`dv_${run}`)
let bad = 0
const ok = (what, is, more) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || more === undefined ? '' : `: ${JSON.stringify(more).slice(0, 300)}`}`) }
const until = async (f) => { for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (await f()) return true; return false }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
// In the rain, and at one track on more days than anybody: two badges.
const g = await sampleDrive(), share = (conditions, days) => pat.ask('social/share', { track: { name: `Devices ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions, caption: '', visibility: 'public' }).then((l) => db(`UPDATE laps SET created_at = created_at - ${days * 864e5} WHERE id = '${l.id}'`))
await share('Wet', 0); await share('Dry', 2)
const device = async (size) => {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, serviceWorkers: 'block' }), [name, value] = pat.cookie().split('=')
  await c.addCookies([{ name, value: value.split(';')[0], url: BASE }])
  const p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => ok('no error in the page', false, String(e)))
  await p.goto(`${BASE}/#/me`); await p.getByRole('button', { name: 'Edit profile' }).waitFor()
  return { c, p, form: async () => { await p.getByRole('button', { name: 'Edit profile' }).click(); const f = p.getByRole('dialog', { name: 'Edit profile' }); await f.getByLabel('Bio').waitFor(); return f } }
}
const phone = await device([390, 844]), laptop = await device([1440, 900]), save = (f) => f.getByRole('button', { name: 'Save', exact: true }).click(), me = () => pat.ask('social/me')

// ---- the form that was open since before
{
  const l = await laptop.form(), f = await phone.form()
  await f.getByLabel('Bio').fill('From the phone'); await save(f); await f.waitFor({ state: 'detached' })
  await l.getByLabel('Kart and engine').fill('X30'); await save(l); await l.waitFor({ state: 'detached' })
  const is = await me(); ok('what each of the two changed is there', is.bio === 'From the phone' && is.kart === 'X30', is)
}
{
  const l = await laptop.form(), f = await phone.form()
  await f.getByLabel('Bio').fill('Sundays at the club'); await save(f); await f.waitFor({ state: 'detached' })
  await l.getByLabel('Bio').fill('Thursdays in the rain'); await save(l)
  const line = l.getByRole('alert'); await line.waitFor(); const says = await line.innerText()
  ok('changed on both: the second is told what stands there now, and has their own words still', /bio is now “Sundays at the club”/.test(says) && await l.getByLabel('Bio').inputValue() === 'Thursdays in the rain' && (await me()).bio === 'Sundays at the club', says)
  if (shots) for (const [w, h] of [[1440, 900], [390, 844]]) for (const theme of ['light', 'dark']) { await laptop.p.setViewportSize({ width: w, height: h }); await laptop.p.evaluate((t) => { document.documentElement.dataset.theme = t }, theme); await laptop.p.waitForTimeout(400); await laptop.p.screenshot({ path: `${shots}/told-${w}-${theme}.png` }) }
  if (shots) await laptop.p.setViewportSize({ width: 1440, height: 900 })
  await save(l); await l.waitFor({ state: 'detached' }); ok('saved once more it is theirs', (await me()).bio === 'Thursdays in the rain')
}

const off = async () => (await pat.ask('more/kept/since')).records.find((r) => r.c === 'badge-off')?.v.off.length ?? 0
// ---- badges put away on each, without a line
{
  const sheet = async ({ p }) => { await p.goto(`${BASE}/#/me?progress`); await p.reload(); await p.getByRole('button', { name: /^Badges:/ }).first().click().catch(async (e) => { console.log('     page:', (await p.getByRole('main').innerText()).replace(/\s+/g, ' ').slice(0, 500), p.url()); throw e }); const s = p.getByRole('dialog', { name: 'Badges' }); await s.getByRole('button', { name: /^Show .* on my profile/ }).nth(1).waitFor(); return s }, a = await sheet(phone), b = await sheet(laptop), eyes = (s) => s.getByRole('button', { name: /^Show .* on my profile/ })
  await phone.c.setOffline(true); await laptop.c.setOffline(true)
  await eyes(a).nth(0).click(); await eyes(b).nth(1).click()
  await until(async () => await eyes(a).nth(0).getAttribute('aria-pressed') === 'false' && await eyes(b).nth(1).getAttribute('aria-pressed') === 'false')
  await phone.c.setOffline(false); await until(async () => await off() === 1); await laptop.c.setOffline(false)
  ok('one badge put away on each: both are, on the server', await until(async () => await off() === 2), await off())
  const both = async (s) => await eyes(s).nth(0).getAttribute('aria-pressed') === 'false' && await eyes(s).nth(1).getAttribute('aria-pressed') === 'false'
  ok('and on both devices', await until(async () => await both(a) && await both(b)))
}

// ---- the answer to one's own is lost, and one goes on
/** Taken by the server, and never answered. */
const lost = async (c, path) => { const n = { all: 0 }, f = async (r) => { n.all++; await r.fetch(); await r.abort() }; await c.route(path, f); return { n, over: () => c.unroute(path, f) } }
{
  const s = phone.p.getByRole('dialog', { name: 'Badges' }), eye = s.getByRole('button', { name: /^Show .* on my profile/ }).nth(0), pressed = () => eye.getAttribute('aria-pressed')
  // Shown again, and its answer is lost; then put away after all: and the other way about.
  await eye.click(); await until(async () => await off() === 1)
  const l = await lost(phone.c, '**/api/more/kept/put'); await eye.click(); await until(async () => l.n.all > 0 && await off() === 2); await eye.click(); await new Promise((r) => setTimeout(r, 1500)); await l.over()
  await phone.p.evaluate(() => dispatchEvent(new Event('online'))); ok('put away, its answer lost, and shown again: it is shown', await until(async () => await off() === 1), await off())
  await new Promise((r) => setTimeout(r, 1500)); ok('and stays so on the page', await pressed() === 'true', await pressed())   // nothing is to come: what the server has, down again
}
{
  // The page asks for 45 seconds before it gives up: its clock is moved on, a few times, for between two questions it waits.
  await phone.p.clock.install(); const givenUp = async (l, says) => { await until(async () => l.n.all > 0); for (let i = 0; i < 12 && !(await says.isVisible()); i++) { await phone.p.clock.fastForward(20_000); await new Promise((r) => setTimeout(r, 400)) } await says.waitFor() }
  await phone.p.goto(`${BASE}/#/me`); await phone.p.reload(); await phone.p.getByRole('button', { name: 'Edit profile' }).waitFor(); const f = await phone.form(), says = f.getByRole('alert')
  const l = await lost(phone.c, '**/api/social/updateMe'); await f.getByLabel('Bio').fill('Once'); await save(f); await givenUp(l, says); await l.over()
  const first = await says.innerText(); ok('the server had it, and its answer was lost', (await me()).bio === 'Once' && !/elsewhere/.test(first), first)
  await f.getByLabel('Bio').fill('Once more'); await save(f); const shut = await f.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false)
  ok('typed on and saved: one\'s own words are not somebody else\'s', shut && (await me()).bio === 'Once more', shut ? (await me()).bio : await says.innerText())
  if (!shut) await phone.p.reload()
  // And where the other device did change it since, it is said as before.
  const g = await phone.form(), m = await lost(phone.c, '**/api/social/updateMe'); await g.getByLabel('Bio').fill('Mine'); await save(g); await givenUp(m, g.getByRole('alert')); await m.over(); await pat.ask('social/updateMe', { handle: `dv_${run}`, name: (await me()).name, bio: 'Of the laptop' })
  await g.getByLabel('Bio').fill('Mine again'); await save(g); ok('changed on the other device after that: told', await until(async () => /now “Of the laptop”/.test(await g.getByRole('alert').innerText())) && (await me()).bio === 'Of the laptop')
}
await browser.close()
process.exit(bad ? 1 : 0)
