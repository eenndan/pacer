// Notices on a device where Pacer is closed (SRV-99.37), walked in the online build: node scripts/online/phone.mjs [folder for pictures]. A server of its own with a key made up for this run.
// Chromium without a head gets no address from its maker, so one of this machine stands for it; the message is then laid into the worker as the browser would. On a real phone it was not tried.
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { own } from '../../../server/scripts/own.mjs'

const shots = process.argv[2], { port, start, end } = await own(), BASE = `http://localhost:${port}`, run = Date.now().toString(36).slice(-5), h = (x) => `ph_${x}_${run}`, rang = []
const PUSH_KEY = spawnSync(process.execPath, [fileURLToPath(new URL('../../../server/scripts/push_key.mjs', import.meta.url))], { encoding: 'utf8' }).stdout.trim()
const maker = createServer((q, r) => { rang.push(q.url); q.resume(); r.writeHead(201).end() })
await new Promise((yes) => maker.listen(0, '127.0.0.1', yes))
let bad = 0
const ok = (what, is, more) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || more === undefined ? '' : `: ${JSON.stringify(more)}`}`) }, /** A page that is loaded anew as it is read has no answer yet. */ until = async (f, n = 60) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch((e) => { if (!/Execution context was destroyed/.test(e.message)) throw e }); if (v) return v; await new Promise((r) => setTimeout(r, 250)) } return null }
process.env.PACER_SERVER = `http://127.0.0.1:${port}`
const browser = await chromium.launch({ channel: 'chrome' })
/** As a phone's own browser: `none`: an iPhone's, outside the Home Screen. */
const open = async (who, { none = false, deny = false, size = [390, 844], theme = 'dark' } = {}) => {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: size[0] < 500 })
  const [name, value] = who.cookie().split('=')
  await c.addCookies([{ name, value: value.split(';')[0], url: BASE }])
  if (!deny) await c.grantPermissions(['notifications'], { origin: BASE })
  await c.addInitScript(([none, deny, to, theme]) => {
    localStorage.setItem('pacer.theme', theme)
    if (none) { delete window.PushManager; Object.defineProperty(navigator, 'standalone', { value: false }); return }
    Object.defineProperty(Notification, 'permission', { get: () => (deny ? 'denied' : 'granted') }); Notification.requestPermission = async () => (deny ? 'denied' : 'granted')
    const K = 'test.sub', made = (key) => ({ endpoint: to, options: { applicationServerKey: Uint8Array.from(JSON.parse(key)).buffer }, unsubscribe: async () => { localStorage.removeItem(K); return true } })
    PushManager.prototype.getSubscription = async () => { const k = localStorage.getItem(K); return k ? made(k) : null }
    PushManager.prototype.subscribe = async (o) => { if (!o.userVisibleOnly) throw new DOMException('x', 'NotAllowedError'); const k = JSON.stringify([...new Uint8Array(o.applicationServerKey)]); localStorage.setItem(K, k); return made(k) }
  }, [none, deny, `http://127.0.0.1:${maker.address().port}/${h('ann')}`, theme])
  const p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => console.log('     page:', String(e).slice(0, 200))); p.on('console', (m) => m.type() === 'error' && console.log('     says:', m.text().slice(0, 200)))
  return { c, p, shot: async (n) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${n}-${size[0]}-${theme}.png` }) } } }
}
try {
  await start({ STAGE: 'local', mail: false })
  const { as } = await import('../../../server/scripts/client.mjs?phone'), [ann, ben] = await Promise.all(['ann', 'ben'].map((x) => as(h(x))))
  await ann.ask('social/follow', h('ben'))
  const club = await ben.ask('social/makeClub', { name: `Phone ${run}` }), driver = `${BASE}/#/u/${h('ben')}`

  // ---- a server without a key
  {
    const { c, p, shot } = await open(ann)
    await p.goto(driver)
    const bell = p.getByRole('switch', { name: /Tell me of new laps/ })
    await bell.click(); await p.getByText('Pacer sends no notices to your phone.').waitFor()
    ok('without a key it is said that there are none, and nothing can be switched on', !(await p.getByRole('switch', { name: /Notices on this device/ }).count()))
    await shot('none'); await bell.click(); await p.getByText(/^No more word of/).waitFor(); await c.close()
  }
  await start({ STAGE: 'local', mail: false, PUSH_KEY })

  // ---- where it can't be
  {
    const { c, p, shot } = await open(ann, { none: true })
    await p.goto(driver); await p.getByRole('switch', { name: /Tell me of new laps/ }).click()
    ok('an iPhone outside the Home Screen says what to do first', await p.getByText('put Pacer on your Home Screen first').waitFor().then(() => true, () => false))
    await shot('iphone'); await c.close()
  }
  {
    const { c, p, shot } = await open(ann, { deny: true })
    await p.goto(driver)
    const sw = p.getByRole('switch', { name: /Notices on this device/ })
    await sw.click(); await p.getByText('This browser keeps notices from Pacer').waitFor()
    ok('a browser that refuses: it says so, and the switch stays off', !(await sw.isChecked()) && !(await ann.ask('more/push/key', `http://127.0.0.1:${maker.address().port}/${h('ann')}`)).on)
    await shot('refused'); await c.close()
  }

  // ---- on, rung, opened
  const { c, p, shot } = await open(ann)
  await p.goto(driver)
  const sw = p.getByRole('switch', { name: /Notices on this device/ })
  await sw.click(); await p.getByText('This device tells you, also while Pacer is closed').waitFor()
  await shot('on')
  await p.reload(); await sw.waitFor()
  ok('switched on, and still on when the page is opened anew', await until(() => sw.isChecked()))
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)
  await ben.ask('more/clubs/tell', club.id, { text: 'Not for a screen that lies about', on: day }); await ann.ask('social/joinClub', club.id)
  ok('who joins a club is told of its next day on the device too', await until(() => rang.length === 1), rang)
  const cdp = await c.newCDPSession(p), regs = []
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => regs.push(...e.registrations)); await cdp.send('ServiceWorker.enable')
  const reg = await until(() => regs.find((r) => r.scopeURL.startsWith(BASE) && !r.isDeleted)), ring = () => cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE, registrationId: reg.registrationId, data: '' })
  const shown = () => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data.href, n.tag]))
  await ring()
  const [n] = await until(async () => { const all = await shown(); return all.length ? all : null }) ?? [[]]
  ok('it shows which club and which day, and not what was written', n?.[0]?.startsWith(`Phone ${run}: do you come on `) && n[1] === '' && !JSON.stringify(n).includes('lies about'), n)
  await ring(); await p.waitForTimeout(800)   // nothing is to come: a second notice beside the first
  ok('rung twice, one notice lies there', (await shown()).length === 1)
  const click = async () => { const [w] = c.serviceWorkers(); await w.evaluate(async () => { const [n] = await self.registration.getNotifications(); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n })) }) }
  await click()
  ok('pressed, the page that is open goes there, and the notice is gone', await until(async () => p.url().includes(`#/club/${club.id}`) && (await shown()).length === 0), p.url())
  await shot('club')
  // Somebody who is writing is asked first.
  await p.goto(`${BASE}/#/u/${h('ben')}`); await sw.waitFor(); await p.evaluate(() => { const t = document.createElement('textarea'); document.querySelector('main').append(t); t.focus() }); await p.keyboard.type('half a sentence'); await ring(); await until(async () => (await shown()).length); await click()
  ok('pressed while something is being written: the page stays, and says where to go', await p.getByRole('button', { name: 'Go to it' }).waitFor().then(() => p.url().includes('#/u/'), () => false), p.url())
  await p.reload()
  await ann.ask('social/seen', Date.now()); await ring()
  ok('with nothing new it says no more than that', await until(async () => (await shown())[0]?.[0] === 'Something new in Pacer'), await shown())

  await p.evaluate(() => localStorage.setItem('test.sub', JSON.stringify([4, ...Array(64).fill(7)]))); await p.goto(driver); await p.reload(); await sw.waitFor()
  ok('with another key than the host has now the switch is off, and on again it works', !(await sw.isChecked())); await sw.click(); await p.getByText('This device tells you, also while Pacer is closed').waitFor()

  // ---- and whose screen it is
  await ben.ask('more/clubs/tell', club.id, { text: 'x', on: new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10) }); await ring(); await until(async () => (await shown()).some((n) => /do you come on/.test(n[0])))
  {
    const signed = await c.cookies(); await p.goto(`${BASE}/#/me?privacy`); await p.reload(); await p.waitForTimeout(1500)   // nothing is to come: it stays for who it is of
    ok('a notice stays while its owner is signed in', (await shown()).length === 1, await shown())
    const eli = await as(h('eli')), [n, v] = eli.cookie().split('='); await c.addCookies([{ name: n, value: v.split(';')[0], url: BASE }]); await p.goto(`${BASE}/#/`); await p.reload()
    ok('with somebody else signed in it goes from the screen', await until(async () => (await shown()).length === 0), await shown())
    await ben.ask('social/follow', h('eli')); await ring()
    ok('and a ring that comes late says nothing of theirs either', await until(async () => (await shown())[0]?.[0] === 'Something new in Pacer'), await shown())
    // By the button, with one of theirs there.
    const lay = (to) => p.evaluate(async (to) => { const r = await navigator.serviceWorker.ready; await r.showNotification('Of somebody', { tag: 'pacer', data: { href: '#/activity', to } }) }, to), its = (await eli.ask('more/account/state')).me.id
    await lay(its); await p.reload(); await p.waitForTimeout(1500)   // nothing is to come: it is theirs
    ok('one of who is signed in now stays', (await shown()).length === 1, await shown())
    await lay('somebody-before'); await p.reload()
    ok('one of somebody before, that came as they left, goes as the page is opened', await until(async () => (await shown()).length === 0), await shown())
    await lay(its); await p.goto(`${BASE}/#/me?privacy`); await p.getByRole('button', { name: /^Sign out Your laps/ }).click()
    ok('signed out, none lies there', await until(async () => (await shown()).length === 0), await shown())
    await c.addCookies(signed); await p.goto(driver); await p.reload(); await sw.waitFor()
  }

  // The cookie went, and she signed in again: the worker says its address with the question, or the old session's ring would have no words.
  {
    const anew = await as(h('ann')), [n, v] = anew.cookie().split('='), [w] = c.serviceWorkers(); await anew.ask('social/seen', Date.now()); await ben.ask('more/clubs/tell', club.id, { text: 'x', on: new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 10) })
    await c.addCookies([{ name: n, value: v.split(';')[0], url: BASE }]); await w.evaluate((endpoint) => { PushManager.prototype.getSubscription = async () => ({ endpoint }) }, `http://127.0.0.1:${maker.address().port}/${h('ann')}`); await ring()
    ok('signed in anew after a cookie was lost, it still says what it is', await until(async () => /do you come on/.test((await shown())[0]?.[0] ?? '')), await shown())
  }

  // ---- in Activity's own settings, and off
  await p.goto(`${BASE}/#/me?privacy`); const there = p.getByRole('switch', { name: /Notices on this device/ }); await there.scrollIntoViewIfNeeded()
  await until(() => there.isChecked()); await shot('settings')
  await there.click(); await p.getByText('No more notices on this device').waitFor()
  ok('off in Settings: neither the server nor the browser has it any more', !(await ann.ask('more/push/key', `http://127.0.0.1:${maker.address().port}/${h('ann')}`)).on && await p.evaluate(() => localStorage.getItem('test.sub') === null))
  await c.close()
  for (const [size, theme] of [[[390, 844], 'light'], [[1440, 900], 'dark'], [[1440, 900], 'light']]) { const eve = await as(h(`${size[0]}${theme[0]}`)); await eve.ask('social/follow', h('ben')); await eve.ask('more/ties/bell', h('ben'), true); const x = await open(eve, { size, theme }); await x.p.goto(driver); await x.p.getByRole('switch', { name: /Notices on this device/ }).waitFor(); await x.shot('driver'); await x.p.goto(`${BASE}/#/me?privacy`); await x.p.getByRole('switch', { name: /Notices on this device/ }).scrollIntoViewIfNeeded(); await x.shot('settings'); await x.c.close() }
} finally { await browser.close(); await end(); maker.close() }
process.exit(bad ? 1 : 0)
