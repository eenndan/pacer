// Signing in, walked with real clicks in the online build (SRV-2): PACER_SERVER=http://localhost:8787 node scripts/online/signin.mjs [folder for pictures]
// By `localhost`: a passkey needs an address with a name. Chrome keeps the passkey in a virtual authenticator.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 8), email = `walk_${salt}@example.test`, handle = `walk_${salt}`
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
// An address of its own for every run: the limits by address do not add up.
const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': from }, permissions: ['clipboard-read', 'clipboard-write'] })
page.setDefaultTimeout(20_000)
const errors = []
// A question that no part answers yet is not this walk's business.
page.on('pageerror', (e) => { if (!String(e).includes('no such question')) errors.push(`${new URL(page.url()).hash} ${e.stack}`.split('\n').slice(0, 5).join(' ')) })
const cdp = await page.context().newCDPSession(page)
await cdp.send('WebAuthn.enable')
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
const shot = async (name) => { if (shots) { await page.waitForTimeout(450); await page.screenshot({ path: `${shots}/${name}.png` }) } }
const both = async (name) => { await shot(`${name}-390`); if (shots) { await page.setViewportSize({ width: 1440, height: 900 }); await shot(`${name}-1440`); await page.setViewportSize({ width: 390, height: 844 }) } }
const button = (name, of = page) => of.getByRole('button', { name, exact: true }), sheet = page.locator('dialog.k-sheet')
const go = async (hash) => { await page.evaluate((h) => { location.hash = h }, hash) }
try {
  await page.goto(`${BASE}/#/`)
  const like = page.locator('.fd-like').first()
  await like.click()
  await sheet.getByLabel('E-mail').waitFor()
  ok('a like signed out asks who one is', true)
  await both('1-start')
  await sheet.getByRole('button', { name: 'Close' }).click()
  await sheet.waitFor({ state: 'detached' })
  ok('closed, nothing is liked and the page stays', (await like.getAttribute('aria-pressed')) === 'false' && page.url().endsWith('#/'))

  await like.click()
  await sheet.getByLabel('E-mail').fill('no address')
  await button('Send me a code', sheet).click()
  ok('a wrong address is said', (await sheet.getByRole('alert').textContent()).includes("doesn't look like"))
  await sheet.getByLabel('E-mail').fill(email)
  await page.keyboard.press('Enter')
  const box = sheet.getByLabel('The six digits')
  await box.waitFor()
  ok('the field has the focus and takes a code from the mail', (await box.evaluate((e) => e === document.activeElement)) && (await box.getAttribute('autocomplete')) === 'one-time-code')
  const code = /\d{6}/.exec(await sheet.locator('.si-local').textContent())[0]
  await both('2-code')
  await page.keyboard.type(String((+code + 1) % 1e6).padStart(6, '0'))
  await sheet.getByRole('alert').waitFor()
  ok('a wrong code is said, and the field is empty again', (await box.inputValue()) === '')
  await shot('3-wrong')
  await page.waitForFunction(() => document.activeElement?.classList.contains('si-code'))
  await page.evaluate((c) => navigator.clipboard.writeText(`${c.slice(0, 3)} ${c.slice(3)}`), code)
  await page.keyboard.press('ControlOrMeta+v')
  await sheet.getByLabel('Name', { exact: true }).fill('Wálk Er')
  ok('pasted with a space it is taken, and a new account is asked its name', (await sheet.getByLabel('Username').inputValue()) === 'walk_er')
  await sheet.getByLabel('Username').fill('support')
  await button('Continue', sheet).click()
  ok('a handle that is not to be had', (await sheet.getByRole('alert').textContent()) === '@support is taken.')
  await sheet.getByLabel('Username').fill(handle)
  await both('4-name')
  await button('Continue', sheet).click()
  await sheet.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.fd-like')?.getAttribute('aria-pressed') === 'true')
  ok('signed in, the like is done', true)

  await go('#/me?privacy')
  const account = page.getByRole('region', { name: 'Account' })
  await account.getByText(email).waitFor()
  await button('Add a passkey', account).click()
  await account.getByText('Passkey: ').first().waitFor()
  ok('the account in Settings: address, passkey, device', (await account.getByText('Passkey: ').count()) === 1 && (await account.getByText('This device').count()) === 1)
  await account.scrollIntoViewIfNeeded()
  await both('6-settings')
  const [file] = await Promise.all([page.waitForEvent('download'), button('Take everything out', account).click().then(() => button('Save the file', sheet).click())])
  ok('everything as a file', file.suggestedFilename().startsWith(`pacer-${handle}-`) && file.suggestedFilename().endsWith('.zip'))
  await button('Done', sheet).click()
  await page.waitForTimeout(500)
  await button('Change the e-mail', account).click()
  await sheet.getByLabel('New e-mail').fill(`new_${email}`)
  await button('Send a code there', sheet).click()
  await button('Fill in', sheet).click()
  await account.getByText(`new_${email}`).waitFor()
  ok('another address', true)

  await page.getByRole('button', { name: /^Sign out Your laps/ }).click()
  await page.locator('.pf-new .si-mail').waitFor()
  ok('nothing of the one who left stays in the page', !(await page.locator('.nav-face').count()))
  ok('signed out, one is asked in on the page, by passkey first', await page.locator('.pf-new .k-btn').first().textContent() === 'Use a passkey')
  await both('7-page')
  await button('Use a passkey').click()
  await page.getByText(`@${handle}`).first().waitFor()
  ok('back by passkey, nothing typed', true)

  await go('#/me?privacy')
  await button('Close the account', account).click()
  const end = button('Close the account', sheet)
  await end.waitFor()
  ok('closing waits for the handle', await end.isDisabled())
  await sheet.getByLabel(`Type @${handle} to go on`).fill(handle)
  await both('8-close')
  await end.click()
  await sheet.getByText('Your account is closed').waitFor()
  await button('Done', sheet).click()
  await page.locator('.fd-like').first().waitFor()
  ok('closed', await page.evaluate(async () => (await (await fetch('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value === null))
} catch (e) { ok(String(e).split('\n').slice(0, 4).join(' '), false); await shot('failed') }
ok(`no error in the page ${errors.join(' | ')}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
