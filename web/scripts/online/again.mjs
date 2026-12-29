// What was sent and arrived, though the page never heard so, and is sent again (SRV-87): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/again.mjs
// Each time the server gets the question, and the line breaks before its answer, at each of the page's own tries (SRV-94), until it gives the words back. The driver presses again, and it
// must be there once. (What a break of a moment does, and a page that is closed: badline.mjs.)
import { chromium } from 'playwright'
import { sampleDrive } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${more}`}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
async function person(name) {
  // Without the worker that keeps the pages: a line it opens is not one that can be cut here.
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } })).newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(15_000)
  // The 45 s of a page's own tries in 4: its clock goes twelve times as fast, and so do the waits between them.
  await page.addInitScript(() => { const real = window.setTimeout, now = Date.now.bind(Date), from = now(); Date.now = () => from + (now() - from) * 12; window.setTimeout = (f, ms = 0, ...a) => real(f, ms >= 1000 ? ms / 12 : ms, ...a) })
  const ask = (path, ...args) => page.evaluate(async ([path, args]) => { const a = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(); if (a.error) throw new Error(`${path}: ${a.error.code}: ${a.error.message}`); return a.value }, [path, args])
  await page.goto(BASE)
  await ask('more/account/local', handle)
  await page.reload()
  return { page, ask, handle, go: (h) => page.evaluate((x) => { location.hash = x }, h) }
}
try {
  const given = await sampleDrive(), [ann, ben] = await Promise.all([person('ann'), person('ben')]), { page, ask } = ann
  delete given.trace.openMs
  const lap = (p, track) => p.ask('social/share', { track, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
  const hers = await lap(ann, { name: `Again ${salt}` }), track = hers.track.id, his = await lap(ben, { id: track })
  await ask('social/follow', ben.handle, true); await ben.ask('social/follow', ann.handle, true)
  /** The next question to `path` arrives; its answer does not. */
  let cut = 0
  const lose = (path, before = async () => {}) => { let n = 0; return page.route(`**/api/${path}`, async (r) => { await r.fetch(); cut++; if (!n++) await before(); await r.abort() }) }
  /** The page has given up, by its own word: what it is sending is written down until then (online/due.ts). Taken from its silence instead, a slow machine's pause between two tries was the end,
   *  the line was mended too early and the next try got there: the words could not come back (SRV-94). */
  const givenUp = async (path) => {
    for (let i = 0; i < 300 && await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.'))); i++) await page.waitForTimeout(100)
    await page.unroute(`**/api/${path}`)
  }
  const twice = async (name, { path, at, press, count, back }) => {
    if (process.argv[2] && !name.includes(process.argv[2])) return
    try {
      // Loaded anew: the page before has a field of the same name, for a moment more.
      await ann.go(at); await page.reload()
      const was = cut
      await lose(path)
      await press(false)
      for (let i = 0; i < 200 && cut === was; i++) await page.waitForTimeout(100)
      await givenUp(path)
      await back?.()
      const heard = page.waitForResponse((r) => r.url().endsWith(path))
      await press(true)
      await heard
      await page.waitForTimeout(300)   // nothing is to come: a second one
      const n = await count()
      ok(`${name}: once`, cut > was + 1 && n === 1, `(${n} times, cut ${cut - was})`)
    } catch (e) { ok(name, false, e.message.split('\n').slice(0, 4).join(' ')) }
  }
  const field = (name, words) => async () => { const f = page.getByRole('textbox', { name }); await f.fill(words); await f.press('Enter') }
  const still = (name, words) => async () => { const f = page.getByRole('textbox', { name }); for (let i = 0; i < 50 && (await f.inputValue()) !== words; i++) await page.waitForTimeout(100); if ((await f.inputValue()) !== words) throw new Error(`the words are not back: "${await f.inputValue()}"`); await page.waitForTimeout(200) }

  const t = await ask('community/messages/startThread', [ben.handle]), say = /^Message to/
  await twice('a message', { path: 'community/messages/send', at: `#/messages/${t.id}`, press: field(say, 'Late there'), back: still(say, 'Late there'), count: async () => (await ask('community/messages/messages', t.id)).items.filter((m) => m.text === 'Late there').length })
  if (!process.argv[2] || 'a message'.includes(process.argv[2])) {
    // Two that say the same are two; and what was begun meanwhile stays, after what comes back.
    const f = page.getByRole('textbox', { name: say })
    await f.fill('Yes'); await f.press('Enter'); await f.fill('Yes'); await f.press('Enter')
    const yes = async () => (await ask('community/messages/messages', t.id)).items.filter((m) => m.text === 'Yes').length
    for (let i = 0; i < 100 && await yes() < 2; i++) await page.waitForTimeout(150)
    await page.waitForTimeout(500)   // nothing is to come: a third
    ok('the same said twice is there twice', await yes() === 2)
    await lose('community/messages/send', async () => { await f.fill('And then') })
    await f.fill('First'); await f.press('Enter')
    await page.waitForTimeout(500); await givenUp('community/messages/send')
    await still(say, 'First\nAnd then')().then(() => ok('what comes back does not lose what was begun, nor is it lost', true), (e) => ok('what comes back does not lose what was begun, nor is it lost', false, e.message))
  }
  // The page takes the server for back (its own look is answered) and nothing else is: it was made anew under a message on its way, stood there without a field, and the words were lost.
  // So they were for whoever had gone to another page as it was given up, and for whoever was back in the conversation by then.
  let asked = Date.now(), all = 0
  page.on('request', (r) => { if (r.url().includes('/api/')) { asked = Date.now(); all++ } })
  const quiet = async () => { for (let i = 0; i < 100 && Date.now() - asked < 800; i++) await page.waitForTimeout(100) }
  for (const [what, words, away] of [['here', 'Still here', null], ['on another page', 'Gone on', false], ['back in it before it is given up', 'Been away', true]]) {
    if (process.argv[2] && !'words on their way'.includes(process.argv[2])) break
    const f = page.getByRole('textbox', { name: say }), line = /\/api\/(?!more\/account\/state)/, at = `#/messages/${t.id}`
    let gone = 0
    try {
      await ann.go('#/tracks'); await ann.go(at); await f.fill('')
      // All of the page is there: what was still asked for as the line went made it anew before anything was written (4 of 12 on a slow machine).
      await quiet()
      await page.route(line, (r) => r.abort())
      // Until it is written down as on its way: mended before that, the line takes the message there, and nothing comes back.
      await f.fill(words); await f.press('Enter'); await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.')))
      if (away !== null) { await ann.go('#/tracks'); await f.waitFor({ state: 'detached' }) }
      if (away) { await page.route('**/api/community/messages/send', (r) => r.abort()); await page.unroute(line); await ann.go(at); await f.waitFor() }
      for (let i = 0; i < 300 && await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.'))); i++) { if (away === null && !(await f.count())) gone++; await page.waitForTimeout(100) }
      await page.waitForTimeout(300)
      await page.unrouteAll()
      if (away === false) { await ann.go(at); await f.waitFor() }
      await still(say, words)()
      ok(`words on their way, ${what}: they come back`, !gone, `the field was away for ${gone} looks`)
      await f.fill('')
    } catch (e) { ok(`words on their way, ${what}: they come back`, false, e.message.split('\n')[0]); await page.unrouteAll() }
  }
  if (!process.argv[2] || 'a server that answers little'.includes(process.argv[2])) {
    // It answers the page's own look and nothing else: the page was made anew eight times a second, and asked for everything each time.
    const rest = /\/api\/(?!more\/account\/state)/
    await ann.go('#/tracks'); await quiet()
    await page.route(rest, (r) => r.abort())
    await ann.go(`#/messages/${t.id}`)
    await page.waitForTimeout(3000)
    const was = all
    await page.waitForTimeout(5000)   // a minute of the page's
    const n = all - was
    await page.unroute(rest)
    const back = await page.getByRole('textbox', { name: say }).waitFor({ timeout: 12_000 }).then(() => true, () => false)
    ok('a server that answers little is not asked without end, and the page comes with it', n < 120 && back, `(${n} questions in a minute, the page ${back ? 'came' : 'did not come'})`)
  }
  const d = await ask('community/duels/askDuel', { handle: ben.handle, trackId: track, vehicleClass: 'Senior', format: 'best', days: 7 })
  await ben.ask('community/duels/answerDuel', d.id, true)
  await twice('a word in a duel', { path: 'community/duels/sayInDuel', at: `#/duel/${d.id}`, press: field('Say something', 'Come on'), back: still('Say something', 'Come on'), count: async () => (await ask('community/duels/duelTalk', d.id)).filter((w) => w.text === 'Come on').length })
  // Of the day her lap was driven on, which may be over by now.
  const from = new Date(hers.createdAt).setHours(0, 0, 0, 0), day = await ask('community/days/makeDay', { trackId: track, from, to: from + 864e5, date: new Date(from + 432e5).toISOString().slice(0, 10) })
  await twice('a word on a day', { path: 'community/days/sayInDay', at: `#/day/${day.id}`, press: field('Say something', 'Rain at three'), back: still('Say something', 'Rain at three'), count: async () => (await ask('community/days/dayTalk', day.id)).filter((w) => w.text === 'Rain at three').length })
  // Sent, and the page closed in the same breath: what one types is kept for one's other devices as well, and it came back out of there into the field, though it was sent.
  if (!process.argv[2] || 'closed as it is sent'.includes(process.argv[2])) {
    const f = page.getByRole('textbox', { name: say }), sent = async (words) => (await ask('community/messages/messages', t.id)).items.filter((m) => m.text === words).length
    const shelf = () => page.evaluate(() => new Promise((ok, no) => { const q = indexedDB.open('pacer-community'); q.onerror = no; q.onsuccess = () => { const all = q.result.transaction('records').objectStore('records').getAll(); all.onsuccess = () => { q.result.close(); ok(JSON.stringify(all.result.filter((r) => r.c.endsWith('|my-drafts')))) } } }))
    // Closed before the shelf had written that they are gone, which is a matter of milliseconds; and the message itself is held, so that the next page sends it.
    const closed = async (words, before = () => {}, between = () => {}) => {
      await ann.go(`#/messages/${t.id}`); await page.reload(); await f.waitFor()
      // On the server too: this page's clock runs ahead, and what goes up after another device's words would be the later.
      const up = page.waitForResponse((r) => r.url().endsWith('/more/kept/put') && r.request().postData().includes(words))
      await f.fill(words); await up
      for (let i = 0; i < 100 && !(await shelf()).includes(words); i++) await page.waitForTimeout(100)
      const kept = (await shelf()).includes(words)
      await page.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (r) { const is = put.call(this, r); if (r.c?.endsWith('|my-drafts')) this.transaction.abort(); return is } })
      await page.route('**/api/community/messages/send', () => {}, { times: 1 })
      await f.press('Enter')
      await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.')))
      await page.evaluate(before)
      const me = await page.evaluate(() => localStorage.getItem('pacer.online.who'))
      await page.goto('about:blank'); await between(me)
      await page.goto(`${BASE}/#/messages/${t.id}`); await f.waitFor()
      return kept
    }
    const one = `At once ${salt}`, kept = await closed(one)
    for (let i = 0; i < 100 && !(await sent(one)); i++) await page.waitForTimeout(150)
    await page.waitForTimeout(2500)   // nothing is to come: the words, back in the field
    ok('closed as it is sent: it is there once, and no longer in its field', kept && await sent(one) === 1 && await f.inputValue() === '' && !(await shelf()).includes(one), `kept ${kept}, there ${await sent(one)}, the field "${await f.inputValue()}"`)
    // And closed before it was even on its way: then these are the only words there are.
    const two = `Not yet ${salt}`
    await closed(two, () => { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.due.')) localStorage.removeItem(k) })
    for (let i = 0; i < 100 && await f.inputValue() !== two; i++) await page.waitForTimeout(100)
    ok('closed before it is sent: the words are in their field', await f.inputValue() === two && await sent(two) === 0, `there ${await sent(two)}, the field "${await f.inputValue()}"`)
    await f.fill('')
    // Written on at another device meanwhile: what was sent is sent, and the newer words stay.
    const three = `Sent ${salt}`, more = `Sent ${salt}, and more`
    await closed(three, () => {}, async (me) => {
      const id = `typed.${t.id}`, a = await page.context().request.post(`${BASE}/api/more/kept/put`, { headers: { Origin: BASE }, data: { 0: [{ c: 'my-drafts', id, v: { id, ver: 1, v: JSON.stringify({ text: more }) }, at: Date.now() }], 1: me } })
      if (!a.ok()) throw new Error(`the other device: ${a.status()} ${await a.text()}`)
    })
    for (let i = 0; i < 100 && (await sent(three) !== 1 || await f.inputValue() !== more); i++) await page.waitForTimeout(150)
    await page.waitForTimeout(1500)   // nothing is to come: the end of them
    ok('closed as it is sent, and written on elsewhere: the newer words stay', await sent(three) === 1 && await f.inputValue() === more, `there ${await sent(three)}, the field "${await f.inputValue()}"`)
    await f.fill('')
  }
  // Typed in the moment the field is there: the page emptied it once more just after.
  if (!process.argv[2] || 'typed at once'.includes(process.argv[2])) {
    const at = await ann.page.context().newPage()
    await at.addInitScript(() => new MutationObserver((_, o) => { const f = document.querySelector('.dy-talk input'); if (!f) return; o.disconnect(); f.value = 'Early'; f.dispatchEvent(new Event('input', { bubbles: true })) }).observe(document, { childList: true, subtree: true }))
    await at.goto(`${BASE}/#/day/${day.id}`)
    await at.locator('.dy-talk input').waitFor()
    await at.waitForTimeout(1000)   // nothing is to come: an empty field in its place
    const is = await at.locator('.dy-talk input').inputValue()
    ok('what is typed on a day as the field comes stays', is === 'Early', `"${is}"`)
    await at.close()
  }
  const x = await ask('community/analyses/postAnalysis', { a: hers.id, b: his.id, title: 'Two', text: '', notes: [], visibility: 'public' })
  await twice('a comment on a comparison', { path: 'community/analyses/commentAnalysis', at: `#/analysis/${x.id}`, press: field('Your comment', 'Later'), back: still('Your comment', 'Later'), count: async () => (await ask('community/analyses/analysisComments', x.id)).filter((c) => c.text === 'Later').length })
  // Left as it is on its way, and it arrives though nobody hears so: the words are there as one comes back, and pressed again they are there once.
  const word = page.getByRole('textbox', { name: 'Say something' }), about = page.getByRole('textbox', { name: 'Your comment' }), below = page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).filter({ visible: true }).first()
  for (const [what, path, at, f, said] of [
    ['a word in a duel', 'community/duels/sayInDuel', `#/duel/${d.id}`, word, () => ask('community/duels/duelTalk', d.id)],
    ['a word on a day', 'community/days/sayInDay', `#/day/${day.id}`, word, () => ask('community/days/dayTalk', day.id)],
    ['a comment on a comparison', 'community/analyses/commentAnalysis', `#/analysis/${x.id}`, about, () => ask('community/analyses/analysisComments', x.id)],
    ['a comment on a lap', 'community/places/commentAt', `#/lap/${his.id}?talk`, below, () => ask('community/places/commentsAt', his.id)],
  ]) {
    const name = `left on its way, ${what}`, words = `Left ${salt}`
    if (process.argv[2] && !name.includes(process.argv[2])) continue
    try {
      await ann.go(at); await page.reload(); await f.waitFor(); await f.fill('Half of it'); await page.reload(); await f.waitFor()
      const half = await f.inputValue()
      ok(`${what}: half of it is there after the page is loaded anew`, half === 'Half of it', `"${half}"`); await f.fill('')
      const was = cut
      await lose(path)
      await f.fill(words); await f.press('Enter')
      for (let i = 0; i < 200 && cut === was; i++) await page.waitForTimeout(100)
      await ann.go('#/tracks'); await f.waitFor({ state: 'detached' })
      await givenUp(path)
      await page.waitForTimeout(300)
      await ann.go(at); await f.waitFor()
      const back = await f.inputValue()
      if (back === words) { const heard = page.waitForResponse((r) => r.url().endsWith(path)); await f.press('Enter'); await heard; await page.waitForTimeout(300) }
      const n = (await said()).filter((c) => c.text === words).length
      ok(`${name}: the words are there, and it is said once`, cut > was && back === words && n === 1 && !(await f.inputValue()), `("${back}", ${n} times, cut ${cut - was})`)
      // On a lap it is in the menu of the comment (words.ts): not here.
      if (f !== below) {
        const li = page.locator('main li', { hasText: words })
        if (process.env.TALK) await page.screenshot({ path: `${process.env.TALK}/${path.split('/').at(-1)}.png` })
        await li.getByRole('button', { name: 'Take this back' }).click(); await li.waitFor({ state: 'detached' })
        ok(`${what}: taken back by who said it, and gone`, !(await said()).some((c) => c.text === words))
      }
    } catch (e) { ok(name, false, e.message.split('\n').slice(0, 3).join(' ')); await page.unrouteAll() }
  }
  // The page itself is loaded again between the two: its draft is kept, and so is what it was asked under.
  const title = page.getByRole('textbox', { name: /title/i }).first(), post = page.getByRole('button', { name: 'Post', exact: true }).last()
  await twice('a comparison, and the page loaded again', { path: 'community/analyses/postAnalysis', at: `#/analysis/new?a=${hers.id}&b=${his.id}`, press: async (again) => { if (!again) await title.fill(`Mine ${salt}`); await post.click() }, back: async () => { await page.waitForTimeout(500); await page.reload(); await title.waitFor(); if ((await title.inputValue()) !== `Mine ${salt}`) throw new Error('the draft is gone') }, count: async () => (await ask('community/analyses/analyses', { handle: ann.handle })).items.filter((a) => a.title === `Mine ${salt}`).length })
  const club = await ask('social/makeClub', { name: `Again ${salt}`, homeTrackId: track })
  await twice('a day of a club', { path: 'more/clubs/planDay', at: `#/club/${club.id}`, press: async (again) => { if (!again) { await page.getByRole('button', { name: 'New', exact: true }).click(); await page.getByRole('button', { name: /^A day at a track/ }).click(); await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Winter') } await page.getByRole('button', { name: 'Make the day' }).click() }, back: () => page.getByRole('dialog').getByRole('alert').waitFor(), count: async () => (await ask('more/clubs/days', club.id)).length })
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
