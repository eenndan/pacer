// What people who had never seen Pacer could not do where there are real people (SRV-101; docs/walks): node ../server/scripts/dev.mjs --port 8802 --state <folder>, then
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/eyes.mjs [folder for pictures]
// A club's head writes to the club's drivers, found by its name; somebody asked about a lap sees where it loses against their own; nobody signed out meets a list of nobody. Half a minute.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !saw ? '' : `: ${saw}`}`) }, errors = []
const drive = await sampleDrive(), [head, anna, bert] = await Promise.all(['head', 'anna', 'bert'].map((x) => as(`${x}_${salt}`)))
/** The sample's drive, slower by `f` in one part of it. */
const lap = (who, f) => {
  const t = drive.trace.t, trace = structuredClone(drive.trace), at = (i) => i > 40 && i < 70
  let sum = 0
  trace.t = t.map((x, i) => (i ? Math.round((sum += (x - t[i - 1]) * (at(i) ? 1 + f : 1)) * 1000) / 1000 : 0))
  trace.speed = trace.speed.map((v, i) => (at(i) ? v / (1 + f) : v))
  trace.minSpeed = Math.min(...trace.speed)
  return who.ask('social/share', { key: `eyes-${salt}-${f * 100}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
}
const club = await head.ask('social/makeClub', { name: `Eyes ${salt}`, homeTrackId: drive.track.id }), [own, slow] = await Promise.all([lap(head, 0), lap(anna, 0.3)])
await Promise.all([anna, bert].map((p) => p.ask('social/joinClub', club.id, true)))
const asked = await anna.ask('community/reviews/askReview', { postId: slow.id, ask: 'Where do I lose the most?', to: { handles: [`head_${salt}`] }, key: `eyes-ask-${salt}` })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(who, viewport) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 }), page = await ctx.newPage()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(`${who} ${e.message}`))
  await page.goto(BASE)
  if (who) { await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `${who}_${salt}`); await page.reload() }
  return { page, on: (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first(), go: (h) => page.evaluate((x) => { location.hash = x }, h),
    shot: async (what) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } } }
}
try {
  const { page, on, go, shot } = await person('head', { width: 1440, height: 900 })
  await go('#/messages')
  await on('button', 'New message').click()
  const rows = page.getByRole('group', { name: 'Drivers' }).getByRole('button')
  await rows.first().waitFor()
  await page.getByRole('searchbox', { name: 'Search drivers' }).fill(`Eyes ${salt}`)
  await page.waitForTimeout(600)
  ok('the head of a club finds its drivers by its name, and nobody else', (await rows.count()) === 2, `${await rows.count()}`)
  await shot('club')
  await page.keyboard.press('Escape')
  await go(`#/review/${asked.id}`)
  await on('heading', 'Where the time goes').waitFor()
  ok('a lap asked about without another stands beside one’s own, and says what is lost where', /\+0\.\d\d/.test(await page.locator('.rl').innerText()))
  await shot('review')
  await head.ask('social/follow', `anna_${salt}`, true)
  await page.reload()
  await go(`#/lap/${own.id}`)
  await on('button', 'Send').click()
  await on('button', 'Add to a collection').click()
  await on('button', 'New collection').click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Mine and hers')
  await page.getByRole('dialog', { name: 'New collection' }).getByRole('button', { name: 'Create' }).click()
  await on('button', 'Add more').click()
  await page.getByText('New from drivers you follow').waitFor()
  await page.getByRole('dialog', { name: 'Add laps' }).getByRole('button', { name: new RegExp(`anna_${salt}`) }).click()
  await page.keyboard.press('Escape')
  await page.getByText(/^2 laps/).waitFor()
  ok('from one lap to a collection of two, and at its page', page.url().includes('#/collection/'))
  // A club's page begins with asking somebody in, and its address goes to a driver from there.
  await go(`#/club/${club.id}`)
  await on('button', 'Invite a friend').click()
  await on('button', 'Send it to a driver').click()
  await page.getByRole('searchbox', { name: 'Search drivers' }).fill(`bert_${salt}`)
  await page.getByRole('group', { name: 'Drivers' }).getByRole('button', { name: new RegExp(`bert_${salt}`) }).click()
  await on('button', 'Chat').click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('.ms-chat').getByRole('button', { name: 'Send', exact: true }).click()
  await page.locator('.ms-chat').getByRole('link', { name: new RegExp(club.id) }).waitFor()
  ok('a club’s address goes to a driver from its page', true)
  await shot('club-sent')
  // A group of three has a name from the start, and one more comes who reads what is said from then on.
  await go('#/messages')
  await on('button', 'New message').click()
  const find = page.getByRole('searchbox', { name: 'Search drivers' }), pick = async (h) => { await find.fill(h); await page.getByRole('group', { name: 'Drivers' }).getByRole('button', { name: new RegExp(h) }).click() }
  for (const h of [`anna_${salt}`, `bert_${salt}`]) await pick(h)
  await page.getByRole('textbox', { name: 'Name of the group' }).fill('Thursday crew')
  await shot('group')
  await on('button', /^Start a group/).click()
  const chat = page.getByRole('region', { name: 'Thursday crew' })
  await chat.getByRole('textbox', { name: /^Message to/ }).fill('Before Cara came')
  await chat.getByRole('button', { name: 'Send', exact: true }).click()
  await chat.getByText('Before Cara came').waitFor()
  const cara = await as(`cara_${salt}`)
  await cara.ask('social/follow', `head_${salt}`, true)
  await chat.getByRole('button', { name: /Thursday crew/ }).click()
  await shot('menu')
  await on('button', /^Add a driver/).click()
  await pick(`cara_${salt}`)
  await on('button', 'Add').click()
  await chat.getByText('4 drivers').waitFor()
  await page.getByRole('dialog').waitFor({ state: 'detached' })   // on its way out it still has the focus, and what is typed
  await chat.getByRole('textbox', { name: /^Message to/ }).fill('Welcome Cara')
  await chat.getByRole('button', { name: 'Send', exact: true }).click()
  await chat.getByText('Welcome Cara').waitFor()
  await page.waitForTimeout(500)
  const theirs = await person('cara', { width: 390, height: 844 })
  await theirs.go('#/messages')
  await theirs.page.getByRole('link', { name: /Thursday crew/ }).first().click()
  await theirs.page.getByText('Welcome Cara').filter({ visible: true }).last().waitFor()
  ok('a group has its name, and who comes later reads from then on', !(await theirs.page.getByText('Before Cara came').count()))
  await theirs.shot('later')
  const link = await person(null, { width: 390, height: 844 })
  await link.page.getByText('For you').first().waitFor()
  // "Your story" stands there until it is known that nobody is signed in: then it is a row of others' stories, or nothing.
  const row = await link.page.waitForFunction(() => { const r = document.querySelector('[aria-label="Hot laps"]'); return r?.getAttribute('aria-busy') === 'false' && !r.querySelector('button') && { n: r.childElementCount, seen: !!r.getClientRects().length } }, null, { timeout: 10_000 }).then((h) => h.jsonValue())
  if (row.n) console.log('skip no empty band over Home: somebody has a story on this server, so its row is not empty')
  else ok('nobody has a story: no empty band over Home', !row.seen)
  await link.go(`#/lap/${own.id}`)
  await link.on('button', 'Send').waitFor()
  const head_ = await link.page.locator('#topbar').evaluate((e) => ({ top: e.getBoundingClientRect(), says: getComputedStyle(e.querySelector('.nav-brand'), '::after').content, art: document.querySelector('.lp').getBoundingClientRect().top }))
  ok('who was sent a lap reads over it what Pacer is, and can sign in', head_.top.height >= 44 && /kart/.test(head_.says) && head_.art >= head_.top.height && await link.on('button', 'Sign in').isVisible(), JSON.stringify(head_))
  await link.shot('sent')
  await link.on('button', 'Send').click()
  await link.on('button', 'Copy link').waitFor()
  await link.page.waitForTimeout(1000)
  ok('signed out there is no list of nobody', !(await link.page.locator('.sd-people').count()))
  await link.shot('send')
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
