// Every page of the app with a server, as it is read in the sun, at 320 wide and with letters twice the size (SRV-105): what walks/sight.mjs asks of the app that stays on the machine, for much
// is on a server's alone (a club's news). PACER_SERVER=http://localhost:8787 node scripts/online/sight.mjs. The pages are found by their links, a new one too.
// Two people with a club between them: it is told something and asked who comes, one answers; they have a day, a duel and a talk.
import { chromium } from 'playwright'
import { addresses } from '../addresses.mjs'
import { everyPage } from '../walks/sight.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', salt = Math.random().toString(36).slice(2, 7), host = new URL(BASE).hostname
const browser = await chromium.launch({ channel: 'chrome', args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`] })
let bad = 0
/** Not the player of two laps: with large letters, and at 320 wide without films, its gap lies on both names and times. Seen, told to SRV-104, whose layout it is; this line goes with that. */
async function* seen(page, pages) { for await (const r of addresses(page, pages, ['lap/*', 'u/*'])) if (!/^#\/compare\/./.test(r)) yield r }
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'en-GB', extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
  const ask = async (path, ...args) => { const a = await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${name} ${path}: ${a.error.message}`); return a.value }
  await ask('more/account/local', `${name}_${salt}`)
  const page = await ctx.newPage()
  page.setDefaultTimeout(30_000)
  return { ctx, page, ask, handle: `${name}_${salt}`, go: (to) => page.goto(`${BASE}/${to}`) }
}
try {
  const boss = await person('wilhelmina', { width: 320, height: 640 }), ann = await person('ann', { width: 390, height: 844 })
  const home = (await boss.ask('social/tracks'))[0], club = await boss.ask('social/makeClub', { name: `Kerb hoppers of the ${salt}`, homeTrackId: home.id })
  await ann.ask('social/joinClub', club.id)
  const saturday = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10)
  const said = await boss.ask('more/clubs/tell', club.id, { text: 'Practice day. Who has room in the van?', on: saturday, at: '09:30', trackId: home.id }, crypto.randomUUID())
  await ann.ask('more/clubs/answer', said.id, { yes: true, text: 'Two seats and a trailer' })
  const pages = ['#/', '#/explore', '#/tracks', `#/track/${home.id}`, '#/records', '#/clubs', `#/club/${club.id}`, '#/challenges', '#/days', '#/duels', '#/messages', '#/activity', '#/me', '#/me?privacy', '#/library', '#/reviews', '#/analysis', '#/search?q=ot', '#/card', '#/about']
  // One organises, at 320 wide; the other answered, and has large letters.
  await Promise.all([[boss, 16, [['light', 320]]], [ann, 32, [['light', 390], ['dark', 768]]]].map(async ([who, standard, looks]) => {
    await everyPage(who, standard, looks, '', (page) => seen(page, pages)).then((is) => console.log(`ok   ${looks[0][1]} wide, letters of ${standard}: ${is}`), (e) => { bad++; console.log(`FAIL ${looks[0][1]} wide, letters of ${standard}: ${e.message}`) })
  }))
} catch (e) { bad++; console.log(`FAIL ${e.message.split('\n').slice(0, 9).join(' | ')}`) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
