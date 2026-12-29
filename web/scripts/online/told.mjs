// A club is told something, in four browsers on one server, with real clicks (SRV-99): PACER_SERVER=http://localhost:8787 node scripts/online/told.mjs [folder for pictures] [--late]
// --late: a walk of its own (told-late): what stands above the news on the club's page and comes late, one answer after another; and two laps that go with what is said.
// Its organiser, on a phone, asks who comes on Saturday over a line that loses the first answer; Ann says yes from her Activity, Ben cannot and says why, Cid wants none of it there, and Dee, who is not in the club, sees none of it.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', late = process.argv.includes('--late'), shots = process.argv.slice(2).find((a) => !a.startsWith('--')), salt = Math.random().toString(36).slice(2, 7), PHONE = { width: 390, height: 844 }, WIDE = { width: 1440, height: 900 }
let bad = 0
const DONE = new Error('done')
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${saw}`}`) }
const host = new URL(BASE).hostname, browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] }), errors = []
/** Somebody signed in. Their page is opened when it is their turn: five on Home at once, films and all, left a small machine no time for a picture of the first. */
async function person(name, viewport, theme = 'light') {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), handle = `told_${name}_${salt}`
  await ctx.addInitScript((t) => localStorage.setItem('pacer.theme', t), theme)
  const page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(`${name} ${String(e.stack).split('\n').slice(0, 4).join(' ')}`))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${name} ${path}: ${a.error.message}`); return a.value }
  await ask('more/account/local', handle)
  const shot = async (n) => { if (!shots) return; await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${n}.png` }) }
  return { page, ask, handle, news: page.locator('main.soc'), go: (h) => page.goto(`${BASE}/${h}`), button: (n) => page.getByRole('button', { name: n }).first(), shot }
}
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`) }
let step = ''
const now = (s) => { step = s; console.log(`     ${s}`) }
try {
  const [boss, ann, ben, cid, dee] = await Promise.all([person('boss', PHONE), person('ann', PHONE, 'dark'), person('ben', WIDE), person('cid', WIDE, 'dark'), person('dee', PHONE)])
  const home = (await boss.ask('social/tracks'))[0], club = await boss.ask('social/makeClub', { name: `Kerb ${salt}`, homeTrackId: home.id })
  await Promise.all([ann, ben, cid].map((p) => p.ask('social/joinClub', club.id)))

  now('the organiser finds where to say it')
  await boss.go(`#/club/${club.id}`)
  const say = boss.button('Tell everybody')
  await say.waitFor()
  const box = await say.boundingBox()
  ok('in sight on a phone without a scroll', box.y + box.height < PHONE.height - 60)
  await boss.page.waitForTimeout(800)   // nothing is to come: anything above it
  ok('...and it does not jump under the thumb', Math.abs((await say.boundingBox()).y - box.y) < 30)
  if (late) {
    // Each of the answers that stand above it late in turn: so it is asked every time, and not by luck.
    const old = `rc-told-${salt}-aaaaaa`, iso = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), here = `#/club/${club.id}`
    const still = async (what, path, open) => {
      let held = 0
      await boss.page.route(`**/api/${path}`, async (r) => { held++; await new Promise((done) => setTimeout(done, 1500)); await r.continue().catch(() => {}) }); await open()
      const at = []; for (let i = 0; i < 48; i++) { const b = await say.isVisible() ? await say.boundingBox() : null; if (b) at.push(Math.round(b.y + await boss.page.evaluate(() => scrollY))); await boss.page.waitForTimeout(100) }
      ok(`${what} late: it is there, and stays where it is`, held && at.length > 3 && Math.max(...at) - Math.min(...at) < 30, `asked ${held}: ${at.join(' ')}`); await boss.page.unroute(`**/api/${path}`)
    }
    // The club is left once its button is gone: there and back at once, a slow machine never drew the list, and the club asked for nothing ("asked 0", SRV-94).
    const leave = async () => { await boss.go('#/clubs'); await say.waitFor({ state: 'detached' }) }, fresh = async () => { await leave(); await boss.go(here) }, part = (name) => boss.page.locator('.cb-tabs').getByText(name, { exact: true }).click()
    await still('the races', 'more/races/of', fresh)
    await boss.ask('more/clubs/planDay', club.id, { day: `${home.id}~Senior~Dry~${iso(5)}~${iso(5)}`, title: 'Practice' })
    await still('the days', 'more/clubs/days', fresh)
    await boss.ask('more/races/put', club.id, old, [{ k: 'day', title: 'Race day', on: iso(-1), heats: 1 }, ...[1, 2, 3].flatMap((n) => [{ k: 'driver', id: `${n}`, kart: `${n}`, name: `Driver ${n}` }, { k: 'time', driver: `${n}`, heat: 1, ms: 42000 + n }])], `told-${salt}-key-1`)
    await still('the last race', 'more/races/at', fresh)
    await still('back from Results, the races', 'more/races/of', async () => { await part('Results'); await boss.page.waitForTimeout(300); await part('Now') })
    await still('something of a race is new, and its places', 'more/races/at', () => boss.page.evaluate(() => new BroadcastChannel('pacer.community').postMessage(['races'])))
    await boss.ask('more/races/drop', old); for (const d of await boss.ask('more/clubs/days', club.id)) await boss.ask('more/clubs/drop', d.id)
    // One that never comes takes the news with it for a while only.
    await leave(); await boss.page.route('**/api/more/races/of', () => {}); await boss.go(`#/club/${club.id}`)
    ok('no answer at all to the races: the news is there all the same', await say.waitFor({ timeout: 12_000 }).then(() => true, () => false)); await boss.page.unroute('**/api/more/races/of')

    now('two laps go with it')
    await fresh(); await cid.go(here)
    const { sampleDrive } = await import('../../../server/scripts/client.mjs'), g = await sampleDrive(); delete g.trace.openMs
    for (const k of [1, 1.01]) await boss.ask('social/share', { track: { name: `Two ${salt}` }, lapTimeS: g.lapTimeS * k, trace: { ...g.trace, t: g.trace.t.map((x) => x * k) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
    await boss.button('Tell everybody').click()
    await boss.page.getByLabel('What should everybody know?').fill('Look where the second one loses it')
    await boss.button('Add laps to compare').click()
    const pick = boss.page.getByRole('dialog', { name: 'Attach' }), row = pick.locator('.ap-list button').filter({ hasText: `Two ${salt}` })
    await row.first().click(); await row.nth(1).click(); await boss.shot('10-pick')
    await pick.getByRole('button', { name: /^Attach/ }).last().click(); await pick.waitFor({ state: 'detached' })
    await boss.page.locator('.to-with .cc').waitFor()
    ok('what was written is still there', (await boss.page.getByLabel('What should everybody know?').inputValue()) === 'Look where the second one loses it')
    await boss.shot('11-with')
    await boss.button(/^Send to \d drivers$/).click()
    for (const p of [boss, cid]) { const card = p.news.locator('.to-one', { hasText: 'Look where' }).locator('.cc'); await card.waitFor(); await p.page.waitForTimeout(1200) }
    await cid.shot('12-has-them'); await boss.shot('12-has-them-phone')
    await cid.news.locator('.to-one', { hasText: 'Look where' }).locator('.cc a').first().click()
    await cid.page.waitForURL(/#\/compare\//)
    ok('and it leads to the comparison', true)
    const with_ = boss.news.locator('.to-one', { hasText: 'Look where' })
    await with_.getByRole('button', { name: 'Take it back' }).click(); await with_.getByRole('button', { name: 'Take it back for everybody?' }).click(); await with_.waitFor({ state: 'detached' })
    await boss.button('Write it again').click(); await boss.page.locator('.to-with .cc').waitFor()
    // The sheet comes up on a spring, and stands still for two frames where that turns: a click was sent to where the button was, and nothing was left out (SRV-94).
    await boss.page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('dialog') && Number.isFinite(a.effect.getComputedTiming().endTime)) && document.querySelector('.to-with .cc-line')?.textContent.trim())   // and the card has its line, which may take two
    await boss.button('Leave it out').click(); await boss.page.locator('.to-with').waitFor({ state: 'detached' })
    ok('taken back it can be written again with its laps, and without', (await boss.page.getByLabel('What should everybody know?').inputValue()) === 'Look where the second one loses it')
    await boss.page.getByLabel('What should everybody know?').fill(''); await boss.page.keyboard.press('Escape'); await boss.button('Write it again').waitFor({ state: 'detached' })
    throw DONE
  }
  await boss.shot('1-club')
  await say.click()
  await boss.page.getByLabel('What should everybody know?').fill('Practice day. Who has room in the van?')
  await boss.button('Ask who comes on a day').click()
  const form = boss.page.locator('dialog form'), days = form.getByRole('group', { name: 'Day' })
  ok('the day it offers is a Saturday to come, by its name', /^Saturday\b/.test(await form.locator('.to-is').innerText()) && await days.locator('[aria-pressed=true]').count() === 1)
  // Any other is in a month, a week under a week; and back.
  const first = await days.locator('[aria-pressed=true]').innerText()
  await days.getByRole('button', { name: 'Another day' }).click()
  ok('in the month the day that is chosen looks it', await days.locator('.to-days').evaluate((x) => { const of = (e) => getComputedStyle(e).backgroundColor, on = x.querySelector('[aria-pressed=true]'), other = x.querySelector('[aria-pressed=false]:not(:disabled)'); return !!on && of(on) !== of(other) }))
  await days.getByRole('button', { name: 'The month after' }).click()
  await boss.shot('2-month')
  const the15 = days.locator('.to-days button').nth(14), called = await the15.getAttribute('aria-label')
  await the15.click()
  ok('a day of the next month is chosen with a press, and said with its weekday', (await form.locator('.to-is').innerText()).startsWith(called) && !(await days.locator('.to-days').count()))
  await days.getByRole('button', { name: first, exact: true }).click()
  await boss.page.getByLabel('Time', { exact: true }).selectOption('09:30')
  await boss.shot('2-form')
  ok('and the way to send it is in sight', await boss.button(/^Send to 3 drivers$/).evaluate((x) => { const b = x.getBoundingClientRect(); return b.top > 0 && b.bottom <= innerHeight }))
  // Closed by mistake: it is there again.
  await boss.page.keyboard.press('Escape'); await boss.page.locator('dialog').waitFor({ state: 'detached' })
  await boss.page.reload(); await boss.button('Tell everybody').click()
  ok('what was written is there again', (await boss.page.getByLabel('What should everybody know?').inputValue()).startsWith('Practice day') && (await boss.page.getByLabel('Time', { exact: true }).inputValue()) === '09:30')

  now('sent on a line that loses the answers')
  let lost = 0
  await boss.page.route('**/api/more/clubs/tell', async (r) => { if (lost++ < 1) { await r.fetch(); await r.abort('connectionreset') } else await r.continue() })
  const send = boss.button(/^Send to 3 drivers$/)
  await send.click()
  // It is sent again by itself where that is done (due.ts), or by who sees that it failed.
  for (let i = 0; i < 80 && await boss.page.locator('dialog').count(); i++) { if (await boss.page.locator('dialog [role=alert]').count() && await send.isEnabled()) await send.click(); await boss.page.waitForTimeout(250) }
  await boss.news.getByText('Practice day.').waitFor()
  ok('said once', lost > 1 && (await boss.ask('more/clubs/posts', club.id)).items.length === 1)
  await boss.shot('3-sent')

  now('Ann answers from her Activity')
  await ann.go('#/activity')
  await ann.page.getByText('asks who comes').waitFor()
  await ann.shot('4-activity')
  await ann.page.getByRole('link', { name: 'Answer' }).click()
  await ann.button("I'm coming").waitFor()
  ok('and is where it is asked', await ann.button("I'm coming").evaluate(async (x) => { for (let i = 0; i < 20; i++) { const b = x.getBoundingClientRect(); if (b.top > 0 && b.bottom < innerHeight) return true; await new Promise((r) => setTimeout(r, 100)) } return false }))
  // (Let go with `wait`, here and below: the page asks once more after an answer, and that one may still be held.)
  // The list that is asked for again comes late: what was pressed stays pressed meanwhile.
  await ann.page.route('**/api/more/clubs/posts', async (r) => { await new Promise((f) => setTimeout(f, 1200)); await r.continue() })
  await ann.button("I'm coming").click()
  const seen = await ann.button("I'm coming").evaluate(async (x) => { const all = []; for (let i = 0; i < 40; i++) { all.push(x.getAttribute('aria-pressed')); await new Promise((f) => setTimeout(f, 50)) } return all.join() })
  ok('pressed, and it stays so', /^(false,)*true(,true)*$/.test(seen))
  await ann.page.unrouteAll({ behavior: 'wait' })
  await ann.shot('5-coming')

  now('Ben cannot, and says why')
  await ben.go(`#/club/${club.id}`)
  await ben.button("I can't").click()
  await ben.page.getByRole('textbox', { name: 'Answer' }).fill('My engine is at the shop')
  await ben.button('Send').click()
  await ben.news.getByText('My engine is at the shop').waitFor()
  await ben.shot('6-cannot')

  now('the organiser sees who comes, with nothing pressed')
  await boss.news.getByText("1 coming · 1 can't · 1 no answer yet").waitFor()
  await boss.news.getByText('1 coming').click()
  const sheet = boss.page.getByRole('dialog', { name: 'Who comes' })
  await sheet.getByText('No answer yet').waitFor()
  const all = (await sheet.innerText()).toLowerCase()
  ok('by name, those who have not answered too, and not who asked', all.indexOf('coming') < all.indexOf('told_ann') && all.indexOf("can't come") < all.indexOf('told_ben') && all.indexOf('no answer yet') < all.indexOf('told_cid') && !/no answer yet[\s\S]*\nyou\n/.test(all))
  await boss.page.waitForTimeout(300); await boss.shot('7-who')
  ok('to remind them it is too soon', await sheet.getByText('From tomorrow').isVisible() && !(await sheet.getByRole('button', { name: 'Remind them' }).count()))
  await db(`UPDATE club_posts SET at = at - 864e5 WHERE club_id = '${club.id}'`)
  await boss.page.reload(); await boss.news.getByText('1 coming').click(); await sheet.getByRole('button', { name: 'Remind them' }).click(); await sheet.getByText('new in their Activity again').waitFor()
  await boss.shot('7-who')
  await boss.page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' })
  ok('and is told in one line', (await boss.ask('social/activity', null)).items.filter((i) => i.kind === 'club-answer').length === 1)

  now('the organiser changes the day where it stands')
  const one = boss.news.locator('.to-one', { hasText: 'Practice day' }), set = boss.page.getByRole('dialog', { name: 'Change it' }), seenOf = (p) => p.ask('social/seen', Date.now())
  await seenOf(ann); await seenOf(ben)
  await one.getByRole('button', { name: 'Change', exact: true }).click()
  ok('what was said is there, and nothing goes before something is another', (await set.getByLabel('What should everybody know?').inputValue()).startsWith('Practice day') && await set.getByLabel('Time', { exact: true }).inputValue() === '09:30' && await set.getByRole('button', { name: 'Change it for everybody' }).isDisabled())
  await set.getByLabel('Time', { exact: true }).selectOption('11:00')
  await set.getByText('The driver who comes is told what changed, once').waitFor(); await boss.shot('13-change-time')
  await set.getByRole('button', { name: 'Change it for everybody' }).dblclick(); await set.waitFor({ state: 'detached' })
  await one.getByText(', 11:00').waitFor(); await one.getByText("1 coming · 1 can't").waitFor()
  ok('another time: who comes is counted as before', true); await boss.shot('14-changed')
  await ann.go('#/activity'); await ann.page.getByText('changed the time of').waitFor(); await ann.shot('15-activity-time')
  ok('Ann is told once, with what it was; Ben, who does not come, is not', await ann.page.getByText('11:00, not 09:30').count() === 1 && !(await ben.ask('social/activity', null)).items.some((i) => i.changed))
  await seenOf(ann)
  await one.getByRole('button', { name: 'Change', exact: true }).click()
  await set.getByRole('group', { name: 'Day' }).getByRole('button', { name: /^Sun\b/ }).first().click()
  await set.getByText(/1 driver said yes to Sat\b.* asked again for Sun\b/).waitFor(); await boss.shot('16-change-day')
  await set.getByRole('button', { name: 'Change it for everybody' }).click(); await set.waitFor({ state: 'detached' })
  await one.getByText('3 no answer yet · 1 of them said yes before it moved').waitFor(); await boss.shot('17-moved')
  await one.getByText('said yes before it moved').click(); await sheet.getByText(/Said yes to Sat/).waitFor(); await sheet.getByText(/Said no to Sat/).waitFor(); await boss.page.waitForTimeout(300); await boss.shot('18-who'); await boss.page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' })
  await one.getByRole('button', { name: 'Change', exact: true }).click(); await set.getByLabel('What should everybody know?').fill('Practice day on Saturday. Who has room in the van?')
  await set.getByText(/The driver who said yes before it moved is told what changed, once, and still asked for Sun/).waitFor(); await boss.page.keyboard.press('Escape'); await set.waitFor({ state: 'detached' })
  await ann.go('#/activity?'); await ann.page.reload(); await ann.page.getByText('Do you still come?').waitFor(); await ann.shot('19-activity-day')
  await ann.page.getByRole('link', { name: 'Answer' }).first().click()
  await ann.news.getByText(/It was on Saturday\b.*, 09:30 when you said you'd come/).waitFor(); await ann.page.waitForTimeout(400); await ann.shot('20-was')
  ok('Ann is not counted before she says so', await ann.button("I'm coming").getAttribute('aria-pressed') === 'false')
  await ann.button("I'm coming").click(); await ann.news.getByText('Changed.', { exact: true }).waitFor({ state: 'detached' })
  ok('and is with one press', await ann.button("I'm coming").getAttribute('aria-pressed') === 'true' && (await boss.ask('more/clubs/posts', club.id)).items[0].day.yes === 1)
  await ben.page.reload(); await ben.news.getByText('Can you now?').waitFor(); await ben.shot('21-was-no')
  await ben.button("I can't").click(); await ben.news.getByText('Can you now?').waitFor({ state: 'detached' })
  await boss.news.getByText("1 coming · 1 can't · 1 no answer yet").waitFor()
  ok('Ben cannot either then, and it is as it was before the change', true)

  now('Cid wants none of it in Activity')
  await cid.go(`#/club/${club.id}`)
  const menu = async () => { await cid.button(/^More about Kerb/).click(); return cid.page.getByRole('dialog') }
  await (await menu()).getByRole('button', { name: /^Keep its news out of my Activity/ }).click(); await cid.page.getByText('Club news stays out of your Activity').waitFor()
  await (await menu()).getByRole('button', { name: /^Hear its news in Activity again/ }).waitFor(); await cid.page.keyboard.press('Escape')
  await boss.button('Tell everybody').click()
  await boss.page.getByLabel('What should everybody know?').fill('New colours for the club')
  await boss.button(/^Send to 3 drivers$/).dblclick()
  await cid.news.getByText('New colours').waitFor()
  const heard = async (p) => (await p.ask('social/activity', null)).items.filter((i) => i.kind === 'club').length
  ok('pressed twice it is said once; on Cid\'s page, and not in their Activity', (await boss.ask('more/clubs/posts', club.id)).items.length === 2 && (await heard(cid)) === 1 && (await heard(ann)) === 2)
  await cid.shot('8-muted')

  await cid.button(/^Mute, block or report/).click()
  await cid.button('Report the club news').click()
  const mod = cid.page.getByRole('dialog')
  await mod.getByText('Spam', { exact: true }).click(); await mod.getByRole('button', { name: 'Report', exact: true }).click()
  await mod.getByRole('button', { name: 'Done' }).waitFor()
  await cid.shot('9-reported')
  await mod.getByRole('button', { name: 'Done' }).click()

  now('Dee is not in it')
  await dee.go(`#/club/${club.id}`)
  await dee.button('Join the club').waitFor(); await dee.page.getByText('Join to see its dates, its news and any race days').waitFor()
  ok('and sees none of it, until she is', !(await dee.news.locator('.to-one').count()))
  await dee.button('Join the club').click()
  await dee.news.getByText('New colours').waitFor()
  ok('then all of it', (await dee.news.locator('.to-one').count()) === 2)

  now('Ben hears nothing, and answers two at once')
  await ben.page.routeWebSocket('**/api/live', (ws) => ws.close())
  await ann.page.reload(); await ann.news.getByText("1 coming · 1 can't").waitFor(); await ben.page.reload(); await ben.news.getByText('New colours').waitFor()
  let nth = 0
  await ben.page.route('**/api/more/clubs/answer', async (r) => { const wait = ++nth === 1 ? 300 : 900; await new Promise((f) => setTimeout(f, wait)); await r.continue() })
  const colours = ben.news.locator('.to-one', { hasText: 'New colours' })
  await colours.getByRole('button', { name: 'Answer', exact: true }).click(); ok('the field that a press opens has the cursor', await colours.getByRole('textbox', { name: 'Answer' }).evaluate((e) => e === document.activeElement)); await colours.getByRole('textbox', { name: 'Answer' }).fill('Green, please')
  await ben.button("I'm coming").click(); await colours.getByRole('button', { name: 'Send' }).click()
  await colours.locator('.to-lines').getByText('Green, please').waitFor(); await ben.news.getByText('2 coming').waitFor(); await ben.page.waitForTimeout(800)   // nothing is to come: the first answer over the second
  ok('and both stay as they were answered', await ben.button("I'm coming").getAttribute('aria-pressed') === 'true' && await ben.news.getByText('2 coming').count() === 1 && await colours.locator('.to-lines').getByText('Green, please').count() === 1)
  await ben.page.unrouteAll({ behavior: 'wait' })
  ok('Ann, whose page is open, is told nothing of it', await ann.news.getByText("1 coming · 1 can't").count() === 1)
  await ann.page.evaluate(() => { let away = true; const now = Date.now; Object.defineProperty(document, 'hidden', { configurable: true, get: () => away }); const turn = () => document.dispatchEvent(new Event('visibilitychange')); turn(); away = false; Date.now = () => now() + 6e4; turn(); Date.now = now; delete document.hidden })
  await ann.news.getByText('2 coming').waitFor()
  ok('and sees it on coming back to it', true)
  // The answer to what was pressed first comes last: it knows nothing of the second.
  let held = 0
  await ann.page.route('**/api/more/clubs/answer', async (r) => { const first = !held++, a = await r.fetch(); if (first) await new Promise((f) => setTimeout(f, 1500)); await r.fulfill({ response: a }) })
  const day = ann.news.locator('.to-one', { hasText: 'Practice day' })
  await day.getByRole('textbox', { name: 'Answer' }).fill('My kart is sold')
  await ann.button("I can't").click(); await ann.page.waitForTimeout(300); await day.getByRole('button', { name: 'Send' }).click()
  await day.locator('.to-lines').getByText('My kart is sold').waitFor(); await ann.page.waitForTimeout(2500)   // nothing is to come: the first answer over the second
  ok('two answers to one stay, though the first is heard of last', held === 2 && await ann.button("I can't").getAttribute('aria-pressed') === 'true' && await day.locator('.to-lines').getByText('My kart is sold').count() === 1)
  await ann.page.unrouteAll({ behavior: 'wait' })

  now('what was said before')
  await db(`INSERT INTO club_posts (id, club_id, by_id, at, text) SELECT 'old-${salt}-' || value, '${club.id}', (SELECT id FROM users WHERE handle = '${boss.handle}'), value, 'Long ago ' || value FROM json_each('[1,2,3,4,5,6]')`)
  await ann.page.reload(); await ann.news.getByText('New colours').waitFor()
  // Each press waits for what it asked for: 0.6 s were too few once (GitHub).
  for (let i = 0; i < 2; i++) { const had = await ann.news.locator('.to-one').count(); await ann.button('Show earlier news').click(); await ann.news.locator('.to-one').nth(had).waitFor() }
  await ann.button('Show earlier news').waitFor({ state: 'detached' }).catch(() => {})
  ok('is there when it is asked for', (await ann.news.locator('.to-one').count()) === 8 && !(await ann.button('Show earlier news').count()))
  const oldest = ann.news.locator('.to-one', { hasText: 'Long ago 1' })
  await oldest.getByRole('button', { name: 'Answer', exact: true }).click(); await oldest.getByRole('textbox', { name: 'Answer' }).fill('I was there'); await oldest.getByRole('button', { name: 'Send' }).click()
  await oldest.locator('.to-lines').getByText('I was there').waitFor(); await ann.page.waitForTimeout(800)   // nothing is to come: the news without it
  ok('and answered like any other', await oldest.locator('.to-lines').getByText('I was there').count() === 1)

  now('taken back')
  // The one that was said last: over it stands the day to come (SRV-101).
  await boss.news.locator('.to-one', { hasText: 'New colours' }).getByRole('button', { name: 'Take it back' }).click(); await boss.button('Take it back for everybody?').click()
  await boss.button('Write it again').click()
  ok('and can be written again', (await boss.page.getByLabel('What should everybody know?').inputValue()) === 'New colours for the club')
  await boss.page.keyboard.press('Escape')
  await ann.news.getByText('New colours').waitFor({ state: 'detached' })
  ok('for everybody', !(await dee.news.getByText('New colours').count()) || await dee.news.getByText('New colours').waitFor({ state: 'detached' }).then(() => true))
  ok('no page is wider than its window', (await Promise.all([boss, ann, ben, cid, dee].map((p) => p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)))).every(Boolean))
} catch (e) { if (e !== DONE) { bad++; console.log(`FAIL ${step}: ${e.message.split('\n').slice(0, 14).join(' | ')}`) } }
if (errors.length) { bad++; console.log(`FAIL errors: ${errors.join('\n')}`) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
