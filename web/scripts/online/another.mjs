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
