// Every page of the app with a server, as it is read in the sun, at 320 wide and with letters twice the size (SRV-105): what walks/sight.mjs asks of the app that stays on the machine, for much
// is on a server's alone (a club's news). PACER_SERVER=http://localhost:8787 node scripts/online/sight.mjs. The pages are found by their links, a new one too.
// Two people with a club between them: it is told something and asked who comes, one answers; they have a day, a duel and a talk with words in them.
import { chromium } from 'playwright'
import { addresses } from '../addresses.mjs'
import { sampleDrive, unbroken } from '../../../server/scripts/client.mjs'
import { everyPage, everyState } from '../walks/sight.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 7), host = new URL(BASE).hostname
const browser = await chromium.launch({ channel: 'chrome', args: [...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] })
/** Two walks of one file: each has half the pages to look at, and a slow machine is done with it in its time. */
const LARGE = process.argv.includes('--large')
let bad = 0
async function* seen(page, pages) { for await (const r of addresses(page, pages, ['lap/*', 'u/*', 'club/*', 'duel/*', 'day/*', 'challenge/*', 'messages/*'])) yield r }
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'en-GB', extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${name} ${path}: ${a.error.message}`); return a.value }
  await ask('more/account/local', `${name}_${salt}`)
  const page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  // What is not there is not looked at: a page that says it could not load is no page that was read.
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) { bad++; console.log(`FAIL ${name}: ${r.status()} ${new URL(r.url()).pathname} at ${page.url().split('#')[1]}`) } })
  return { ctx, page, ask, handle: `${name}_${salt}`, go: (to) => page.goto(`${BASE}/${to}`) }
}
try {
  const boss = await person('wilhelmina', { width: 320, height: 640 }), ann = await person('ann', { width: 390, height: 844 })
  const home = (await boss.ask('social/tracks'))[0], club = await boss.ask('social/makeClub', { name: `Kerb hoppers of the ${salt}`, homeTrackId: home.id })
  await ann.ask('social/joinClub', club.id)
  const saturday = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10)
  const said = await boss.ask('more/clubs/tell', club.id, { text: 'Practice day. Who has room in the van?', on: saturday, at: '09:30', trackId: home.id }, crypto.randomUUID())
  await boss.ask('more/clubs/tell', club.id, { text: 'The gate is open at eight' }, crypto.randomUUID())
  await ann.ask('more/clubs/answer', said.id, { yes: true, text: 'Two seats and a trailer' })
  await unbroken(864e5, 30)   // a day is made of a lap that was driven on it
  await boss.ask('more/clubs/change', said.id, { on: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), at: '11:00' })
  const drive = await sampleDrive(), lap = (track) => ({ track, lapTimeS: drive.lapTimeS, trace: drive.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Wide at the hairpin, twice', visibility: 'public' })
  const his = await boss.ask('social/share', lap({ name: `Farm track ${salt}` }))
  await boss.ask('social/share', lap({ id: his.track.id }))
  const hers = await ann.ask('social/share', lap({ id: his.track.id }))
  await boss.ask('more/clubs/tell', club.id, { text: 'Look where the second one loses it', attach: { kind: 'compare', a: his.id, b: hers.id } }, crypto.randomUUID())
  const talk = await ann.ask('community/messages/startThread', [boss.handle])
  await ann.ask('community/messages/send', talk.id, { text: 'I bring the trailer' })
  const duel = await boss.ask('community/duels/askDuel', { handle: ann.handle, trackId: his.track.id, vehicleClass: 'Senior', format: 'best', days: 7 })
  await ann.ask('community/duels/answerDuel', duel.id, true)
  await ann.ask('community/duels/sayInDuel', duel.id, 'See you at the first corner')
  const from = new Date().setHours(0, 0, 0, 0), day = await boss.ask('community/days/makeDay', { trackId: his.track.id, from, to: from + 864e5, date: new Date(from + 432e5).toISOString().slice(0, 10) })
  await boss.ask('community/days/sayInDay', day.id, 'Rain at three')
  const pages = ['#/', '#/explore', '#/tracks', `#/track/${home.id}`, '#/records', '#/clubs', `#/club/${club.id}`, `#/club/${club.id}?tab=results`, `#/club/${club.id}?tab=ranking`, `#/club/${club.id}?tab=drivers`, `#/club/${club.id}?tab=more`, `#/duel/${duel.id}`, '#/challenges', '#/days', '#/duels', '#/messages', '#/activity', '#/me', '#/me?privacy', '#/library', '#/reviews', '#/analysis', '#/search?q=ot', '#/card', '#/about']
  // One organises, at 320 wide; the other answered, and has large letters.
  await Promise.all([[boss, 16, [['light', 320]]], [ann, 32, [['light', 390], ['dark', 768]]]].filter(([, standard]) => LARGE === standard > 16).map(async ([who, standard, looks]) => {
    // And what they said is there, before it is looked at.
    for (const [at, words] of [[`#/club/${club.id}`, 'Who has room in the van?'], [`#/duel/${duel.id}`, 'See you at the first corner'], [`#/messages/${talk.id}`, 'I bring the trailer'], ...(who === boss ? [[`#/day/${day.id}`, 'Rain at three']] : [])]) { await who.go(at); await who.page.getByText(words).filter({ visible: true }).first().waitFor() }
    await everyPage(who, standard, looks, '', (page) => seen(page, pages)).then((is) => console.log(`ok   ${looks[0][1]} wide, letters of ${standard}: ${is}`), (e) => { bad++; console.log(`FAIL ${looks[0][1]} wide, letters of ${standard}: ${e.message}`) })
    // What only a server's app has behind a press: the code a club is joined by, and club news among what shows in Activity.
    if (who === ann) await everyState(who, [
      ['a day that has moved', async () => { await who.go(`#/club/${club.id}`); await who.page.getByText('Do you still come?').first().waitFor() }],
      ['...in Activity', async () => { await who.go('#/activity'); await who.page.getByText(/moved .* to /).first().waitFor() }],
      ['a conversation with a duel in it', async () => { await who.go(`#/messages/${talk.id}`); await who.page.locator('.ms-beside').first().waitFor() }],
    ]).then((is) => console.log(`ok   ${is}`), (e) => { bad++; console.log(`FAIL ${e.message}`) })
    else await everyState(who, [
      ['the code of a club', async () => { await who.go(`#/club/${club.id}`); await who.page.getByRole('button', { name: /^More about/ }).first().click(); await who.page.getByRole('button', { name: /^Invite/ }).click(); await who.page.locator('.inv-code').waitFor() }],
      ['what a club is told, with laps', async () => {
        const { page } = who
        await who.go(`#/club/${club.id}`)
        await page.getByRole('button', { name: 'Tell everybody' }).first().click()
        await page.getByLabel('What should everybody know?').fill('Who is quicker here?')
        await page.getByRole('button', { name: 'Leave it out' }).or(page.getByRole('button', { name: 'Add laps to compare' })).waitFor()
        if (await page.getByRole('button', { name: 'Add laps to compare' }).count()) { await page.getByRole('button', { name: 'Add laps to compare' }).click(); const pick = page.getByRole('dialog', { name: 'Attach' }); for (const i of [0, 1]) await pick.locator('.ap-list button').nth(i).click(); await pick.getByRole('button', { name: /^Attach/ }).last().click() }
        await page.getByRole('button', { name: 'Leave it out' }).waitFor()
      }],
      // One that somebody has said yes to, moved: how it is changed, and what the other one has of it.
      ['a day of the club changed, in its month', async () => {
        const { page } = who, one = page.getByRole('listitem').filter({ hasText: 'Who has room in the van?' }).first()
        await who.go(`#/club/${club.id}`)
        // What the bin asks of what has no day is the widest thing in a head; looked at, not pressed.
        const bare = page.getByRole('listitem').filter({ hasText: 'The gate is open at eight' })
        await bare.getByRole('button', { name: 'Take it back' }).click()
        await bare.getByRole('button', { name: 'Take it back for everybody?' }).waitFor()
        const out = await bare.evaluate((e) => Math.max(...[...e.querySelectorAll('header > *')].map((x) => x.getBoundingClientRect().right)) - e.getBoundingClientRect().right)
        if (out > 0) throw new Error(`what the bin asks is ${Math.round(out)} px out of its card`)
        const lines = await one.locator('header .k-meta').evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)))
        if (lines > 1) throw new Error(`when it was said stands on ${lines} lines, squeezed by the buttons beside it`)
        await one.getByRole('button', { name: 'Change', exact: true }).click()
        await page.getByRole('button', { name: 'Another day' }).click()
        await page.locator('.to-month').waitFor()
        const over = await page.locator('.to-days > span').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.innerText))
        if (over.length) throw new Error(`weekdays lie over each other: ${over}`)
      }],
      ['what shows in Activity', async () => { await who.go('#/activity'); await who.page.getByRole('button', { name: 'What shows in Activity' }).click(); await who.page.getByRole('switch', { name: /Club news/ }).waitFor() }],
    ]).then((is) => console.log(`ok   ${is}`), (e) => { bad++; console.log(`FAIL ${e.message}`) })
  }))
} catch (e) { bad++; console.log(`FAIL ${e.message.split('\n').slice(0, 9).join(' | ')}`) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
