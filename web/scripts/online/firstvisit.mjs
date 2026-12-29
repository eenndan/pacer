// A first visit by keyboard alone (SRV-105): a recording, a lap posted, signed in on the way, a comment on it found and answered. No mouse, and nothing but Tab, Enter and letters where the app has the focus already.
// PACER_SERVER=http://localhost:8787 node scripts/online/firstvisit.mjs
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { as, BASE } from '../../../server/scripts/client.mjs'

const run = Math.random().toString(36).slice(2, 8), RECORDING = ['GX019001.MP4', 'GX029001.MP4'].map((n) => fileURLToPath(new URL(`../../src/demux/fixtures/${n}`, import.meta.url))), rob = await as(`rob_${run}`)
await rob.ask('social/updateMe', { handle: `rob_${run}`, name: 'Rob Lindqvist', bio: '' })
let bad = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB' })).newPage(), key = (k) => page.keyboard.press(k), on = (role, name) => page.getByRole(role, { name })
  page.setDefaultTimeout(30_000)
  const at = () => page.evaluate(() => { const a = document.activeElement; return `${a.tagName} ${a.ariaLabel ?? a.textContent.trim().slice(0, 40)}` })
  await page.addInitScript(() => { for (const x of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[x] })
  // Listened for from the beginning: a file window that opens as one begins to listen shuts by itself.
  const chosen = new Promise((ok) => page.on('filechooser', (c) => ok(c.setFiles(RECORDING))))
  await page.goto(`${BASE}/`)
  const create = page.locator('#nav .create'); await create.focus(); await key('Enter')
  const video = page.locator('.crt-tile').first(); await video.waitFor(); await video.focus()
  await key('Enter'); await chosen
  const first = page.locator('dialog.debrief[open]'); await first.waitFor({ timeout: 60_000 })
  ok('the page of a new recording says its best lap as it opens', /^Best lap 0:45\.\d{3}, lap 3 of 3$/.test(await first.getAttribute('aria-description') ?? ''), await first.getAttribute('aria-description'))
  // Looked at in the very step that shuts it, not after the dialog's own `close`, which comes late. On a slow machine there is no heading yet: then once there is.
  await first.evaluate((box) => new MutationObserver((_, eye) => {
    if (box.open) return
    eye.disconnect()
    window.shut = { drawn: [...document.querySelectorAll('main.session :is(h1, [role=tab][aria-selected=true])')].some((e) => e.getClientRects().length), led: !!document.activeElement?.closest('main.session') }
  }).observe(box, { attributes: true, attributeFilter: ['open'] }))
  await first.getByRole('button', { name: 'Open analysis' }).focus(); await key('Enter'); await first.waitFor({ state: 'detached' })
  const shut = await page.evaluate(() => window.shut), led = await page.waitForFunction(() => document.activeElement?.closest('main.session'), null, { timeout: 10_000 }).then(() => true, () => false)
  ok('and gives the keys to the recording, not to the menu the file came from', led && !!shut && (shut.led || !shut.drawn), `${JSON.stringify(shut)}, then ${await at()}`)
  await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first().focus(); await key('Enter')
  await on('menuitem', /^Post lap/).focus(); await key('Enter')
  const words = `First of ${run}`; await page.getByRole('combobox', { name: 'Caption' }).fill(words)
  await page.getByRole('dialog').getByRole('button', { name: /^(Next|Post)$/ }).focus(); await key('Enter')
  const name = page.getByRole('textbox', { name: "Track's name" }), mail = page.getByLabel('E-mail')
  await name.or(mail).first().waitFor()
  if (await name.isVisible()) { await name.fill(`Track ${run}`); await key('Enter'); await mail.waitFor() }
  // As somebody types who has just typed: at once.
  await page.waitForFunction(() => document.activeElement?.matches('input'), null, { timeout: 3000 }).catch(() => {})
  await page.keyboard.type(`kim_${run}@example.test`)
  ok('the address goes into its field as the sheet comes', await mail.inputValue() === `kim_${run}@example.test`, `"${await mail.inputValue()}", the focus on ${await at()}`)
  if (!await mail.inputValue()) await mail.fill(`kim_${run}@example.test`)
  await mail.press('Enter')
  const fill = on('button', 'Fill in'); await fill.focus(); await key('Enter')
  const who = page.getByLabel('Name', { exact: true }); await who.waitFor(); await who.fill('Kim Karter'); await who.press('Enter')
  const mine = page.getByRole('article').filter({ hasText: words }).first(); await mine.waitFor({ timeout: 60_000 })
  const said = page.getByText(/Everybody can see it|Only (you|your followers) can see it/).first()
  ok('that it is posted says who sees it', await said.waitFor({ timeout: 10_000 }).then(() => true, () => false))
  const id = await mine.getAttribute('data-lap'); await rob.ask('social/comment', id, 'Brake later in C2?')
  await page.locator('#nav .activity').focus(); await key('Enter')
  const line = page.locator('main a[href*="?talk="]').first(); await line.waitFor(); await line.focus(); await key('Enter')
  const there = await page.waitForFunction(() => document.activeElement?.matches('li[data-id]') && /Brake later in C2/.test(document.activeElement.textContent), null, { timeout: 15_000 }).then(() => true, () => false)
  ok('from Activity the keys go on at what Rob said', there, await at())
  let n = 0; for (; n < 8 && !/^BUTTON Reply/.test(await at()); n++) await key('Tab')
  ok('"Reply" is a few presses on', n < 8, `${n}: ${await at()}`)
  // One's own words are on the page before the server has them: it is asked until it does.
  const kept = async (words) => { for (const end = Date.now() + 20_000; Date.now() < end; await page.waitForTimeout(200)) if ((await rob.ask('social/comments', id)).some((c) => words.test(c.text))) return true; return false }
  await key('Enter'); await page.waitForFunction(() => document.activeElement?.matches('textarea, input')); await page.keyboard.type('After the kerb, then.'); await key('Enter')
  await page.locator('li li[data-id]:not(.pending)').filter({ hasText: 'After the kerb, then.' }).first().waitFor()   // in the row of what it answers, and out of "Posting"
  ok('and it is answered', await kept(/After the kerb/))
  // One of many answers, and more than are shown: it is led to all the same.
  const top = (await rob.ask('social/comments', id)).find((c) => /Brake later/.test(c.text)).id
  for (const n of [1, 2, 3, 4]) await rob.ask('social/comment', id, `Answer ${n} of mine`, undefined, undefined, top)
  await page.locator('#nav .activity').focus(); await key('Enter')
  const late = page.locator('main a[href*="?talk="]').filter({ hasText: 'Answer 4' }).first(); await late.waitFor(); await late.focus(); await key('Enter')
  ok('and at an answer folded away', await page.waitForFunction(() => document.activeElement?.matches('li[data-id]') && /Answer 4/.test(document.activeElement.textContent), null, { timeout: 15_000 }).then(() => true, () => false), await at())
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
