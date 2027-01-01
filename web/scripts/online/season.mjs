// A driver after a season, one back after three weeks and an organiser on the evening after a race (SRV-101; docs/walks): what stopped them, each with its line. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/season.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One line may fail and the next are asked all the same: what a build before the mends does not have is said line by line. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n')[0]) } }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a)) }
const drive = await sampleDrive(), DAY = 864e5, [ida, max, tom] = await Promise.all(['ida', 'max', 'tom'].map((x) => as(`${x}_${salt}`)))
const lap = (who, f) => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `season-${salt}-${Math.round(f * 1000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
}
const first = await lap(ida, 1.4); await db(`UPDATE laps SET created_at = ${Date.now() - 3e5} WHERE id = '${first.id}'`)
const best = await lap(ida, 1.31), byS = (Math.round(first.lapTimeS * 1000) - Math.round(best.lapTimeS * 1000)) / 1000
await ida.ask('social/updateMe', { handle: `ida_${salt}`, name: 'Ida', homeTrackId: drive.track.id })
// Behind her, followed, and then past her; and a like, which is not that.
await lap(max, 1.32); await ida.ask('social/follow', `max_${salt}`); await lap(max, 1.3)
await tom.ask('social/like', best.id); await tom.ask('social/follow', `ida_${salt}`)
const club = await max.ask('social/makeClub', { name: `Season ${salt}`, homeTrackId: drive.track.id })
await Promise.all([ida, tom].map((p) => p.ask('social/joinClub', club.id)))
const two = (x) => String(x).padStart(2, '0'), iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }, soon = iso(Date.now() + 6 * DAY), gone = new Date(Date.now() - 5 * 36e5), hour = `${two(gone.getHours())}:${two(gone.getMinutes())}`
const race = await max.ask('more/clubs/tell', club.id, { text: 'Race day', on: iso(gone.getTime()), at: hour }), next = await max.ask('more/clubs/tell', club.id, { text: 'Next one', on: soon })
for (const text of [`Results: ${BASE}/#/compare/${first.id}/${best.id}.`, 'Thank you all']) await max.ask('more/clubs/tell', club.id, { text })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who, viewport = { width: 390, height: 844 }) {
  // Without the app being put by: 800 files, out of a server on the same machine, just as the first pages are pressed (SRV-94). `first`, `person`, `tabs`, `together` and others go with it.
  const phone = viewport.width < 768, ctx = await browser.newContext({ serviceWorkers: 'block', viewport, isMobile: phone, hasTouch: phone }), page = await ctx.newPage()
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `${who}_${salt}`)
  await page.reload()
  return { page, on: (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first(), go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
}
try {
  const { page, on, go, shot } = await person('ida'), dialog = page.getByRole('dialog'), close = async () => { for (let i = 0; i < 3 && await dialog.count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(400) } }

  await go('#/activity')
  await page.locator('.ac-what').first().waitFor()
  await line('who follows somebody is told that they went past', () => page.locator('.ac-what').filter({ hasText: `max_${salt} was` }).filter({ hasText: /quicker than you at/ }).waitFor())
  await line('a race that was driven asks nobody any more', async () => { await page.locator('.ac-what').filter({ hasText: 'asked who comes' }).filter({ hasText: 'Race day' }).waitFor() })
  await shot('activity')
  await line('what is told of a day leads to that day', async () => {
    await page.locator('.ac-what').filter({ hasText: 'Next one' }).click()
    const it = page.locator(`#told-${next.id}`)
    await it.waitFor()
    await page.waitForTimeout(400)
    return await it.evaluate((e) => { const r = e.getBoundingClientRect(); return e === document.activeElement && r.top >= 0 && r.top < innerHeight / 2 }) || 'it is elsewhere'
  })
  // Her last lap, corner by corner, against the quickest other there and what she drove a day before (SRV-103, docs/walks/2026-12-28-lap-page.md).
  await db(`UPDATE laps SET created_at = ${Date.now() - 9 * DAY} WHERE id = '${first.id}'`)
  await go(`#/lap/${best.id}`)
  await line('a lap’s page holds each corner against the quickest there', async () => { const t = await page.locator('#corners .dr-head p').first().innerText(); return /^Against the quickest Senior lap here, .+, \d:\d\d\.\d{3}$/.test(t) || t })
  await line('and against her lap of the day before', async () => { const t = await page.locator('#corners .dr-head p').nth(1).innerText(); return /^Some corners also against your lap before, \d:\d\d\.\d{3} \(shared .+\)$/.test(t) || t })
  // The name of a corner on the picture is that corner: the lap began from its beginning (SRV-101).
  await line('a corner pressed by its name on the picture goes round, and it is said how good it is', async () => {
    const at = await page.locator('.ls-numbers > b', { hasText: /^C3$/ }).boundingBox()
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    await page.locator('.ls-chip.on', { hasText: 'C3' }).waitFor({ timeout: 4000 })
    const t = await page.locator('.ls-stand').innerText()
    return /^C3 .*(slower|quicker|as quick)/i.test(t) || t
  })
  await line('of a lap that is not her best it is said at its top how good she is', async () => { await go(`#/lap/${first.id}`); const t = await page.locator('.ls-stand').getByText(/best public lap here /).innerText(); return new RegExp(`best public lap here 0?:?.*${String(Math.round(best.lapTimeS * 1000) % 1000).padStart(3, '0')}, \\d+(st|nd|rd|th) of \\d+ drivers`).test(t) || t })
  // One's own page (SRV-103, docs/walks/2026-12-28-own-page.md).
  await go('#/me')
  await line('one’s own page begins with each track, its best time and how much quicker it is', async () => { const row = page.getByRole('region', { name: 'Your best times' }).getByRole('listitem').first(); await row.waitFor(); const t = await row.innerText(); return t.includes(`.${String(Math.round(best.lapTimeS * 1000) % 1000).padStart(3, '0')}`) || t })
  await line('and that time is the lap itself', async () => { const h = await page.getByRole('region', { name: 'Your best times' }).getByRole('link').first().getAttribute('href'); return h === `#/lap/${best.id}` || h })
  await line('who follows one is told by name', async () => { await on('button', /^1\s*Followers?$/).click(); await dialog.getByRole('link', { name: `@tom_${salt}` }).waitFor() })
  await shot('followers'); await close()
  await line('and one’s page can be shown to somebody from there', async () => { await on('button', 'Share page').click(); await dialog.getByRole('heading', { name: 'Share your page' }).waitFor() })
  await shot('sharepage'); await close()
  await go(`#/club/${club.id}`)
  const news = page.locator('main.soc')
  await news.waitFor()
  // On a slow machine the days of the club come after its news: all of it is shown in one step, and what is read or about to be pressed does not move for it.
  await page.route('**/api/more/races/of', async (r) => { await new Promise((f) => setTimeout(f, 2500)); await r.continue().catch(() => {}) }); await page.reload()
  await line('what comes late moves nothing that is shown', async () => {
    const last = news.getByText('Thank you all'), y = async () => (await last.isVisible() ? Math.round((await last.boundingBox())?.y ?? -1) : null), seen = []
    // However late it comes: from its first moment on.
    for (const end = Date.now() + 25_000; seen.length < 30 && Date.now() < end; await page.waitForTimeout(100)) { const at = await y(); if (at !== null) seen.push(at) }
    return seen.length > 5 && Math.max(...seen) - Math.min(...seen) < 3 || `it stood at ${[...new Set(seen)].join(', ') || 'nowhere'}`
  })
  await page.unroute('**/api/more/races/of')
  await line('the day to come stands over what was said since', async () => /Next one/.test(await news.locator('.to-one').first().innerText()) || await news.locator('.to-one').first().innerText())
  await line('and does not put the last two that were said out of sight', async () => { for (const x of ['Thank you all', 'Results:']) await news.getByText(x).first().waitFor(); return true })
  await line('an address in it is seen to be a link', async () => /underline/.test(await news.getByRole('link', { name: 'See the comparison' }).first().evaluate((e) => getComputedStyle(e).textDecorationLine)) || 'it looks like the rest')
  await shot('club')
  await line('the address in it leads there', async () => {
    const more = news.getByRole('button', { name: 'Show earlier news' })
    if (await more.count()) await more.click()
    await news.getByRole('link', { name: 'See the comparison' }).click()
    await page.waitForURL(new RegExp(`#/compare/${first.id}/${best.id}`))
  })
  await go(`#/club/${club.id}`)
  await line('nor does the club’s page ask about the race', async () => {
    const more = news.getByRole('button', { name: 'Show earlier news' }), old = news.locator('.to-one').filter({ hasText: 'Race day' })
    await news.locator('.to-one').first().waitFor(); if (await more.count()) await more.click()
    await old.waitFor()
    return !(await old.getByRole('button', { name: "I'm coming" }).count()) || 'it does'
  })

  await go('#/activity')
  await line('what stands in Activity is chosen there', async () => {
    await on('button', 'What shows in Activity').click()
    await dialog.getByRole('switch', { name: /^Likes/ }).click()
    await shot('switches')
    await close()
    await page.waitForTimeout(300)
    return !(await page.locator('.ac-what').filter({ hasText: 'liked your' }).count()) && await page.locator('.ac-what').count() > 1 || 'the like is there'
  })
  await line('nor is it counted, and the server knows', async () => {
    let has = ''
    for (let i = 0; i < 20 && has !== 'laps'; i++) { has = (await ida.ask('more/kept/since')).records.find((r) => r.c === 'my-look' && r.id === 'quiet')?.v?.v ?? ''; await page.waitForTimeout(250) }
    const was = await ida.ask('social/unread'); await max.ask('social/like', best.id)
    return has === 'laps' && await ida.ask('social/unread') === was || `${has}, ${was} and ${await ida.ask('social/unread')}`
  })
  await line('in Settings it is the same', async () => { await go('#/me?privacy'); const s = page.getByRole('switch', { name: /^Likes/ }); await s.waitFor(); await shot('settings'); const off = !(await s.isChecked()); await s.click(); return off || 'it is on' })

  await go(`#/recap/${new Date().getFullYear()}`)
  await page.locator('.rc-time').waitFor()
  await line('a season is sent as the two laps that say so, with words', async () => {
    await page.locator('.rc-bar').getByRole('button', { name: 'Send' }).click()
    await dialog.getByRole('button', { name: 'Send to somebody else' }).click()
    const say = dialog.getByRole('textbox', { name: 'Write a message' })
    await say.waitFor()
    await shot('season-send')
    let all = false   // once the sheet stands: a moment before, on a busy machine, the field is as low as an empty one
    for (let i = 0; i < 20 && !all; i++) { all = await say.evaluate((e) => e.scrollHeight <= e.clientHeight + 1); if (!all) await page.waitForTimeout(150) }
    const words = await say.inputValue(), what = await dialog.locator('.snd-what').innerText()
    await page.waitForTimeout(200); await close()
    return /* early in a year the first day was in the one before */ ['on the first day', 'the best before'].some((x) => words.includes(`${byS.toFixed(3)} s quicker than ${x}`)) && all && new RegExp(`${byS.toFixed(3)}\\s+s quicker`).test(what) && !/[+−]/.test(what) || `${words} / ${what}`
  })
  await go('#/me?progress')
  await line('and from Progress, which says how much since the first day', async () => {
    await page.getByText(/^Best day, .* quicker than on .*, the first (dry |)day/).first().waitFor()
    await page.getByRole('button', { name: 'Send the two' }).first().click()
    await dialog.getByRole('button', { name: 'Send to somebody else' }).waitFor()
    await page.waitForTimeout(300); await close()
  })
  await shot('progress')
  await go('#/me?goals')
  await line('one’s own track is the first of the goal’s', async () => { const chip = page.locator('.soc-goal-new .k-chips').first().getByRole('button').first(); await chip.waitFor(); return await chip.getAttribute('aria-pressed') === 'true' && (await chip.innerText()).trim() === drive.track.name || await chip.innerText() })
  await shot('goal')
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
