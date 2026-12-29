// What a browser still holds of what was given and is taken back (SRV-98): a lap made private while its page was closed, a club left, somebody signed out, and somebody else who sits down there. Everything the browser keeps
// is read out, and the pages are looked at with and without a line. What the server answers then: server/scripts/try/taken.mjs. PACER_SERVER=... node scripts/online/taken.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), n = (x) => `tk_${x}_${salt}`, word = (x) => `${x}word${salt}`
const { as, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, pic = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, step = (t) => console.log(`-- ${t}`), errors = []
const until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 150))) if (await f().catch(() => false)) return true; return false }
const drive = await sampleDrive(), [own, fr] = await Promise.all(['own', 'fr'].map((x) => as(n(x)))), day = new Date().toISOString().slice(0, 10)
const share = (who, more = {}) => who.ask('social/share', { track: { name: `Taken ${salt}` }, lapTimeS: drive.lapTimeS, trace: drive.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
await fr.ask('social/follow', n('own'))
const lap = await share(own, { caption: word('lap') }), at = { track: { id: lap.track.id } }, other = await share(own, { ...at, caption: word('other') }), close = await share(own, { ...at, caption: word('close'), visibility: 'followers' })
const paper = await own.ask('community/analyses/postAnalysis', { a: other.id, b: lap.id, title: word('paper'), text: '', notes: [], visibility: 'public' })
await own.ask('social/comment', lap.id, word('said'), 10)
const club = await own.ask('social/makeClub', { name: `Taken ${salt}`, homeTrackId: lap.track.id }), race = `rc-${salt}-taken-walk`
await fr.ask('social/joinClub', club.id)
await own.ask('more/races/put', club.id, race, [{ k: 'day', title: word('race'), on: day, heats: 1 }, { k: 'driver', id: 'd1', kart: '7', name: word('racer') }, { k: 'time', driver: 'd1', heat: 1, ms: 45678 }], crypto.randomUUID())
const talk = await own.ask('community/messages/startThread', [n('fr')])
await own.ask('community/messages/send', talk.id, { text: word('message') })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
let page
/** The page opened anew, as after it was closed. */
async function open(hash) {
  await page?.close()
  page = await ctx.newPage()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${BASE}/${hash}`)
}
const shot = async (what) => { if (shots) await page.screenshot({ path: `${shots}/${++pic}-${what}.png` }) }
const ask = (path, ...args) => page.evaluate(async ([path, args]) => (await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json()).value, [path, args])
const main = () => page.getByRole('main'), says = (t) => main().getByText(t, { exact: false }).filter({ visible: true }).first(), sees = async (t) => until(() => says(t).isVisible())
/** All that this browser keeps, with where each lies. */
const kept = () => page.evaluate(async () => {
  const out = []
  for (const [name, s] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]]) for (const k of Object.keys(s)) out.push([`${name} ${k}`, s.getItem(k)])
  for (const { name } of await indexedDB.databases()) await new Promise((yes) => { const q = indexedDB.open(name); q.onerror = yes; q.onsuccess = async () => { for (const s of q.result.objectStoreNames) { const [ks, vs] = await Promise.all(['getAllKeys', 'getAll'].map((m) => new Promise((ok) => { const g = q.result.transaction(s).objectStore(s)[m](); g.onsuccess = () => ok(g.result) }))); ks.forEach((k, i) => out.push([`${name}/${s} ${JSON.stringify(k)}`, JSON.stringify(vs[i])])) } q.result.close(); yes() } })
  for (const c of await caches.keys()) for (const r of await (await caches.open(c)).keys()) if (/\/(api|media)\//.test(r.url)) out.push([`cache ${c}`, r.url])
  return out
})
const holds = async (...what) => (await kept()).flatMap(([k, v]) => what.filter((w) => k.includes(w) || v?.includes(w)).map((w) => `${w} in ${k.slice(0, 90)}`))

await open('')
await ask('more/account/local', n('fr'))

step('a lap is looked at, and its page closed; then it is made private')
await open(`#/lap/${lap.id}`)
ok('it is there', await sees(word('lap')))
await page.evaluate((h) => { location.hash = h }, `#/user/${n('own')}`)
ok('and on its driver’s page', await until(async () => (await holds(lap.id)).length > 1))
await open(`#/club/${club.id}`)
await says(word('race')).waitFor()
await page.evaluate((h) => { location.hash = h }, `#/race/${race}`)
ok('and a race day of the club', await sees(word('racer')))
// What was looked for has a space in it, and is kept by its words: by that one nothing at all was forgotten.
await page.evaluate((h) => { location.hash = h }, '#/tracks')
await main().getByRole('searchbox').or(main().getByRole('textbox')).first().fill(`Taken ${salt}`)
ok('and a search with a space in it is kept', await until(async () => (await kept()).some(([k]) => k.includes(`Taken ${salt}`))))
await open(`#/analysis/${paper.id}`)
ok('and a comparison', await sees(word('paper')) && await until(async () => (await holds(word('paper'))).length > 0))
await page.close(); page = null
await own.ask('community/analyses/editAnalysis', paper.id, { visibility: 'private' })
await own.ask('social/setVisibility', lap.id, 'private')
await open(`#/lap/${lap.id}`)
ok('opened again it is not there', await until(async () => !(await main().innerText()).includes(word('lap')) && /isn.t here|not here/i.test(await main().innerText())), await main().innerText())
ok('nor does this browser keep it, or a word that was said of it', await until(async () => !(await holds(word('lap'), word('said'))).length, 4000), (await holds(word('lap'), word('said'))).join(' · '))
await open(`#/analysis/${paper.id}`)
ok('nor the comparison, once it was not there', await until(async () => !(await holds(word('paper'))).length, 6000), (await holds(word('paper'))).join(' · '))
await ctx.route('**/api/**', (r) => r.abort())
await open(`#/lap/${lap.id}`)
await page.waitForTimeout(3000)   // nothing is to come: what must not come
ok('nor is it there without a line', !(await main().innerText()).includes(word('lap')), (await main().innerText()).slice(0, 200))
await shot('no-line')
await ctx.unroute('**/api/**')

step('their session runs out while a time is not sent yet')
await open(`#/race/${race}`); await says(word('racer')).waitFor(); await page.waitForTimeout(1500)   // nothing is to come: what it still writes down
await page.evaluate((k) => { const r = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...r, due: [{ k: 'time', driver: 'd1', heat: 1, ms: 44321 }], wrong: 'held' })) }, `pacer.race.${race}`)
const session = (await ctx.cookies()).filter((c) => /session/.test(c.name)); await ctx.clearCookies({ name: /session/ })
await open(`#/club/${club.id}`); await main().getByRole('button', { name: /^Join/ }).first().waitFor(); await page.waitForTimeout(2000)   // nothing is to come: what must not go
ok('the race day keeps its names for whoever types it', (await holds(word('racer'))).length === 1)
await ctx.addCookies(session); await open('')
ok('and it is there again with them', await until(() => page.evaluate((k) => !!localStorage.getItem(k)?.includes('44321'), `pacer.race.${race}`)))
await page.evaluate((k) => { const { wrong, ...r } = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...r, due: [] })) }, `pacer.race.${race}`)

step('they leave the club, on another device')
await fr.ask('social/joinClub', club.id, false)
await open(`#/club/${club.id}`)
await main().getByRole('button', { name: /^Join/ }).first().waitFor()
ok('the names of its race day are not here any more', await until(async () => !(await holds(word('racer'))).length, 6000), (await holds(word('racer'))).join(' · '))
await shot('left')

step('they sign out')
await open(`#/lap/${close.id}`)
ok('a lap for followers is there', await sees(word('close')))
await page.evaluate((h) => { location.hash = h }, `#/messages/${talk.id}`)
ok('and a message', await sees(word('message')))
await main().getByRole('textbox').first().fill(word('typed'))
// News for a club of their own, begun and not sent: it lay beside their settings, and stayed (SRV-98, two at one computer).
const ownClub = await fr.ask('social/makeClub', { name: `Own ${salt}` })
await open(`#/club/${ownClub.id}`); await main().getByRole('button', { name: 'Tell everybody' }).first().click(); await page.getByRole('dialog').getByRole('textbox').first().fill(word('news')); await page.keyboard.press('Escape')
ok('half a word to their club is kept while they are here', await until(async () => (await holds(word('news'))).length > 0))
// And half a review, and what was said over two laps and is not sent: the last as the page lays it, for there is no microphone here.
const asked = await own.ask('community/reviews/askReview', { postId: other.id, ask: 'Where?', to: { handles: [n('fr')] }, key: `taken-${salt}` })
await open(`#/review/${asked.id}`); await main().getByRole('textbox').first().or(main().getByRole('button', { name: /Add a note|Write/ }).first()).first().waitFor()
if (!(await main().getByRole('textbox').count())) await main().getByRole('button', { name: /Add a note|Write/ }).first().click()
await main().getByRole('textbox').first().fill(word('review'))
ok('half a review is kept while they are here', await until(async () => (await holds(word('review'))).some((x) => x.includes('pacer-community'))), (await holds(word('review'))).join(' · '))
await page.evaluate(async (w) => { const id = localStorage.getItem('pacer.online.who'); await new Promise((yes) => { const q = indexedDB.open('pacer-community'); q.onsuccess = () => { const t = q.result.transaction('records', 'readwrite'); t.objectStore('records').put({ c: `~${id}|talk-drafts`, id: 'x', v: { id: 'x', by: id, at: 1, talk: { words: w } } }); t.oncomplete = () => { q.result.close(); yes() } } }) }, word('spoken'))
await page.evaluate((h) => { location.hash = h }, '#/me?privacy')
await page.getByRole('button', { name: /^Sign out Your laps/ }).click()
await page.getByText('You are signed out').waitFor()
const all = ['close', 'other', 'message', 'typed', 'news', 'review', 'spoken', 'racer', 'said'].map(word)
ok('nothing of it is in this browser', !(await holds(...all)).length, (await holds(...all)).join(' · '))
await page.goBack().catch(() => {})
await page.waitForTimeout(1500)   // nothing is to come: what must not come
ok('nor behind Back', !(await page.locator('body').innerText()).match(new RegExp(all.join('|'))))

step('a film of a recording is kept here, and somebody else signs in at this browser')
await fr.ask('social/me').then(async () => { await open(''); await ask('more/account/local', n('fr')); await open(''); await until(() => page.evaluate(() => !!localStorage.getItem('pacer.online.who'))) })
/** Eight bytes for a film, and the recording it is of, as src/store/ownFilm.ts names it. */
const put = (name = 'GX010001.MP4', lined = false) => page.evaluate(async ([name, lined]) => {
  const c = { name, size: 8, lastModified: 1 }
  let h = 0x811c9dc5
  for (const x of `${c.name}|${c.lastModified}`) h = Math.imul(h ^ x.charCodeAt(0), 0x01000193) >>> 0
  const f = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('films', { create: true })).getFileHandle(`${h.toString(16)}-${c.size}`, { create: true }), w = await f.createWritable()
  await w.write(new Uint8Array(8)); await w.close()
  // One without GPS, lined up by hand with a lap (SRV-104.44): no recording has it, and whoever signed in next had it swept.
  if (lined) return localStorage.setItem('pacer.compare.films', JSON.stringify([{ lap: '32.000 900', name, size: 8, turn: 0, marks: [{ id: 'start', at: 0, t: 1, frame: 0.04 }], post: 'x', who: 'Ann', files: [c] }]))
  await new Promise((ok, no) => { const q = indexedDB.open(`pacer@${localStorage.getItem('pacer.online.who')}`); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('sessions', 'readwrite'); t.objectStore('sessions').put({ id: 'taken-rec', name: 'GX010001', date: null, savedAt: 1, laps: [], chapters: [c], cached: false }); t.oncomplete = () => { q.result.close(); ok() } } })
}, [name, lined])
const films = () => page.evaluate(async () => { const all = []; try { for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('films')).keys()) all.push(k) } catch { /* no such folder */ } return all.length })
await open('#/analyse'); await page.waitForTimeout(1500); await put(); await put('HELM0001.MP4', true)   // nothing is to come: her store, made as the page opens
ok('it is there, and one that was lined up by hand', await films() === 2)
await ask('more/account/local', n('guest')); await open(''); await until(() => page.evaluate((h) => document.body.innerText.length > 0 && !!localStorage.getItem('pacer.online.who'), 0))
await ctx.addInitScript(() => { const now = Date.now, on = Number(sessionStorage.getItem('later') ?? 0); Date.now = () => now() + on })
for (const ms of [0, 3e5]) { await page.evaluate((x) => sessionStorage.setItem('later', x), String(ms)); await page.reload(); await page.evaluate(() => { location.hash = '#/me?privacy' }); await page.getByText('this browser allows').first().waitFor().catch(() => {}); await page.waitForTimeout(1500) }   // nothing is to come: what must not go
ok('five minutes on both are still there, though this one has no such recording', await films() === 2, `${await films()} of 2`)
ok('and is not told of', !(await page.locator('body').innerText()).includes('Films of recordings'))

step('its own driver comes back, and closes the account')
await page.evaluate(() => sessionStorage.removeItem('later'))
await ask('more/account/local', n('fr')); await open('#/me?privacy')
await open(`#/compare/${other.id}/${close.id}`); await until(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith(`pacer.compare.recent:${localStorage.getItem('pacer.online.who')}`)))); await open('#/me?privacy')
ok('both are there for them', await films() === 2 && await until(() => page.evaluate(() => localStorage.getItem('pacer.online.open') === localStorage.getItem('pacer.online.who'))))
const theirId = await page.evaluate(() => localStorage.getItem('pacer.online.who')), named = async () => (await kept()).filter(([k]) => k.includes(theirId)).map(([k]) => k.slice(0, 90))
await page.evaluate(() => { location.hash = '#/me?privacy' })
await page.getByRole('button', { name: 'Close the account', exact: true }).click()
const sheet = page.getByRole('dialog')
await sheet.getByRole('textbox').fill(n('fr')); await sheet.getByRole('button', { name: 'Close the account', exact: true }).click()
await page.getByText('Your account is closed').first().waitFor()
ok('it goes with the list of their recordings', await until(async () => await films() === 0, 5000), `${await films()} left`)
ok('and nothing here is under their name any more', await until(async () => !(await named()).length, 5000), (await named()).join(' · '))

ok('nothing broke on the way', !errors.length, errors.join(' · '))
await browser.close()
process.exit(bad ? 1 : 0)
