// What one person began is not done as another, and what somebody shut out by staff sees (SRV-12), with real clicks: PACER_SERVER=http://localhost:8787 node scripts/online/another.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 8), mail = (n) => `an_${n}_${salt}@example.test`
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
page.setDefaultTimeout(20_000)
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
  const into = async (n) => { await ask('more/account/local', `an_${n}_${salt}`); await page.goto(`${BASE}/#/`); await page.reload(); await page.waitForFunction(async (h) => { const r = await (await fetch('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(); return r.value?.handle === h && localStorage.getItem('pacer.online.who') === r.value.id }, `an_${n}_${salt}`); await page.reload() /* the next page would begin anew by itself (seen.ts) */ }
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
  const offered = () => page.getByText('A lap is in this browser from before').waitFor({ timeout: 8000 }).then(() => true, () => false)
  await page.evaluate(() => new Promise((yes, no) => { const q = indexedDB.open('pacer', 4); q.onerror = no; q.onupgradeneeded = () => { for (const [n, keyPath] of [['sessions', 'id'], ['cache', 'id'], ['pbs', 'track'], ['social', 'id']]) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n, { keyPath }) }; q.onsuccess = () => { const t = q.result.transaction('social', 'readwrite'); t.objectStore('social').put({ id: 'post:old1', post: { id: 'old1', createdAt: 1, caption: 'Old' } }); t.oncomplete = () => { q.result.close(); yes() }; t.onerror = no } }))
  await into('b')
  ok('a lap from before is offered', await offered())
  await page.evaluate(() => localStorage.setItem(`pacer.online.brought:${localStorage.getItem('pacer.online.who')}`, '["old1"]'))
  await into('a')
  ok('and, brought by one, not to the other', !(await offered()))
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
  const [file] = await Promise.all([page.waitForEvent('download'), button('Take everything out').click()])
  ok('everything as a file', file.suggestedFilename().startsWith(`pacer-an_a_${salt}-`))
  await button('Close the account…').click()
  await sheet.getByLabel(`Type @an_a_${salt} to go on`).fill(`an_a_${salt}`)
  await button('Close the account for good').click()
  await sheet.getByText('Your account is closed').waitFor()
  await button('Done').click()
  await page.locator('.fd-like').first().waitFor()
  ok('and closed', !(await ask('more/account/state')).value.shut)
} catch (e) { ok(String(e).split('\n').slice(0, 4).join(' '), false); await shot('failed') }
ok(`no error in the page ${errors.join(' | ')}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
