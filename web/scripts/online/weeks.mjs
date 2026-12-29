// Back after seven weeks on a new phone (SRV-101): PACER_SERVER=http://localhost:8787 node scripts/online/weeks.mjs
// The wrong one of two addresses is said to be new, and the way back leaves no empty account; then what is unread stands on Home, in its own words and days, goes as it is looked at, and is not there for who was here last week.
import { chromium } from 'playwright'
import { BASE, as, sampleDrive } from '../../../server/scripts/client.mjs'
const run = Math.random().toString(36).slice(2, 8), DAY = 864e5
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }
const until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await f()) return true; return false }
const [me, jon, nora] = await Promise.all(['me', 'jon', 'nora'].map((x) => as(`wks_${x}_${run}`))), g = await sampleDrive(), ago = (d) => Date.now() - d * DAY
await jon.ask('social/updateMe', { handle: `wks_jon_${run}`, name: 'Jon Weeks' }); await nora.ask('social/updateMe', { handle: `wks_nora_${run}`, name: 'Nora Weeks' })
const id = (await me.ask('social/me')).id, mail = `weeks_${run}@example.test`, wrong = `other_${run}@example.test`
await db(`UPDATE users SET email = '${mail}', created_at = ${ago(120)} WHERE id = '${id}'`)
const lap = await me.ask('social/share', { track: { name: `Weeks ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
await db(`UPDATE laps SET created_at = ${ago(60)} WHERE id = '${lap.id}'`); await me.ask('social/follow', `wks_jon_${run}`, true)
const th = await jon.ask('community/messages/startThread', [`wks_me_${run}`]), says = (n, text) => jon.ask('community/messages/send', th.id, { key: `weeks-${run}-${n}`, text })
const m1 = await says(1, 'Are you there on the 15th?'), m2 = await says(2, 'I gave it to Tom.')
await jon.ask('social/follow', `wks_me_${run}`, true); await nora.ask('social/comment', lap.id, 'So smooth.')
/** What there is was said so long ago, and Activity was looked at before. */
const back = async (looked) => {
  await db(`UPDATE messages SET at = ${ago(49)} WHERE id = '${m1.id}'`); await db(`UPDATE messages SET at = ${ago(45)} WHERE id = '${m2.id}'`); await db(`UPDATE threads SET last_at = ${ago(45)} WHERE id = '${th.id}'`)
  await db(`UPDATE thread_people SET seen_at = 0, from_at = 0, left_at = NULL WHERE thread_id = '${th.id}' AND user_id = '${id}'`)
  await db(`UPDATE news SET at = ${looked + DAY} + CASE kind WHEN 'follow' THEN 0 ELSE ${DAY} END WHERE user_id = '${id}'`); await db(`UPDATE users SET seen_at = ${looked} WHERE id = '${id}'`)
}
const browser = await chromium.launch({ channel: process.env.PACER_CHANNEL ?? 'chrome', headless: true, args: ['--mute-audio'] })
try {
  await until(async () => (await db(`SELECT COUNT(*) FROM news WHERE user_id = '${id}'`))[0][0] > 1)
  await back(ago(50))
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), page = await ctx.newPage(), sheet = page.locator('dialog.k-sheet').last(), main = page.getByRole('main')
  page.setDefaultTimeout(20_000); page.on('pageerror', (e) => ok('no error on the page', false, e.message))
  // The line to the server, to be cut below.
  await ctx.addInitScript(() => { const W = window.WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); if (String(a[0]).endsWith('/api/live')) window.liveLine = this } } })
  const enter = async (address) => { await sheet.getByLabel('E-mail').fill(address); await sheet.getByRole('button', { name: 'Send me a code' }).click(); await sheet.getByRole('button', { name: 'Fill in' }).click() }
  const has = (l) => l.first().waitFor().then(() => true, () => false), there = async (a) => (await db(`SELECT COUNT(*) FROM users WHERE email = '${a}'`))[0][0]

  await page.goto(`${BASE}/#/`); await page.locator('#topbar').getByRole('button', { name: 'Sign in' }).click()
  await enter(wrong)
  ok('of an address that is new it is said, where the name is asked for', await has(sheet.getByText(`${wrong} has no name here yet`)))
  await sheet.getByRole('button', { name: 'Close' }).click(); await page.goto(`${BASE}/#/me`)
  ok('...and on the empty page that is left when it is shut', await has(main.getByText(/This account has no name yet/)))
  await main.getByRole('button', { name: 'Use another address' }).click()
  ok('the way back opens the way in', await has(sheet.getByText('With the address you used then')))
  ok('...and no empty account is left', await until(async () => await there(wrong) === 0), await there(wrong))
  await enter(mail)
  const later = sheet.getByRole('button', { name: 'Not now' }); const card = main.locator('.sc'), rows = card.locator('li')
  await later.or(card).first().waitFor(); if (await later.count()) await later.click()
  ok('signed in, the page is theirs at once', await has(card) && await page.locator('#topbar').getByRole('button', { name: 'Sign in' }).count() === 0)
  await page.goto(`${BASE}/#/me`)
  const line = main.locator('.sc-line')
  ok('one\'s own page says that something is unread, and since when', await has(line) && /3 things since you last looked/.test(await line.innerText()), await line.innerText().catch(() => ''))
  await line.click()

  ok('Home says what, before what others drove', await has(card) && await rows.count() === 3 && await card.evaluate((c) => !!(c.compareDocumentPosition(document.querySelector('.fd-feed')) & Node.DOCUMENT_POSITION_FOLLOWING)))
  ok('...in their words', /Jon Weeks wrote to you/.test(await rows.first().innerText()) && /I gave it to Tom/.test(await rows.first().innerText()) && /Nora Weeks commented/.test(await rows.last().innerText()), await card.innerText())
  await rows.first().locator('a').click()
  const first = main.getByRole('listitem').filter({ hasText: 'Are you there on the 15th?' }), between = () => page.evaluate(() => document.querySelector('.ms-new')?.nextElementSibling?.textContent ?? '')
  await first.first().waitFor()
  ok('the line "New" stands over the first that is unread', await until(async () => /15th/.test(await between())), await between())
  await says(3, 'Good to hear from you.')
  await main.getByText('Good to hear from you.').filter({ visible: true }).first().waitFor()   // the list of conversations has it too, out of sight on a phone
  ok('...and stays there as another comes', /15th/.test(await between()), await between())
  // Said while the line was away, as right after signing in or where a phone slept: nobody told this page.
  await page.waitForFunction(() => window.liveLine?.readyState === 1); await page.evaluate(() => window.liveLine.close()); await page.waitForFunction(() => window.liveLine.readyState === 3); await says(4, 'See you at nine.')
  ok('what was said while the line was away comes with the line', await main.getByText('See you at nine.').filter({ visible: true }).first().waitFor().then(() => true, () => false))
  await page.goto(`${BASE}/#/`); ok('what was looked at is gone from it', await until(async () => await rows.count() === 2), await rows.count())
  await rows.first().locator('a').click(); await page.waitForURL(/#\/u\//); await page.goto(`${BASE}/#/`)
  ok('the number on the bell goes down with what was looked at', await until(async () => await rows.count() === 1 && await page.locator('#topbar .activity').getAttribute('data-n') === '1'), await page.locator('#topbar .activity').getAttribute('data-n'))
  await rows.first().locator('a').click(); await page.locator('.ls-foot').waitFor(); await page.goto(`${BASE}/#/`); await main.locator('article').first().waitFor()
  ok('with the last of them the number on the bell goes', await until(async () => await card.count() === 0 && (await me.ask('social/unread')) === 0), [await card.count(), await me.ask('social/unread')])

  // It quotes others: what they take back while the page is open and out of sight is not read there by who comes back to it (SRV-98).
  const said = await nora.ask('social/comment', lap.id, 'Not for long.'); await says(4, 'Forget the 15th.'); await until(async () => (await db(`SELECT COUNT(*) FROM news WHERE user_id = '${id}' AND key = 'comment:${said.id}'`))[0][0] === 1)
  await back(ago(50)); await page.reload(); await has(card); const quoted = async () => /Not for long/.test(await main.innerText()) || /Forget the 15th/.test(await main.innerText())
  ok('two more, in their words', await until(quoted), await main.innerText()); await nora.ask('social/deleteComment', said.id); await jon.ask('social/block', `wks_me_${run}`)
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 60_000; document.dispatchEvent(new Event('visibilitychange')) })
  ok('one deleted and the writer of the other has blocked them: neither is quoted once they come back to the page', await until(async () => !(await quoted()), 5000), await main.innerText())

  // Who looked in last week has the numbers over the page, and no card.
  await back(ago(6)); await page.reload(); await page.locator('#topbar .activity.new').waitFor()
  ok('who looked last week has the numbers alone', await card.count() === 0)
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
