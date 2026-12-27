// A club is told something, and who comes on Saturday (SRV-97): node ../server/scripts/dev.mjs --port 8802 --state <folder>, then
// PACER_SERVER=http://localhost:8802 node scripts/online/club.mjs [folder for pictures]
// Its head, who has no lap, tells everybody and plans a day with its hour; a driver finds both in Activity on a phone, says they come, and the head sees who. A stranger sees neither. Half a minute.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, errors = []
const names = ['head', 'anna', 'bert', 'otto'], [head, anna, bert, otto] = await Promise.all(names.map((x) => as(`${x}_${salt}`)))
const club = await head.ask('social/makeClub', { name: `Winter Racers ${salt}`, homeTrackId: 'quillmere' })
await Promise.all([anna, bert].map((p) => p.ask('social/joinClub', club.id, true)))
await bert.ask('social/updateProfile', { name: 'Bert' }).catch(() => {})
const browser = await chromium.launch({ ...(process.env.PACER_CHROME ? { executablePath: process.env.PACER_CHROME } : { channel: 'chrome' }), headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who, viewport) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 }), page = await ctx.newPage()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  if (who) { await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `${who}_${salt}`); await page.reload() }
  return { page, on: (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first(), go: (h) => page.evaluate((x) => { location.hash = x }, h),
    shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/club${++n}-${what}.png` }) } } }
}
const saturday = new Date(Date.now() + ((6 - new Date().getDay() + 7) % 7 || 7) * 864e5), iso = `${saturday.getFullYear()}-${String(saturday.getMonth() + 1).padStart(2, '0')}-${String(saturday.getDate()).padStart(2, '0')}`
try {
  const [h, a, o] = await Promise.all([person('head', { width: 1440, height: 900 }), person('anna', { width: 390, height: 844 }), person('otto', { width: 390, height: 844 })])
  await h.go(`#/club/${club.id}`)
  await h.on('button', 'Tell everybody').click()
  await h.on('textbox', 'What everybody in the club should know').fill('Gates open at 8 on Saturday. Bring a rain set.')
  await h.shot('form')
  await h.page.getByRole('dialog').getByRole('button', { name: 'Tell everybody' }).click()
  await h.page.locator('.cb-words').getByText('Bring a rain set.').waitFor()
  ok('the head reads it on the club\'s page, and how many were told', /told 2 drivers/.test(await h.page.locator('.cb-words').innerText()), await h.page.locator('.cb-words').innerText())
  await h.on('button', 'New day').click()
  await h.page.getByLabel('Name').fill('Winter test')
  await h.page.getByLabel('From').fill(iso)
  await h.page.getByLabel('Starts at').fill('09:30')
  ok('the form says that everybody is told', await h.page.getByText('Everybody in the club is told, and can').isVisible())
  await h.shot('day-form')
  await h.on('button', 'Make the day').click()
  await h.on('heading', 'Who comes?').waitFor()
  await h.shot('day')

  await a.go('#/activity')
  await a.page.getByText(`told ${club.name}`).first().waitFor()
  await a.shot('activity')
  await a.on('link', 'Answer').click()
  await a.on('button', 'I’m coming').click()
  await a.on('heading', '1 coming').waitFor()
  ok('one who comes says so from Activity, and the hour is there', /09:30/.test(await a.page.locator('.cd-head').innerText()))
  await a.shot('coming')
  await h.on('heading', '1 coming').waitFor()
  await h.page.getByText('1 did not say yet').or(h.page.getByText('2 did not say yet')).first().waitFor()
  ok('its head sees it at once, without asking', (await h.page.locator('.cd-who').innerText()).includes(`anna_${salt}`), await h.page.locator('.cd-who').innerText())
  await h.shot('who')
  await a.go(`#/club/${club.id}`)
  await a.page.locator('.cb-words').getByText('Bring a rain set.').waitFor()
  ok('the day on the club\'s page says how many come', /1 coming/.test(await a.page.locator('.cb-days').innerText()))
  await a.shot('club')

  await o.go(`#/club/${club.id}`)
  await o.page.locator('.cb-days').waitFor()
  const seen = await o.page.locator('main, body').first().innerText()
  ok('a stranger sees the day, not who comes nor what was said', !/rain set|coming/i.test(seen) && /Winter test/.test(seen))
  await h.on('button', 'Take this day away').click()
  await a.go('#/activity')
  await a.page.getByText('called off Winter test').first().waitFor()
  ok('called off: whoever said yes reads it', true)
  await a.shot('off')
} catch (e) { ok('walked to its end', false, e.message.slice(0, 500)) }
ok('no error on any page', !errors.length, errors.join(' | '))
await browser.close()
await Promise.all([head, anna, bert, otto].map((p, i) => p.ask('more/account/close', `${names[i]}_${salt}`)))
process.exit(bad ? 1 : 0)
