// A page half loaded, and the line goes (SRV-94): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/halfway.mjs [--all | parts of names [a way]]
// By itself two pages in two ways, for each pull request; `--all`: each page in every way, four minutes.
// Each page in a browser that was never here, as from a link that somebody sent. The line goes after a part of what it asks for, app files too, for ten seconds. Meanwhile it has to say
// what it waits for; and once the line is back it has to have, by itself, all that it has on a good line.
// A part is one of what the page asks for itself, and not of what the app fetches for other pages once this one is there (later.ts): half of it all lay behind the page, where there is nothing to say (SRV-96).
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', [, , asked = '', onlyWay = ''] = process.argv, few = process.argv.length < 3, only = few ? 'home,lap' : asked === '--all' ? '' : asked, AWAY = 10_000
/** `share`: of what a good line brings, so much came. `hangs`: nobody says that it is dead. */
const WAYS = { 'the page, and nothing of it': { api: 0 }, 'cut a third of the way': { share: 0.33 }, 'cut two thirds of the way': { share: 0.67 }, 'silent half-way': { share: 0.5, hangs: true } }
const PAGES = { home: '#/', watch: '#/watch', explore: '#/explore', lap: '#/lap/s1', driver: '#/u/apex_otter', tracks: '#/tracks', track: '#/track/{track}', compare: '#/compare?a=s1&b=s2', clubs: '#/clubs', comparisons: '#/analysis', activity: '#/activity', messages: '#/messages', library: '#/library' }
let bad = 0
const table = {}, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
// No 3D where there is no graphics card, as keep.mjs has it.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await wait(250) } return false }
let free = 4
const line = [], turn = async (f) => { if (free) free--; else await new Promise((ok) => line.push(ok)); try { return await f() } finally { const next = line.shift(); if (next) next(); else free++ } }
/** What is written there, without what moves by itself: figures, times, and the corner that Watch names for two seconds as the lap goes by it. */
const words = async (page) => new Set((await page.locator('main').last().evaluate((m) => [...m.querySelectorAll('.w-begun')].reduce((t, e) => t.replace(e.innerText, ''), m.innerText))).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3))
async function open(state) { const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, storageState: state }), page = await ctx.newPage(); page.setDefaultTimeout(8000); return { ctx, page } }
try {
  const one = await open(), ask = async (path, ...args) => (await (await one.page.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json()).value
  await one.page.goto(BASE); await ask('more/account/local', `half_${Math.random().toString(36).slice(2, 7)}`)
  const track = (await ask('social/post', 's1')).track.id, state = (await one.page.reload(), await wait(1500), await one.ctx.storageState())   // who reads is known to this browser
  await one.ctx.close()
  await Promise.all(Object.entries(PAGES).filter(([n]) => only.split(',').some((o) => n.includes(o))).map(async ([name, at]) => {
    const url = `${BASE}/${at.replace('{track}', track)}`, good = await turn(async () => {
      const { ctx, page } = await open(state)
      let n = 0, own = 0
      await ctx.exposeFunction('__later', () => { own ||= n })
      await ctx.addInitScript(() => new PerformanceObserver((l) => { if (l.getEntriesByName('pacer:later').length) window.__later() }).observe({ type: 'mark', buffered: true }))
      await ctx.route('**/*', (r) => { if (!/\/media\//.test(r.request().url())) n++; return r.continue() })
      await page.goto(url)
      // All of it: what is written there has stayed the same for a while.
      let was = '', since = Date.now()
      await until(async () => { const now = [...await words(page)].sort().join(); if (now !== was || await page.locator('main [aria-busy=true]').count()) { was = now; since = Date.now() } return now && Date.now() - since > 3000 }, 25_000)
      const is = { n: own || n, words: await words(page) }
      await ctx.close()
      return is
    })
    await Promise.all(Object.entries(WAYS).filter(([w]) => (few ? /nothing|third of/.test(w) : w.includes(onlyWay))).map(([way, how]) => turn(async () => {
      const { ctx, page } = await open(state), out = [], held = [], lost = new Set()
      let n = 0, dead = false, timer = 0
      const most = how.api === undefined ? Math.max(3, Math.round(good.n * how.share)) : Infinity
      await ctx.route('**/*', (r) => {
        const is = r.request().url(), what = `${is.split('/').pop()}${is.includes('/api/') ? ` ${(r.request().postData() ?? '').slice(0, 60)}` : ''}`   // one address is asked many things
        if (is.startsWith('data:')) return r.continue()
        if (!timer && (n++ >= most || (how.api === 0 && is.includes('/api/')))) { dead = true; timer = setTimeout(() => { dead = false; for (const x of held) void x.abort().catch(() => {}) }, AWAY) }
        if (!dead) { lost.delete(what); return r.continue() }
        lost.add(what)
        return how.hangs ? void held.push(r) : r.abort()
      })
      try {
        await page.goto(url, { waitUntil: 'commit' })
        if (!(await until(async () => dead, 8000))) { out.push('nothing more was asked') } else {
          await wait(AWAY - 1000)
          const says = (await page.locator('body').innerText()).match(/offline|doesn't answer|is slow|didn't load|still trying|waiting/i)
          if (!says) out.push(`says nothing of it: "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 80)}"`)
          let left = [...good.words]
          if (!(await until(async () => { const is = await words(page); left = [...good.words].filter((w) => !is.has(w)); return is.size > 0 && left.length <= good.words.size * 0.06 }, 22_000))) out.push(`${left.length} of ${good.words.size} words never come: ${left.slice(0, 12).join(' ')}`)
          const byHand = page.getByRole('button', { name: /try again|load it again|reload/i }).filter({ visible: true })
          if (!(await until(async () => !(await byHand.count()), 14_000))) out.push('it wants to be asked again by hand')
        }
      } catch (e) { out.push(`could not be tried: ${e.message.split('\n')[0]}`) }
      if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${name}-${way.replace(/\W+/g, '-')}.png` })
      // Red twice after a merge, and well in 42 cuts at other places and at a sixth of the speed: which file it was, nobody could say (SRV-94).
      if (out.length) out.push(`asked for in vain and not again: ${[...lost].slice(0, 12).join(' ') || 'nothing'}`)
      const say = out.join('; ') || 'holds'
      if (out.length) bad++
      ;(table[name] ??= {})[way] = say
      console.log(`${out.length ? 'FAIL' : 'ok  '} ${name}, ${way}${out.length ? `: ${say}` : ''}`)
      clearTimeout(timer)
      await ctx.close()
    })))
  }))
  if (!asked || asked === '--all') {
    // One of the first files comes only the fourth time, and the app without it: it was loaded again some seconds later, with a film or a word on its way.
    const { ctx, page } = await open(state)
    let loads = 0, asks = 0
    page.on('request', (r) => { if (r.isNavigationRequest()) loads++ })
    await ctx.route(/\/assets\/SocialApp-[^/]*\.js$/, (r) => (asks++ < 3 ? r.abort() : r.continue()))
    // What sees to the line comes after that file was given up twice, as on a slow machine.
    await ctx.route(/\/assets\/(nav|offline)-[^/]*\.js$/, async (r) => { await wait(1500); await r.continue() })
    await page.goto(`${BASE}/#/lap/s1`)
    const there = await until(() => page.getByRole('button', { name: /comments?$/ }).filter({ visible: true }).first().isVisible(), 25_000)
    await wait(5000)
    const well = there && loads === 1 && asks > 3
    if (!well) bad++
    console.log(`${well ? 'ok  ' : 'FAIL'} a page that has come up is not loaded again for one file${well ? '' : `: there ${there}, loaded ${loads} times, the file asked ${asks} times`}`)
    await ctx.close()
  }
  // The file of a page hangs, and nothing else: the way there stood empty without a word, for a question that hangs says so and a file did not (SRV-96).
  if (!asked || asked === '--all') {
    const { ctx, page } = await open(state), held = []
    await page.goto(`${BASE}/#/`)
    await page.locator('.fd-feed').waitFor(); await wait(1000)
    await ctx.route(/\/assets\/Clubs-[^/]*\.js/, (r) => void held.push(r))
    await page.evaluate(() => { location.hash = '#/clubs' })
    const says = await until(async () => held.length && await page.getByText('The server is slow. Still waiting').isVisible(), 9500)
    for (const r of held) await r.continue().catch(() => {})
    await ctx.unroute(/\/assets\/Clubs-[^/]*\.js/)
    const there = await until(async () => await page.locator('main h1').filter({ hasText: /clubs/i }).isVisible() && !(await page.getByText('Still waiting').count()), 12_000)
    // And the next one that hangs says so too: the first wait was ended twice, as its file came and as its page was left.
    const late = []
    await page.evaluate(() => { location.hash = '#/' }); await page.locator('.fd-feed').waitFor(); await wait(500)
    await ctx.route(/\/assets\/Challenges-[^/]*\.js/, (r) => void late.push(r))
    await page.evaluate(() => { location.hash = '#/challenges' })
    const next = await until(async () => late.length && await page.getByText('The server is slow. Still waiting').isVisible(), 9500)
    for (const r of late) await r.continue().catch(() => {})
    if (!next) bad++
    console.log(`${next ? 'ok  ' : 'FAIL'} and so does the next page whose file hangs${late.length ? '' : ' (the file was not asked for)'}`)
    if (!says || !there) bad++
    console.log(`${says && there ? 'ok  ' : 'FAIL'} a page whose own file hangs says so, and no more once it is there${says ? '' : ': it says nothing'}${there ? '' : ': it is not there, or says it still'}${held.length ? '' : ' (the file was not asked for)'}`)
    await ctx.close()
  }
  // One question of Explore's list has no answer: the rest was shown and kept, and shown again once the line was back, and that question was never asked again (10 of its 57 words never came, SRV-96). Watch has the same list.
  for (const [what, at] of !asked || asked === '--all' ? [['Explore', '#/explore'], ['Watch', '#/watch']] : []) {
    const { ctx, page } = await open(state)
    let dead = false, cut = false, again = 0
    await ctx.route('**/api/**', (r) => {
      const near = /"sort":"pace"/.test(r.request().postData() ?? '')
      if (near && !cut) { cut = dead = true; setTimeout(() => { dead = false }, AWAY) }
      if (dead) return r.abort()
      if (near) again++
      return r.continue()
    })
    await page.goto(`${BASE}/${at}`)
    let there = await until(async () => again, 16_000)
    // Under a film that runs Watch is not made anew: then it comes with the laps after these, as one gets there.
    for (let i = 0; !there && what === 'Watch' && i < 12; i++) { await page.keyboard.press('ArrowDown'); there = await until(async () => again, 1500) }
    there ||= await until(async () => again, 10_000)
    if (!there) bad++
    console.log(`${there ? 'ok  ' : 'FAIL'} a question of ${what}'s list that had no answer is asked again once the line is back${cut ? '' : ' (it was not asked at all)'}`)
    await ctx.close()
  }
  // Who reads, and their own laps, is not answered as Compare asks for it: it said so in a line of its own, with "Try again", and that stood there though the line was back (39 of its 44 words, SRV-96).
  if (!asked || asked === '--all') {
    const { ctx, page } = await open(state), byHand = page.locator('main').getByRole('button', { name: 'Try again' })
    let dead = false, cut = false
    await ctx.route('**/api/**', (r) => {
      if (!cut && /circle\/known/.test(r.request().url()) && /"own"/.test(r.request().postData() ?? '')) { cut = dead = true; setTimeout(() => { dead = false }, AWAY) }
      // That one, and what is asked beside a page: with any other in vain, the page is made anew by itself.
      return dead && /circle\/known|account\/state|social\/unread|more\/(kept|requests)\//.test(r.request().url()) ? r.abort() : r.continue()
    })
    await page.goto(`${BASE}/#/compare`)
    // That it says so meanwhile is no condition: it asks again all the while, and may have it before there was anything to say.
    const there = await until(async () => cut, 20_000) && await until(async () => !dead && !(await byHand.count()) && await page.locator('.cv-hero').isVisible(), 45_000)
    if (!there) bad++
    console.log(`${there ? 'ok  ' : 'FAIL'} Compare asks again by itself for what did not come${there ? '' : cut ? await byHand.count() ? ': it waits for a press' : ': it is not there' : ' (it was not asked)'}`)
    await ctx.close()
  }
  // The corners of a lap are worked out beside the page, by a file of its own. Where that did not come twice they were left out for good, on a phone without a word (red on main, 29 December: 19 of 83 words).
  for (const [what, lose, ok] of (!asked || asked === '--all' ? [['comes the fifth time', 4, async (page) => until(() => page.getByText('at the slowest point').first().isVisible(), 25_000)],
    ['is there no more', Infinity, async (page, back) => {
      const again = page.locator('#corners').getByRole('button', { name: 'Try again' })
      if (!(await until(() => again.isVisible(), 40_000))) return false
      // Pressed once it is all asked for again, and its place stays meanwhile.
      back(); await again.click()
      return await page.locator('#corners').isVisible() && until(async () => await page.getByText('at the slowest point').first().isVisible() && !(await again.count()), 25_000)
    }]] : [])) {
    const { ctx, page } = await open(state)
    let asks = 0, gone = lose === Infinity
    await ctx.route(/\/assets\/compare\.worker-/, (r) => (asks++ < lose && (gone || lose !== Infinity) ? (gone ? r.fulfill({ status: 404, body: '' }) : r.abort()) : r.continue()))
    await page.goto(`${BASE}/#/lap/s1`)
    const well = await ok(page, () => { gone = false }) && asks > 2
    if (!well) bad++
    console.log(`${well ? 'ok  ' : 'FAIL'} a lap whose corners' file ${what}: ${lose === Infinity ? 'it says so, and one press has them' : 'they are there'}${well ? '' : `; asked ${asks} times, and it says ${JSON.stringify((await page.locator('#corners').innerText().catch(() => 'nothing')).slice(0, 120))}`}`)
    await ctx.close()
  }
  const ways = Object.keys(WAYS).filter((w) => (few ? /nothing|third of/.test(w) : w.includes(onlyWay)))
  console.log(`\n| | ${ways.join(' | ')} |\n|---|${ways.map(() => '---').join('|')}|`)
  for (const [name, by] of Object.entries(table)) console.log(`| ${name} | ${ways.map((w) => by[w] ?? '–').join(' | ')} |`)
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
