// What calls somebody, on a phone with real clicks (SRV-99): PACER_SERVER=http://localhost:8787 node scripts/online/calls.mjs [folder for pictures]
// Pat rings the bell for Max and hears of a day of laps once; Max asks for a review, and the bell keeps a mark until it is given; Pat is away for a week and only a message gets through.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), PHONE = { width: 390, height: 844 }, WIDE = { width: 1440, height: 900 }
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const host = new URL(BASE).hostname, browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] }), errors = []
/** Somebody signed in. Their page is opened when it is their turn: five on Home at once, films and all, left a small machine no time for a picture of the first. */
async function person(name, viewport, theme = 'light') {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), handle = `calls_${name}_${salt}`
  await ctx.addInitScript((t) => localStorage.setItem('pacer.theme', t), theme)
  const page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${String(e.stack).split('\n').slice(0, 4).join(' ')}`))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${name} ${path}: ${a.error.message}`); return a.value }
  await ask('more/account/local', handle)
  const shot = async (n) => { if (!shots) return; await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${n}.png` }) }
  return { page, ask, handle, bell: () => page.locator('#nav .activity, #topbar .activity').first().getAttribute('aria-label'), go: (h) => page.goto(`${BASE}/${h}`), button: (n) => page.getByRole('button', { name: n }).first(), shot }
}
let step = ''
const now = (s) => { step = s; console.log(`     ${s}`) }, until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) if (await f()) return true; return false }
try {
  now('two drivers, and a lap')
  const pat = await person('pat', PHONE), max = await person('max', WIDE, 'dark')
  let given; for (let n = 1; !given; n++) { const l = await pat.ask('social/post', `s${n}`); if (!l.trace.logger) given = l }
  const lap = (who, by = 0, track = { name: `Calls ${salt}` }) => { const k = (given.lapTimeS + by) / given.lapTimeS; return who.ask('social/share', { track, lapTimeS: +(given.lapTimeS + by).toFixed(3), trace: { ...given.trace, t: given.trace.t.map((t) => +(t * k).toFixed(3)) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
  const first = await lap(max), there = { id: first.track.id }, sw = pat.page.getByRole('switch', { name: /Tell me of new laps/ })

  now('the bell for one driver')
  await pat.go(`#/u/${max.handle}`)
  const main = pat.page.getByRole('main'), follow = main.getByRole('button', { name: 'Follow', exact: true })
  await follow.waitFor()
  ok('no bell for somebody one does not follow', !(await sw.count()))
  await follow.click(); await sw.waitFor()
  ok('followed, it is there and off: nobody is told of what they did not ask for', !(await sw.isChecked()))
  await sw.click(); await pat.page.getByText(/^Activity tells you when .* shares laps$/).waitFor()
  await pat.shot('1-bell')
  await pat.page.reload(); await sw.waitFor()
  ok('rung, it stays so', await sw.isChecked())
  await pat.go('#/'); await lap(max, .5, there); await lap(max, .4, there)
  const calls = await until(async () => await pat.bell() === 'Activity, 1 new'); ok(`a new lap is on the bell while the page is open, and two are one (${await pat.bell()})`, calls)
  await pat.go('#/activity'); await main.getByText(/shared 2 laps, the last/).waitFor()
  await pat.shot('2-shared')

  now('what waits for an answer')
  await max.ask('community/reviews/askReview', { postId: first.id, ask: 'Where do I lose it?', to: { handles: [pat.handle] } })
  const waits = main.getByRole('region', { name: 'Waiting for your answer' })
  await waits.getByText('Where do I lose it?').waitFor()
  ok('it stands first, and once', await main.getByText('Where do I lose it?').count() === 1)
  await pat.shot('3-waits'); await pat.go('#/')
  ok('looked at, the number is gone and the bell says that somebody waits', await until(async () => await pat.bell() === 'Activity, 1 waiting for your answer'))
  await pat.shot('4-mark')

  now('opened again')
  // Whose badge is new is worked out of seven questions, for the bell alone: once in some hours, and not at each opening (SRV-99.38).
  {
    const asked = []; pat.page.on('request', (r) => { if (/\/api\/more\/circle\/badges$/.test(r.url())) asked.push(r.url()) })
    await pat.go('#/activity'); await pat.page.reload(); await until(async () => asked.length > 0, 12_000); await pat.page.waitForTimeout(3000)
    const first = asked.length; await pat.page.reload(); await main.waitFor(); await pat.page.waitForTimeout(12_000)   // nothing is to come: a question about badges
    ok(`opened again, nothing is asked about badges (${first}, then ${asked.length - first})`, asked.length === first)
  }

  now('away')
  await pat.go('#/activity'); await pat.page.getByRole('button', { name: 'What shows in Activity' }).click(); await pat.page.getByRole('button', { name: 'A week', exact: true }).click()
  await pat.page.getByRole('heading', { name: /^Away until/ }).waitFor()
  await pat.shot('5-away'); await pat.page.keyboard.press('Escape'); await main.getByText(/^Away until/).waitFor()
  await pat.go('#/'); await pat.page.waitForTimeout(2500)
  const mine = await lap(pat, 2, there); await max.ask('social/comment', mine.id, 'Which gear?')
  const thread = await max.ask('community/messages/startThread', [pat.handle]); await max.ask('community/messages/send', thread.id, { text: 'Back on Sunday?' })
  await pat.page.waitForTimeout(4000)
  ok('nothing calls: no number, no mark, no line on the page', await pat.bell() === null && !(await pat.page.locator('.k-toast').count()))
  ok('but a message, or that somebody asks to write one, does', await until(async () => /unread|asks to write/.test(await pat.page.locator('#nav .messages, #topbar .messages').first().getAttribute('aria-label') ?? '')))
  await pat.page.reload(); await pat.page.waitForTimeout(3500)
  ok('nor after the page was opened anew', await pat.bell() === null)
  await pat.go('#/activity'); await main.getByText('Which gear?').waitFor(); ok('it is all in the list', true)
  await max.ask('social/like', mine.id)
  await main.getByRole('button', { name: "I'm back" }).click(); await main.getByText(/^Away until/).waitFor({ state: 'detached' }); await pat.go('#/')
  ok('back, the bell counts again and somebody still waits', await until(async () => /waiting for your answer$/.test(await pat.bell() ?? '')))

  now('another device')
  await pat.go('#/activity'); await pat.page.getByRole('button', { name: 'What shows in Activity' }).click(); await pat.page.getByRole('button', { name: 'Two weeks' }).click(); await pat.page.keyboard.press('Escape'); await pat.page.waitForTimeout(3000)
  const two = await browser.newContext({ viewport: WIDE, storageState: await pat.page.context().storageState({ indexedDB: false }).then((s) => ({ cookies: s.cookies, origins: [] })) }), other = await two.newPage()
  await other.goto(`${BASE}/#/activity`)
  ok('they are away there too', await other.getByRole('main').getByText(/^Away until/).waitFor({ timeout: 15_000 }).then(() => true, () => false))
  if (shots) await other.screenshot({ path: `${shots}/6-desk.png` })

  now('the bell off')
  await pat.go(`#/u/${max.handle}`); await sw.waitFor(); await sw.click(); await pat.page.getByText(/^No more word of/).waitFor()
  ok('off, and still followed', !(await sw.isChecked()) && await main.getByRole('button', { name: 'Following', exact: true }).count() === 1)
  ok('no page is wider than its window', await pat.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
} catch (e) { bad++; console.log(`FAIL ${step}: ${e.message.split('\n').slice(0, 14).join(' | ')}`) }
if (errors.length) { bad++; console.log(`FAIL errors: ${errors.join('\n')}`) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
