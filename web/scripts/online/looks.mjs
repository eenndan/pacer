// One's own page and a lap as others see them (SRV-102.8), with real clicks on a phone: what is there, that nothing can be done there and nothing of this browser is touched, and the way back. And where
// one chooses who sees a lap, that it says what that costs. PACER_SERVER=http://localhost:8787 node scripts/online/looks.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), h = (x) => `lks_${x}_${run}`
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
const [me, fan, far] = await Promise.all(['me', 'fan', 'far'].map((x) => as(h(x)))), g = await sampleDrive(); await monthOld(me, fan, far)
const share = (w, k, caption, visibility = 'public') => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask('social/share', { track: { name: `Looks ${run}` }, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility }) }
const until = async (f) => { for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (await f()) return true; return false }
const time = (p) => { const m = Math.floor(p.lapTimeS / 60); return `${m}:${(p.lapTimeS - 60 * m).toFixed(3).padStart(6, '0')}` }
const slow = await share(me, 5, 'slow one'), best = await share(me, 0, 'best one'), own = await share(me, 7, 'mine alone', 'private'); await share(fan, 2, 'of the fan'); await share(far, -2, 'quick'); await fan.ask('social/follow', h('me'))

const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), [k, v] = me.cookie().split('='); await ctx.addCookies([{ name: k, value: v, url: BASE }])
const page = await ctx.newPage(), errors = [], wrote = []; page.setDefaultTimeout(20_000); page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => { if (r.headers()['x-as'] === undefined && page.url().includes('?as=') && r.url().includes('/api/')) wrote.push(r.url()) })
const main = page.locator('main.soc'), sheet = page.locator('dialog.k-sheet').last(), bar = page.locator('#as'), shot = async (n) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${n}.png` }) } }
const has = (text, on = main) => on.getByText(text).first().waitFor().then(() => true, () => false), tile = (p) => page.locator(`main a[href*="${p.id}"]`).first()
// Not that the line here was a slow one (src/later.ts): the page measures it by itself, and a busy machine finds it slow in the middle of this.
const kept = (p) => p.evaluate(async () => JSON.stringify([Object.entries(localStorage).filter(([k]) => !/visit|example|line\.slow/.test(k)).sort(), (await indexedDB.databases()).map((d) => d.name).sort()]))
try {
  await page.goto(`${BASE}/#/me`); await has(new RegExp(`@${h('me')}`))
  const other = await ctx.newPage(); await other.goto(`${BASE}/#/me?laps`); await other.locator(`main a[href*="${own.id}"]`).first().waitFor(); await other.waitForTimeout(2500)
  const was = await kept(other); let began = 0; other.on('framenavigated', () => began++)

  await page.getByRole('button', { name: 'See it as others do' }).click(); await shot('choose')
  await sheet.getByRole('link', { name: /As anybody/ }).click(); await bar.waitFor(); await tile(best).waitFor(); await shot('anybody')
  ok('as anybody: the laps for everybody, and not one\'s own alone', await tile(slow).count() === 1 && await tile(own).count() === 0)
  ok('it says who sees it, and that one may follow', await has(/Who doesn’t follow you sees this/, bar) && await main.getByRole('button', { name: 'Follow', exact: true }).count() === 1)
  ok('it says that one lap is not among them', await has('1 of your 3 laps is not here', bar))
  ok('there is no navigation of one\'s own', !(await page.locator('#nav').isVisible()) && !(await page.locator('#topbar').isVisible()))
  await main.getByRole('button', { name: 'Follow', exact: true }).click(); ok('nothing is done there: it says so, and nobody is asked to sign in', await has(/You are only looking/, page.locator('body')) && await page.locator('dialog.k-sheet').count() === 0)

  await bar.getByRole('button', { name: 'A follower' }).click(); await page.waitForURL(/as=follower/); await tile(best).waitFor()
  ok('as a follower: "Following"', await main.getByRole('button', { name: /^Following/ }).count() === 1); await shot('follower')
  await tile(best).click(); await page.waitForURL(/#\/lap\//); await main.locator('.lp-act.like').waitFor()
  const like = main.locator('.lp-act.like'); await like.click(); await until(() => page.evaluate(() => document.querySelector('.lp-act.like')?.getAttribute('aria-pressed') === 'false'))
  ok('a like is not one', (await me.ask('social/post', best.id)).likeCount === 0)
  await page.evaluate((x) => { location.hash = `#/u/${x}` }, h('fan')); await page.waitForTimeout(600); await page.waitForURL(/#\/lap\//); ok('nor to somebody else\'s page', page.url().includes(best.id))
  await main.getByRole('button', { name: 'Send', exact: true }).waitFor(); await page.evaluate(() => { location.hash = '#/activity' }); await page.waitForURL(/#\/lap\//)
  ok('no other page is gone to', page.url().includes(best.id))
  await bar.getByRole('button', { name: 'Done' }).click(); await page.waitForURL((u) => !u.search); await page.locator('#nav').waitFor(); await main.getByText('best one').first().waitFor()
  ok('Done: the same lap, and it is one\'s own again', page.url().includes(`#/lap/${best.id}`) && await main.getByRole('button', { name: 'More', exact: true }).count() > 0)
  ok('the other tab heard nothing, and nothing of this browser is another', began === 0 && (await kept(other)) === was, `${began}\n${was}\n${await kept(other)}`)
  ok('every question said as whom it was asked', !wrote.length, wrote.join(' '))

  // ---- for followers only
  await main.getByRole('button', { name: 'More', exact: true }).click(); await sheet.getByRole('button', { name: /Who can see it/ }).click(); await shot('who')
  ok('where it is chosen it says what it costs', await has(/It is on no leaderboard, and others see the best of your public laps there/, sheet))
  await sheet.getByRole('button', { name: /^Followers/ }).click(); ok('and once it is done', await has(/It stays among your own times, and is on no leaderboard/, page.locator('body')))
  ok('it stays one\'s best', await until(() => page.evaluate(() => /Personal best/.test(document.querySelector('main.soc').innerText)))); await page.goto('about:blank'); await page.goto(`${BASE}/#/lap/${best.id}`)
  await main.getByText('Where it ranks').waitFor(); ok('where it ranks says that this one does not, and what others know of', await has(new RegExp(`Not this lap: only your followers see it. For others your best here is ${time(slow)}`))); await shot('ranks')
  await page.goto(`${BASE}/#/track/${best.track.id}`); ok('and so does the leaderboard', await has(new RegExp(`Your ${time(best)} is not in it: only your followers see that lap`))); await shot('board')
  await page.goto(`${BASE}/?as=anybody&of=${h('me')}#/lap/${best.id}`); ok('as anybody it is not there', await has(/isn't here|isn’t here|not here/i)); await shot('gone')
  await bar.getByRole('button', { name: 'A follower' }).click(); ok('as a follower it is', await has('best one'))

  // ---- who may write
  await page.goto('about:blank'); await page.goto(`${BASE}/#/me?privacy`); await page.getByRole('button', { name: /Who can message me/ }).click(); await sheet.getByRole('button', { name: /Only people I follow/ }).click(); await page.getByText('Only people I follow').first().waitFor()
  ok('only whom one follows may write', await until(async () => (await me.ask('social/privacy')).messages === 'only'))

  // ---- signed out in the meantime
  await me.ask('social/signOut'); await page.goto('about:blank'); await page.goto(`${BASE}/?as=follower&of=${h('me')}#/u/${h('me')}`); await page.waitForURL((u) => !u.search); ok('nobody signed out looks as anybody', true)
  ok('no error on the page', !errors.length, errors.join(' | '))
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false); await shot('broke') } finally { await browser.close() }
process.exit(bad ? 1 : 0)
