// A club's evening, looked at from Los Angeles, Berlin and Auckland at 23:30 and 00:30 of the world's clock (SRV-99.39): PACER_SERVER=... node scripts/online/zones.mjs [folder for pictures]. Browser and server are both told
// that it is that time: "Today", whether they are asked if they come, whether who asked can remind the others, and what a new member finds. What the server says by itself: server/scripts/try/zones.mjs.
import { chromium } from 'playwright'
import { as } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], run = Date.now().toString(36).slice(-5), browser = await chromium.launch({ channel: 'chrome' }), DAY = 864e5, D0 = (Math.floor(Date.now() / DAY) + 2) * DAY, day = (n) => new Date(D0 + n * DAY).toISOString().slice(0, 10)
let bad = 0
const ok = (what, is, more) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || more === undefined ? '' : `: ${JSON.stringify(more).slice(0, 300)}`}`) }
const [boss, ann] = await Promise.all(['boss', 'ann'].map((x) => as(`zo_${x}_${run}`)))
/** One for each time: they are reminded once in twenty hours. */
const clubOf = async (name) => {
  const k = await boss.ask('social/makeClub', { name: `Evening ${name} ${run}` }); await ann.ask('social/joinClub', k.id)
  await boss.ask('more/clubs/tell', k.id, { text: 'Lights are on', on: day(0), at: '19:00' }); await boss.ask('more/clubs/tell', k.id, { text: 'And on Sunday', on: day(3) }); return k
}
const clubs = { '23:30': await clubOf('one'), '00:30': await clubOf('two') }; let club
const open = async (who, timezoneId, now, size = [390, 844]) => {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, timezoneId, extraHTTPHeaders: { 'X-Now': String(now) }, serviceWorkers: 'block' }), [name, value] = who.cookie().split('=')
  await c.addCookies([{ name, value: value.split(';')[0], url: BASE }])
  const p = await c.newPage(); p.setDefaultTimeout(20_000); await p.clock.setFixedTime(now); p.on('pageerror', (e) => ok('no error in the page', false, String(e)))
  await p.goto(`${BASE}/#/club/${club.id}`)
  return { c, p }
}
for (const [when, now] of [['23:30', D0 + DAY - 18e5], ['00:30', D0 + DAY + 18e5]]) for (const [zone, on] of [['America/Los_Angeles', true], ['Europe/Berlin', false], ['Pacific/Auckland', false]]) {
  club = clubs[when]
  const at = `${when}, ${zone.split('/')[1].replace('_', ' ')}`, { c, p } = await open(ann, zone, now), its = p.locator('.to-one').filter({ hasText: 'Lights are on' }), next = p.locator('.to-one').filter({ hasText: 'And on Sunday' })
  await next.waitFor(); await next.getByRole('group', { name: 'Do you come?' }).waitFor(); if (on) await its.getByRole('group', { name: 'Do you come?' }).waitFor()
  const is = { today: await its.getByText('Today, 19:00').count(), asked: await its.getByRole('group', { name: 'Do you come?' }).count() }
  ok(`${at}: ${on ? 'it is today, and they are asked whether they come' : 'it is over, and nobody is asked'}`, on ? is.today === 1 && is.asked === 1 : is.today === 0 && is.asked === 0, is)
  if (on) { await its.getByRole('button', { name: /^I'm coming/ }).click(); ok(`${at}: and that they come is taken`, await its.getByText('1 coming').waitFor().then(() => true, () => false)); await its.getByRole('button', { name: /^I'm coming/ }).click(); await its.getByText('1 coming').waitFor({ state: 'detached' }) }
  if (shots) await p.screenshot({ path: `${shots}/club-${when.slice(0, 2)}-${zone.split('/')[1]}.png` })
  await c.close()
  // Who asked: the others are reminded as long as it is to come.
  const b = await open(boss, zone, now), mine = b.p.locator('.to-one').filter({ hasText: 'Lights are on' })
  await b.p.locator('.to-one').filter({ hasText: 'And on Sunday' }).waitFor()
  if (on) {
    await mine.getByRole('button', { name: /no answer yet/ }).click(); const answer = b.p.waitForResponse((r) => r.url().endsWith('/clubs/remind')); await b.p.getByRole('button', { name: 'Remind them' }).click()
    // The page says "Reminded" as it is pressed, and takes it back if the server says no.
    const { error } = await (await answer).json()
    ok(`${at}: who asked can still remind them`, !error && await b.p.getByText('It is new in their Activity again.').isVisible(), error)
  } else ok(`${at}: who asked has nobody to wait for`, await mine.getByRole('button', { name: /no answer yet/ }).count() === 0)
  await b.c.close()
  // Who comes in now.
  const new_ = await as(`zo_${when.slice(0, 2)}${zone.slice(-3).toLowerCase()}_${run}`), x = await open(new_, zone, now)
  await x.p.getByRole('button', { name: /^Join/ }).first().click(); await x.p.locator('.to-one').filter({ hasText: 'And on Sunday' }).waitFor()
  await x.p.goto(`${BASE}/#/activity`); const line = x.p.getByRole('main').getByText(on ? 'Lights are on' : 'And on Sunday').first()
  ok(`${at}: a new member is told of ${on ? 'this evening' : 'the next one'}, and not of the other`, await line.waitFor().then(() => true, () => false) && await x.p.getByRole('main').getByText(on ? 'And on Sunday' : 'Lights are on').count() === 0)
  await x.c.close()
}
await browser.close()
process.exit(bad ? 1 : 0)
