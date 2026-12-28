// A club's day put on the Sunday of the week after, and the answer to it, with the keys alone and by what is said (SRV-105): PACER_SERVER=http://localhost:8787 node scripts/online/moved.mjs [folder for pictures].
// No click anywhere: Tab until the thing has the focus, counted, then a key.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), host = new URL(BASE).hostname
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] })
let bad = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }
async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', reducedMotion: 'reduce', extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${name} ${path}: ${a.error.message}`); return a.value }
  await ask('more/account/local', `${name}_${salt}`)
  const page = await ctx.newPage()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => ok(`${name}: no error in the page`, false, e.message))
  await page.addInitScript(() => { window.said = []; new MutationObserver((all) => { for (const m of all) { const t = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('[role=status], [role=alert], [aria-live=polite]')?.textContent.trim(); if (t) window.said.push(t) } }).observe(document, { subtree: true, childList: true, characterData: true }) })
  /** How many Tabs it is to `one`. */
  const to = async (one, most = 60) => {
    await one.waitFor()
    for (let i = 0; i <= most; i++) { if (await one.evaluate((e) => e === document.activeElement)) return i; await page.keyboard.press('Tab') }
    throw new Error(`Tab does not reach ${one}; it is at ${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120))}`)
  }
  return { page, ask, to, go: (at) => page.goto(`${BASE}/${at}`), press: async (one, key = 'Enter') => { const n = await to(one); await page.keyboard.press(key); return n }, shot: (n) => (shots ? page.screenshot({ path: `${shots}/${n}.png` }) : null) }
}
const later = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d }, iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, long = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(d)
try {
  const boss = await person('wil'), ann = await person('ann'), home = (await boss.ask('social/tracks'))[0], club = await boss.ask('social/makeClub', { name: `Kerbs ${salt}`, homeTrackId: home.id })
  await ann.ask('social/joinClub', club.id)
  const saturday = (6 - new Date().getDay() + 7) % 7 || 7, was = later(saturday), then = later(saturday + 8)
  const said = await boss.ask('more/clubs/tell', club.id, { text: 'Practice day', on: iso(was), at: '09:30', trackId: home.id }, crypto.randomUUID())
  await ann.ask('more/clubs/answer', said.id, { yes: true })

  await boss.go(`#/club/${club.id}`)
  const { page } = boss, set = page.getByRole('dialog', { name: 'Change it' }), month = set.locator('.to-month'), on = () => page.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent)
  await boss.press(page.getByRole('listitem').filter({ hasText: 'Practice day' }).getByRole('button', { name: 'Change', exact: true }))
  await set.waitFor()
  await boss.press(set.getByRole('button', { name: 'Another day' }))
  await boss.shot('1-month')
  ok('the month begins at the day that is chosen', await boss.to(month.getByRole('button', { name: long(was), exact: true })) <= 3)
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp')
  ok('up from there no day is come to that is over', await on() === long(later(0)), await on())
  await page.keyboard.press('End')
  const sunday = later((7 - new Date().getDay()) % 7)
  ok('End is the Sunday of that week', await on() === long(sunday), await on())
  for (let d = sunday; iso(d) < iso(then); d = new Date(d.getTime() + 7 * 864e5)) await page.keyboard.press('ArrowDown')
  ok('and down from it is the Sunday of the week after', await on() === long(then), await on())
  let weeks = 0, far = then
  while (far.getMonth() === then.getMonth()) { far = new Date(far.getTime() + 7 * 864e5); weeks++; await page.keyboard.press('ArrowDown') }
  ok('further down is the next month, with the focus on its day', await on() === long(far), await on())
  for (; weeks; weeks--) await page.keyboard.press('ArrowUp')
  ok('and up again', await on() === long(then), await on())
  await boss.shot('2-sunday-week')
  const before = month.getByRole('button', { name: 'The month before' }), turn = async (b) => { await b.focus(); await page.keyboard.press('Enter') }
  await turn(month.getByRole('button', { name: 'The month after' }))
  while (await before.isEnabled()) await turn(before)
  ok('back in this month, where there is none before it, the focus is on a day', await page.evaluate(() => !!document.activeElement.closest('.to-days')), await on())
  while (await on() !== long(then)) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Tab')
  ok('one Tab more is behind the month', !await month.evaluate((e) => e.contains(document.activeElement)), await on())
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter')
  await month.waitFor({ state: 'detached' })
  ok('it is chosen, and the focus is on it by its name', await page.waitForFunction(() => document.activeElement?.closest('dialog') && document.activeElement.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).then(() => true, () => false), await on())
  const tabs = await boss.press(set.getByRole('button', { name: 'Change it for everybody' }))
  ok('from there it is sent in eight Tabs and fewer', tabs <= 8, tabs)
  await set.waitFor({ state: 'detached' })
  await page.getByRole('listitem').filter({ hasText: 'Practice day' }).getByText(new RegExp(long(then).replace(' ', ',? '))).first().waitFor()
  ok('the focus is on something in the page', await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 5000 }).then(() => true, () => false))

  await ann.go('#/activity')
  await ann.press(ann.page.getByRole('link', { name: 'Answer' }).first())
  await ann.page.getByText('Do you still come?').waitFor()
  await ann.shot('3-moved')
  const come = ann.page.getByRole('group', { name: 'Do you come?' }).getByRole('button', { name: "I'm coming" })
  ok('who had said yes is asked once more, for the new day', await come.getAttribute('aria-pressed') === 'false')
  const near = await ann.press(come)
  ok('the answer is eight Tabs away and fewer', near <= 8, near)
  await ann.page.getByText('Do you still come?').waitFor({ state: 'detached' })
  ok('and it counts', (await boss.ask('more/clubs/posts', club.id)).items[0].day.yes === 1)
  ok('the focus is on the answer still', await come.evaluate((e) => e === document.activeElement))
} catch (e) { ok('to the end', false, e.message.split('\n').slice(0, 3).join(' ')) }
await browser.close()
console.log(bad ? `${bad} not well` : 'all well')
process.exit(bad ? 1 : 0)
