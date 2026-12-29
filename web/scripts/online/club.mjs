// A club where one looks for it, and on its page what one came for (SRV-101; docs/walks, "By cause, over all rounds"): 44 of the last 206 halts were on this one page. Each line is one of them. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/club.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n')[0]) } }
const drive = await sampleDrive(), names = ['pia', 'one', 'two', 'three', 'sam', 'last'], [pia, ...them] = await Promise.all(names.map((x) => as(`${x}_${salt}`)))
const lap = (who, f, visibility = 'public') => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `club-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility })
}
await monthOld(pia)   // somebody new may tell less in an hour
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
/** Five an hour is what one may tell; here an hour goes by between them. */
const hourLater = async () => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: `DELETE FROM limits WHERE key LIKE 'club-tell|%'` }) })).json(); if (!a.success) throw new Error(JSON.stringify(a)) }
const club = await pia.ask('social/makeClub', { name: `Kerb ${salt}`, homeTrackId: drive.track.id })
await Promise.all(them.map((p) => p.ask('social/joinClub', club.id)))
// More than the page is sent at first, and fewer than it shows at most: eight of twenty were nowhere.
const crowd = await Promise.all(Array.from({ length: 10 }, (_, i) => as(`c${i}_${salt}`))); await Promise.all(crowd.map((p) => p.ask('social/joinClub', club.id)))
// The first two are nearer to each other than GPS can tell; Sam is fourth.
const laps = await Promise.all([1.2, 1.2006, 1.21, 1.22, 1.23].map((f, i) => lap(them[i], f))), own = await lap(them[3], 1.25, 'followers')
const two = (x) => String(x).padStart(2, '0'), day = (k) => { const d = new Date(Date.now() + k * 864e5); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
for (const on of [day(5), day(12)]) await pia.ask('more/clubs/tell', club.id, { text: `Drive on ${on}`, on })
for (const text of ['First word', 'Second word']) await pia.ask('more/clubs/tell', club.id, { text })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who) {
  // Without the app being put by: 800 files, out of a server on the same machine, just as the first pages are pressed (SRV-94). `first`, `person`, `tabs`, `together` and others go with it.
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), page = await ctx.newPage()
  page.setDefaultTimeout(8_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  if (who) { await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `${who}_${salt}`); await page.reload() }
  return { page, dialog: page.getByRole('dialog'), on: (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first(), go: (h) => page.evaluate((x) => { location.hash = x }, h), shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
}
const inSight = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(), bar = document.getElementById('nav')?.getBoundingClientRect(); return r.top >= 0 && r.bottom <= (bar && bar.top > innerHeight / 2 ? bar.top : innerHeight) })
try {
  const boss = await person('pia'), sam = await person('sam'), out = await person(null)

  await boss.go('#/messages')
  await line('a club stands among the conversations', async () => { await boss.page.getByRole('link', { name: new RegExp(`Kerb ${salt}.*Your club`) }).click(); await boss.page.waitForURL(new RegExp(`#/club/${club.id}`)) })
  await boss.go(`#/club/${club.id}`)
  const result = boss.page.locator('.cb-res')
  await line('who was quickest today is in the first window of a phone', async () => { const first = result.locator('li').first(); await first.waitFor(); await boss.page.waitForTimeout(600); return /one_/.test(await first.innerText()) && await inSight(first) || 'it is not' })
  await boss.shot('now')
  await line('that two are too near for GPS is said once, and not beside a name', async () => { const all = await result.innerText(); return /Too close for GPS to tell who was quicker: one_\w+ and two_\w+ \(0\.0\d\d s\)/.test(all) && !/level/i.test(all) || all })
  await line('the days to come and the last two words all stand there', async () => { const news = boss.page.locator('main.soc'); await news.waitFor(); const all = await news.innerText(); return [`Drive on ${day(5)}`, `Drive on ${day(12)}`, 'First word', 'Second word'].every((x) => all.includes(x)) && all.indexOf(day(5)) < all.indexOf(day(12)) || all })
  await line('the result is told to the club where it stands', async () => {
    await result.getByRole('button', { name: 'Tell the club this result' }).click()
    const say = boss.dialog.getByRole('textbox').first()
    await say.waitFor()
    const words = await say.inputValue()
    await boss.shot('tell')
    await boss.dialog.getByRole('button', { name: /^Send to/ }).click()
    await boss.dialog.waitFor({ state: 'detached' })
    await boss.page.getByRole('link', { name: 'See the day' }).first().click()
    await boss.page.waitForURL(/#\/clubday\//)
    await boss.page.waitForFunction(() => document.querySelector('.cd-head h1')?.getBoundingClientRect().width > 250).catch(() => {})   // told of below
    const wide = await boss.page.getByRole('heading', { level: 1 }).evaluate((e) => e.getBoundingClientRect().width)
    return /1\. one_\w+ \d:\d\d\.\d{3}\n2\. two_\w+ \+0\.0\d\d\n3\. three_\w+ \S+\nToo close for GPS to tell: one_/.test(words) && !/http/.test(words) && wide > 250 || `${words}, ${wide}`
  })
  await line('a press on whoever was first opens their lap, and leaves the order', async () => { await boss.page.locator('.cd-laps li a').first().click(); await boss.page.waitForURL(new RegExp(`#/lap/${laps[0].id}`)) })
  await boss.shot('lap')
  await line('a lap is told to the club from Send', async () => {
    await hourLater()
    await boss.on('button', 'Send').click()
    await boss.dialog.getByRole('button', { name: `Tell Kerb ${salt}` }).click()
    const say = boss.dialog.getByRole('textbox').first()
    await say.waitFor()
    const words = await say.inputValue()
    await boss.page.locator('.to-with .cc').waitFor()
    await boss.shot('told')
    await boss.dialog.getByRole('button', { name: /^Send to/ }).click()
    await boss.page.getByRole('button', { name: 'See it' }).click()
    await boss.page.locator('main.soc').locator('.to-one:focus .cc-map, .to-one:focus canvas, .to-one:focus img').first().waitFor()
    return words.includes(`one_${salt}`) && await boss.dialog.count() === 0 || words
  })

  await sam.go(`#/club/${club.id}`)
  await line('one’s own place stands under the first three', async () => { const rows = sam.page.locator('.cb-res li'); await rows.nth(3).waitFor(); const r = (await rows.nth(3).innerText()).replace(/\s+/g, ' '); return /^4 You .*\+/.test(r) || r })
  await sam.shot('mine')
  await line('the ranking says that it is of all time, and "level" beside nobody', async () => { await sam.on('radio', 'Ranking').click(); await sam.on('heading', 'Best laps of all time').waitFor(); await sam.page.locator('.bd-podium li').nth(2).waitFor(); const all = await sam.page.getByRole('main').innerText(); return !/level/i.test(all) || all.match(/.*level.*/i)[0] })
  await line('who runs it is said to whoever is in it', async () => { await sam.on('radio', 'Drivers').click(); const first = sam.page.locator('.gr-people li').first(); await first.waitFor(); return new RegExp(`pia_${salt}[^]*Runs the club`).test(await first.innerText()) || await first.innerText() })
  await line('and all of its drivers are to be had there', async () => { await sam.on('button', 'Show all 16').click(); await sam.page.locator('.gr-people li').nth(15).waitFor(); return await sam.page.locator('.gr-people li').count() === 16 || `${await sam.page.locator('.gr-people li').count()}` })
  await line('a name in the news leads to the person', async () => { await sam.go(`#/club/${club.id}`); await sam.page.locator('main.soc .to-one').getByRole('link', { name: `pia_${salt}` }).first().click(); await sam.page.waitForURL(new RegExp(`#/u/pia_${salt}`)) })
  await line('a lap for followers alone is not offered to the club', async () => { await sam.go(`#/lap/${own.id}`); await sam.on('button', 'Send').click(); await sam.dialog.getByRole('button', { name: 'Copy link' }).waitFor(); await sam.page.waitForTimeout(500); return !(await sam.dialog.getByRole('button', { name: /^Tell / }).count()) || 'it is' })   // nothing is to come: its clubs, once they have answered

  await out.go(`#/club/${club.id}`)
  await line('whoever is not in it is told that plans are for its drivers, and sees none', async () => { await out.page.getByText('Join to see its dates, its news and any race days').waitFor(); const all = await out.page.getByRole('main').innerText(); return !all.includes('Drive on') && !/Runs the club/.test(all) || all })
  const top = await out.page.evaluate(async (id) => (await (await fetch('/api/more/clubs/top', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: id }) })).json()).value, club.id)
  ok('nor does the server say who runs it', top.id === club.id && !('by' in top))
  // SRV-103: the club at its track, and its next day there for whoever is in it.
  const here = async (p) => { await p.go(`#/track/${drive.track.id}`); const row = p.page.locator('.tp-place > div', { hasText: `Kerb ${salt}` }); await row.waitFor(); return (await row.innerText()).replace(/\s+/g, ' ') }
  await line('the track’s page has the next day of one’s club', async () => { const t = await here(sam); return new RegExp(`^Here [A-Z][^,]*,? .*with your club, Kerb ${salt}`).test(t) && !/Clubs?: Kerb/.test(t) || t })
  await line('and to anybody else the club, and no day', async () => { const t = await here(out); return /Members see (its|their) days/.test(t) && !t.includes('your club') && !/, with/.test(t) || t })
  await out.shot('out')
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
