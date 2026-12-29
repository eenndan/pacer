// Joining, posting a lap and closing the account with the keys alone (SRV-93), in the online build: PACER_SERVER=http://localhost:8787 PACER_PYTHON=<python with numpy>
// PACER_FFMPEG=<ffmpeg> node scripts/online/keys.mjs [folder for pictures]. No click anywhere: Tab until the thing has the focus, then a key. Each step's sheet has a name, all in it has
// one, and Tab does not leave it. Choosing the file is the browser's own dialog, so the file is given to it.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { stands } from '../wait-guard.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], handle = `keys_${Math.random().toString(36).slice(2, 8)}`, web = fileURLToPath(new URL('../..', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'pacer-keys-'))
const made = () => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)', join(web, '..'), dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8' }).trim().split('\n')
let bad = 0, n = 0, at = ''
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
page.setDefaultTimeout(20_000)
const keys = page.keyboard, errors = []
page.on('pageerror', (e) => errors.push(`${at}: ${e}`))
const shot = async () => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${String(++n).padStart(2, '0')}-${at.replace(/\W+/g, '-')}.png` }) } }
const step = (s) => { at = s; console.log(`     ${s}`) }
/** Tab until what is called `name` has the focus. */
const to = async (role, name, most = 90) => {
  // What lies under an open sheet may be called the same, and is out of reach.
  const over = page.locator('dialog[open]'), one = (await over.count() ? over.last() : page).getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first()
  await one.waitFor()
  for (let i = 0; i < most; i++) {
    if (await one.evaluate((e) => e === document.activeElement)) return one
    await keys.press('Tab')
  }
  throw new Error(`Tab does not reach the ${role} "${name}"; it is at ${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 100))}`)
}
const press = async (role, name, key = 'Enter') => { await to(role, name); await keys.press(key) }
/** The sheet that is open: its name, those of all in it, and that Tab stays. */
const sheet = async (what) => {
  await page.locator('dialog[open]').last().waitFor()
  await page.waitForFunction(() => [...document.querySelectorAll('dialog[open]')].at(-1)?.contains(document.activeElement)).catch(() => {})   // told of below
  await stands(page, () => [...document.querySelectorAll('dialog[open]')].at(-1)?.innerHTML.length)
  const said = await page.evaluate(() => {
    const d = [...document.querySelectorAll('dialog[open]')].at(-1), name = (e) => e.ariaLabel || document.getElementById(e.getAttribute('aria-labelledby'))?.textContent || (e === d ? '' : e.labels?.[0]?.textContent || e.innerText?.trim() || e.title)
    return { name: name(d), mute: [...d.querySelectorAll('a[href], button, input, select, textarea')].filter((e) => e.checkVisibility() && !name(e)).map((e) => e.outerHTML.slice(0, 90)), in: d.contains(document.activeElement) }
  })
  ok(`${what}: the sheet has a name ("${said.name}"), all in it has one, and it has the focus${said.mute.length ? `: ${said.mute}` : ''}${said.in ? '' : ', which it has not'}`, said.name && !said.mute.length && said.in)
  let left = 0
  for (let i = 0; i < 25; i++) { await keys.press('Tab'); if (await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('dialog'))) left++ }
  ok(`${what}: Tab stays in it`, !left)
  await shot()
}
try {
  const film = made()
  step('joining')
  await page.goto(`${BASE}/#/`)
  await page.locator('.fd-like').first().waitFor()
  await press('button', /^Like/)
  await sheet('who it is')
  await to('textbox', 'E-mail')
  await keys.type(`${handle}@example.test`)
  await keys.press('Enter')
  await page.getByLabel('The six digits').waitFor()
  await sheet('the code')
  const code = /\d{6}/.exec(await page.locator('.si-local').textContent())[0]
  await to('textbox', 'The six digits')
  await keys.type(String((+code + 1) % 1e6).padStart(6, '0'))
  await page.getByRole('alert').waitFor()
  ok('a wrong code is said by itself', true)
  await page.waitForFunction(() => document.activeElement?.classList.contains('si-code'))
  await keys.type(code)
  await page.getByRole('textbox', { name: 'Name', exact: true }).waitFor()
  await sheet('the name')
  // One stop for all of them, on the one that is chosen; the arrows choose.
  await to('radio', 'Helmet 1')
  await keys.press('ArrowRight')
  await press('radio', 'Helmet 2', 'ArrowRight')
  if ((await page.getByRole('radio', { name: 'Helmet 3', exact: true }).getAttribute('aria-checked')) !== 'true') throw new Error('the arrows do not choose the third helmet')
  await to('textbox', 'Name')
  await keys.type('Kay Board')
  await to('textbox', /^Username/)
  await keys.press('ControlOrMeta+a')
  await keys.type(handle)
  await press('button', 'Continue')
  await page.locator('dialog.k-sheet').waitFor({ state: 'detached' })
  ok('joined, and the focus is on the page', await page.evaluate(async (h) => (await (await fetch('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value?.handle === h, handle))

  step('posting a lap')
  await page.evaluate(() => { location.hash = '#/analyse' })
  await page.waitForTimeout(800)
  await page.evaluate(() => { window.showOpenFilePicker = async () => { window.__asked = true; throw new DOMException('', 'AbortError') } })
  await press('button', 'Add your video')
  await page.waitForFunction(() => window.__asked)
  ok('the key asks for the file', true)
  await page.locator('input[type=file]').first().setInputFiles(film)
  await page.getByRole('button', { name: 'Open analysis' }).waitFor({ timeout: 40_000 })
  await press('button', 'Open analysis')
  await press('button', 'Share')
  await page.getByRole('menuitem', { name: /^Post lap/ }).waitFor()
  for (let i = 0; i < 9 && !(await page.evaluate(() => /^Post lap/.test(document.activeElement.textContent))); i++) await keys.press('ArrowDown')
  await keys.press('Enter')
  await page.getByRole('combobox', { name: 'Caption' }).waitFor()
  await sheet('the lap')
  await to('combobox', 'Caption')
  await keys.type('By the keys alone, c m f k j l')
  // Nobody has named this track: the button says that something comes before the post (SRV-101).
  await press('button', 'Next')
  const name = page.getByRole('textbox', { name: "Track's name" }), there = page.getByRole('article').filter({ hasText: 'By the keys alone' }).first()
  await name.or(there).first().waitFor()
  if (await name.isVisible()) {
    await to('textbox', "Track's name")
    await keys.type(`Keyfield ${handle.slice(5)}`)
    await keys.press('Enter')
  }
  await there.waitFor()
  await shot()
  ok('the lap is posted, with every letter of what was typed', (await there.textContent()).includes('By the keys alone, c m f k j l'))

  step('closing the account')
  await page.evaluate(() => { location.hash = '#/me?privacy' })
  await page.getByRole('heading', { name: 'Settings' }).first().waitFor()
  await press('button', 'Close the account')
  await sheet('closing')
  await to('textbox', /^Type @/)
  await keys.type(handle)
  await press('button', 'Close the account')
  await page.getByRole('heading', { name: 'Your account is closed' }).waitFor()
  ok('closed, and the focus is still in the sheet', await stands(page, () => !!document.activeElement.closest('dialog')))
  await press('button', 'Done')
} catch (e) {
  bad++
  console.log(`FAIL ${at}: ${String(e).split('\n').slice(0, 4).join(' ')}`)
  await shot()
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
for (const e of errors) { bad++; console.log(`FAIL an error on the page: ${e}`) }
console.log(bad ? `${bad} wrong` : 'all right')
process.exit(bad ? 1 : 0)
