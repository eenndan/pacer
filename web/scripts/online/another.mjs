// What one person began is not done as another, and what somebody shut out by staff sees (SRV-12), with real clicks: PACER_SERVER=http://localhost:8787 node scripts/online/another.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 8), mail = (n) => `an_${n}_${salt}@example.test`
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage()
page.setDefaultTimeout(20_000)
// Of each page: that it is about to begin anew (told as it is asked for), and that it has seen another address and done what it does then.
await ctx.addInitScript(() => { navigation.addEventListener('navigate', (e) => { if (e.navigationType === 'reload') window.__going = true }); addEventListener('hashchange', () => setTimeout(() => { window.__turned = true })) })
const errors = []
page.on('pageerror', (e) => { if (!String(e).includes('no such question')) errors.push(String(e.stack).split('\n').slice(0, 4).join(' ')) })
const sheet = page.locator('dialog.k-sheet'), button = (name, of = sheet) => of.getByRole('button', { name, exact: true })
const shot = async (name) => { if (shots) { await page.waitForTimeout(450); await page.screenshot({ path: `${shots}/${name}.png` }) } }
const ask = (path, ...args) => page.evaluate(async ([p, a]) => (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json(), [path, args])
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const enter = async (email) => { await sheet.getByLabel('E-mail').fill(email); await page.keyboard.press('Enter'); await button('Fill in').click() }
try {
  await page.goto(`${BASE}/#/`)
  await ask('more/account/local', `an_b_${salt}`)
  await db(`UPDATE users SET email = '${mail('b')}' WHERE handle = 'an_b_${salt}'`)
  await ask('more/account/local', `an_a_${salt}`)
  await db(`UPDATE users SET email = '${mail('a')}' WHERE handle = 'an_a_${salt}'`)
  await page.reload()
  const like = page.locator('.fd-like').first(), liked = async () => { const x = (await ask('social/feed')).value.items; return x.filter((p) => p.likedByMe).length }
  await like.waitFor()
  await page.waitForFunction(() => localStorage.getItem('pacer.online.who'))
  await page.waitForTimeout(1000)
  // The session is over, and the page does not know it.
  await page.context().clearCookies()
  await like.click()
  await enter(mail('b'))
  await sheet.waitFor({ state: 'detached' })
  await page.getByText('Somebody else is signed in now').waitFor()
  await shot('1-another')
  ok('what one began is not done as another, and is said', (await ask('social/me')).value.handle === `an_b_${salt}` && (await liked()) === 0)
  await page.context().clearCookies()
  await like.click()
  await enter(mail('b'))
  await sheet.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.fd-like')?.getAttribute('aria-pressed') === 'true')
  ok('as oneself it is done', (await liked()) === 1)

  // Two people at one browser: what one compared, and began to write, is not the other's.
  const two = (await ask('social/feed')).value.items, first = two[0], next = two.find((p) => p.id !== first.id && p.track.id === first.track.id) ?? two[1]
  const last = page.getByRole('heading', { name: 'Your last comparisons' }), started = async () => { await page.goto(`${BASE}/#/compare`); await page.reload(); await page.locator('.cv-card:not(:has(.k-skel))').first().waitFor(); await page.waitForTimeout(1500); return last.count() }
  /** Somebody else at this browser. The page they come upon begins anew by itself, once: at once where another tab learnt of it first and told, with the next address where it learnt by itself, and not at all where they
   *  were signed in by the time its script ran. Who is signed in stands in the store a moment before a page hears of it, so a walk that went by that and loaded it anew itself ran into the page's own start (#1695).
   *  So: the page has taken them in (its tab's own note), it was shown another address, and is not on its way out. */
  const settled = (p, of) => p.waitForFunction((of) => {
    if (window.__going || localStorage.getItem('pacer.online.who') !== of || sessionStorage.getItem('pacer.online.last') !== of) return false
    if (!window.__shown) { window.__shown = true; location.hash = location.hash === '#/about' ? '#/no/such/page' : '#/about' }
    return !!window.__turned
  }, of)
  /** From an empty page: nothing that it still does is in the way of what comes. */
  const anew = async (p) => { await p.goto('about:blank'); await p.goto(`${BASE}/#/`, { waitUntil: 'commit' }) }
  const beside = async (path, ...a) => { const r = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(a.map((v, i) => [i, v])) })).json(); if (r.error) throw new Error(r.error.message); return r.value }
  /** Who it is then. */
  const into = async (n, p = page) => { await p.goto('about:blank'); await beside('more/account/local', `an_${n}_${salt}`); const { id } = await beside('social/me'); await anew(p); await settled(p, id); await p.goto(`${BASE}/#/`); return id }
  await page.goto(`${BASE}/#/compare/${first.id}/${next.id}`)
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.compare.recent')))
  await page.evaluate(() => sessionStorage.setItem('pacer.typed.x', '{"text":"of b"}'))
  const drafts = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('pacer.typed.')).length)
  ok('what one compared is there again', (await started()) === 1 && (await drafts()) === 1)
  await into('a')
  ok('and not for somebody else at this browser, nor what was being typed', (await started()) === 0 && (await drafts()) === 0)
  await shot('3-compare')
  await into('b')
  ok('back again it is there', (await started()) === 1)
  // A lap from before there was a server: whoever brings it first has it.
  // Three seconds after the page is there, and after a line that is up already: news stays for six.
  const offered = (ms) => page.getByText('A lap is in this browser from before').waitFor({ timeout: ms }).then(() => true, () => false)
  await page.evaluate(() => new Promise((yes, no) => { const q = indexedDB.open('pacer', 4); q.onerror = no; q.onupgradeneeded = () => { for (const [n, keyPath] of [['sessions', 'id'], ['cache', 'id'], ['pbs', 'track'], ['social', 'id']]) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n, { keyPath }) }; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'); t.objectStore('social').put({ id: 'post:old1', post: { id: 'old1', createdAt: 1, caption: 'Old' } }); t.oncomplete = () => { q.result.close(); yes() }; t.onerror = no } }))
  await into('b')
  ok('a lap from before is offered', await offered(20_000))
  await page.reload()   // seen by nobody: a slow machine did so by chance in `into`, and it was never offered again
  ok('left as it came, it is offered again', await offered(20_000))
  await page.evaluate(() => localStorage.setItem(`pacer.online.brought:${localStorage.getItem('pacer.online.who')}`, '["old1"]'))
  await into('a')
  ok('and, brought by one, not to the other', !(await offered(12_000)))
  await into('b')
  // While one brings laps somebody else signs in, in another tab: nothing goes up in the other's name.
  const some = (await ask('social/feed')).value.items[0], shared = [], hold = {}, notMine = async () => (await ask('social/userLaps', (await ask('social/me')).value.handle)).value.items.length
  await page.evaluate((p) => new Promise((yes, no) => { localStorage.removeItem(`pacer.online.brought:${localStorage.getItem('pacer.online.who')}`); localStorage.removeItem('pacer.online.offered'); const q = indexedDB.open('pacer'); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'), s = t.objectStore('social'), { trace, lapTimeS, vehicleClass, conditions } = p; for (const id of ['old1', 'old2']) s.put({ id: `post:${id}`, post: { id, createdAt: 1, caption: id, trackId: p.track.id, trace, lapTimeS, vehicleClass, conditions } }); t.oncomplete = () => { q.result.close(); yes() }; t.onerror = no } }), some)
  page.on('request', (r) => { if (r.url().endsWith('/api/social/share')) shared.push(r.url()) })
  await into('b')
  await page.getByRole('button', { name: 'Bring your 2 laps' }).first().click()
  // The first goes; the second is held while its track is looked for.
  let looks = 0
  hold.on = new Promise((ok) => { hold.come = ok }); hold.go = new Promise((ok) => { hold.free = ok })
  await page.route('**/api/social/tracks', async (r) => { if (++looks === 2) { hold.come(); await hold.go } await r.continue() })
  await sheet.getByRole('button', { name: 'Bring 2 laps' }).click()
  await hold.on
  const oneWent = shared.length === 1 && (await notMine()) === 1, tab = await ctx.newPage()
  // Let go in the very moment somebody else is signed in, before this page has begun anew for it.
  const before = await page.evaluate(() => localStorage.getItem('pacer.online.who')), came = into('a', tab)
  await page.waitForFunction((was) => localStorage.getItem('pacer.online.who') !== was, before)
  hold.free()
  await came
  const brought = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('pacer.online.brought:'))))
  for (let i = 0; i < 100 && !Object.keys(await brought()).length; i++) await page.waitForTimeout(150)
  await page.waitForTimeout(3000)   // nothing is to come: one more of them, as theirs
  const marks = await brought()
  if (!oneWent || Object.values(marks).join() !== '["old1"]') console.log(`     ${shared.length} asked, ${JSON.stringify(marks)}, ${await sheet.textContent().catch(() => '')}`)
  ok('somebody else signs in while laps are brought: none goes up as theirs', oneWent && shared.length === 1 && (await notMine()) === 0 && Object.values(marks).join() === '["old1"]')
  await page.unroute('**/api/social/tracks')
  // Signed out in one tab, what was being typed is gone from both.
  await settled(tab, await into('b'))
  for (const p of [page, tab]) await p.evaluate(() => sessionStorage.setItem('pacer.typed.x', '{"text":"of b"}'))
  await page.goto(`${BASE}/#/me?privacy`)
  await page.getByRole('button', { name: /^Sign out Your laps/ }).click()
  await page.waitForFunction(() => !localStorage.getItem('pacer.online.who'))
  ok('signed out, nothing typed is left in any tab', await Promise.all([page, tab].map((p) => p.waitForFunction(() => !Object.keys(sessionStorage).some((k) => k.startsWith('pacer.typed.'))))).then(() => true, () => false))
  // A tab that was elsewhere meanwhile, and one that was still loading, were not told of it: they find it out as they open.
  for (const how of ['elsewhere', 'still loading']) {
    const b = await into('b')
    await anew(tab)
    await settled(tab, b)
    // Two people one after the other in it, and no new page between: it knows no less of who signed out.
    if (how === 'elsewhere') for (const n of ['a', 'b']) {
      await settled(tab, await into(n))
    }
    await tab.evaluate(() => sessionStorage.setItem('pacer.typed.x', '{"text":"of b"}'))
    await page.goto(`${BASE}/#/me?privacy`)
    const out = page.getByRole('button', { name: /^Sign out Your laps/ })
    await out.waitFor()
    let free, loads
    if (how === 'elsewhere') await tab.goto('about:blank')
    else {
      // Else the scripts come out of the worker's cache, and nothing holds them.
      await tab.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister() })
      const held = new Promise((f) => { free = f }), asked = tab.waitForRequest('**/assets/index*.js')
      await tab.route('**/assets/*.js', async (r) => { await held; await r.continue().catch(() => {}) })
      loads = tab.reload()
      await asked
    }
    await out.click()
    await page.waitForFunction(() => localStorage.getItem('pacer.online.left') && !localStorage.getItem('pacer.online.who'))
    if (free) { free(); await loads; await tab.unroute('**/assets/*.js') } else await tab.goto(`${BASE}/#/`)
    ok(`signed out while a tab was ${how}: nothing typed is left in it`, await tab.waitForFunction(() => !Object.keys(sessionStorage).some((k) => k.startsWith('pacer.typed.')), null, { timeout: 8000 }).then(() => true, () => false))
  }
  await tab.close()
  await into('b')
  await page.goto(`${BASE}/#/`)

  await db(`UPDATE users SET banned_at = 1 WHERE handle = 'an_a_${salt}'`)
  await page.context().clearCookies()
  await page.reload()
  await like.click()
  await enter(mail('a'))
  await sheet.getByText('This account is shut').waitFor()
  await shot('2-shut')
  ok('shut out: told so, and signed in as nobody', (await ask('social/me')).value === null)
  const [file] = await Promise.all([page.waitForEvent('download'), button('Take everything out').click().then(() => button('Save the file').click())])
  ok('everything as a file', file.suggestedFilename().startsWith(`pacer-an_a_${salt}-`))
  await button('Done').click()
  await button('Close the account…').click()
  ok('and that the address opens no new one for 180 days', await sheet.getByText('opens no new account for 180 days').isVisible())
  await sheet.getByLabel(`Type @an_a_${salt} to go on`).fill(`an_a_${salt}`)
  await button('Delete it for good').click()
  await sheet.getByText('Your account is deleted').waitFor()
  // The page begins anew then, once what was read last is cleared; the one before it has the same buttons.
  await Promise.all([page.waitForEvent('load'), button('Done').click()])
  await page.locator('.fd-like').first().waitFor()
  ok('and closed', !(await ask('more/account/state')).value.shut)
  await like.click()
  await enter(mail('a'))
  await sheet.getByText('was shut by our staff').waitFor()
  await shot('4-no-new-one')
  ok('and no new one is made with the same address', (await ask('social/me')).value === null)
} catch (e) { ok(String(e).split('\n').slice(0, 16).join(' '), false); await shot('failed') }
ok(`no error in the page ${errors.join(' | ')}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
