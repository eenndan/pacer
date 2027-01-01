// What one posts or writes to others is there once, or it is said that it is not and the words are still to be had (SRV-101): the page closed on the way, what was sent refused by then or a day old, the same begun in two tabs.
// (A line that fails in each way: badline.mjs; pressed again after an answer that never came: again.mjs.) PACER_SERVER=http://127.0.0.1:8787 node scripts/online/once.mjs [part of a name]
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { monthOld, as, sampleDrive } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7), only = process.argv[2] ?? ''
const RECORDING = ['GX019001.MP4', 'GX029001.MP4'].map((n) => fileURLToPath(new URL(`../../src/demux/fixtures/${n}`, import.meta.url)))
let bad = 0
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await f().catch(() => false)) return true; return false }
const [ann, ruth] = await Promise.all(['ann', 'ruth'].map((n) => as(`${n}_once_${salt}`))); await monthOld(ann, ruth)
const given = await sampleDrive(); delete given.trace.openMs
const lap = (p, name, caption = '') => p.ask('social/share', { track: { name }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public' })
const his = await lap(ruth, `Once ${salt}`), hers = await lap(ann, `Once ${salt}`), me = `ann_once_${salt}`
/** A browser of Ann's: its tabs share what a browser's tabs share. Without the worker that keeps the pages: a line it opens cannot be cut here. */
const [cookie, ...value] = ann.cookie().split('=')
async function browserOf() {
  const c = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
  await c.addCookies([{ name: cookie, value: value.join('='), url: BASE }])
  const open = async (at, first) => { const p = await c.newPage(); p.setDefaultTimeout(20_000); if (first) await p.addInitScript(first.f, first.x); await p.goto(`${BASE}/${at}`); return p }
  return { c, open }
}
const field = (p, name) => p.getByRole('textbox', { name }).or(p.getByRole('combobox', { name })).filter({ visible: true }).first(), button = (p, name) => p.getByRole('button', { name }).filter({ visible: true }).first()
/** The page is closed as `press` has sent the question to `path`: taken by the server, or never. */
async function closed(p, path, press, taken) {
  const at = `**/api/${path}`, c = p.context(), held = [], hold = async (r) => { if (taken && !held.length) await r.fetch(); held.push(r) }
  await c.route(at, hold)
  await press()
  if (!(await until(async () => held.length > 0))) throw new Error('nothing was asked')
  await wait(300)   // nothing is to come: what the page writes down as it goes
  // Dropped by hand once nobody is there to ask again: let go of with its page, the browser sent it after all.
  await p.goto('about:blank'); for (const r of held) await r.abort().catch(() => {})
  await c.unroute(at, hold); await p.close()
}
/** Nothing of it is written down as on its way any more (online/due.ts), nor told of as not there. */
const noDue = (p) => p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.')))
const said = (p) => p.locator('body').innerText()
const comments = async (words) => (await ann.ask('community/places/commentsAt', his.id)).filter((c) => c.text === words).length
const talk = async (p, words) => { await button(p, /comments?$/).click(); await field(p, 'Add a comment').fill(words) }
const thread = await ann.ask('community/messages/startThread', [`ruth_once_${salt}`])
const review = async () => (await ruth.ask('community/reviews/askReview', { postId: his.id, ask: 'Where?', corners: [], to: { handles: [me] }, key: `once-${Math.random()}-${salt}`.replace('.', '') })).id
const sentTo = async (id) => (await ann.ask('community/reviews/reviewRequest', id)).reviews.length
const note = async (p, words) => { const f = p.getByRole('textbox', { name: /^Note at C/ }); await f.waitFor(); await button(p, 'All corners').click().catch(() => {}); await f.fill(words); await p.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click() }

/** A lap of a recording, ready to be posted with these words. */
const posting = async (b, words) => {
  const p = await b.open('#/analyse'); await p.waitForLoadState('networkidle')
  await p.locator('input[type=file]').first().setInputFiles(RECORDING)
  // Seen before in this browser it opens at its page, and not with its first sheet.
  const first = button(p, 'Open analysis'), share = p.getByRole('main').getByRole('button', { name: 'Share', exact: true }).first(); await first.or(share).first().waitFor({ timeout: 60_000 }); if (await first.isVisible()) await first.click()
  await share.click(); await p.getByRole('menuitem', { name: /^Post lap/ }).click(); await field(p, 'Caption').fill(words); return p
}
const press = async (p) => { await p.bringToFront(); await button(p, /^(Next|Post)$/).click(); const called = p.getByLabel("Track's name"); if (await called.waitFor({ timeout: 3000 }).then(() => true, () => false)) { await called.fill(`Tabs ${salt}`); await called.press('Enter') } }
const post = async (p) => {
  await press(p)
  await until(async () => !(await field(p, 'Caption').isVisible())); await wait(1500)   // nothing is to come: the other tab has heard of it
}

/** One comparison, ready to be posted in two tabs: the second was doubled from the first. */
const compared = async (title) => {
  const b = await browserOf(), at = `#/analysis/new?a=${hers.id}&b=${his.id}`, one = await b.open(at)
  await field(one, /title/i).fill(title)
  const typed = await one.evaluate(() => JSON.stringify(sessionStorage)), two = await b.open(at, { f: (s) => { if (!sessionStorage.length) for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v) }, x: typed })
  if (!(await until(async () => (await field(two, /title/i).inputValue()) === title))) throw new Error('the second tab has not its words')
  return [b, one, two]
}
const postIt = async (p) => { await p.bringToFront(); await p.getByRole('button', { name: 'Post', exact: true }).last().click() }, those = async (title) => (await ann.ask('community/analyses/analyses', { handle: me })).items.filter((x) => x.title === title).length

const CASES = {
  'a review, closed once it is taken': async () => {
    const b = await browserOf(), id = await review(), p = await b.open(`#/review/${id}`)
    await note(p, 'Brake once')
    await closed(p, 'community/reviews/sendReview', () => button(p, /^Send review/).click(), true)
    const q = await b.open(`#/me`); await until(() => noDue(q))
    await q.goto('about:blank'); await q.goto(`${BASE}/#/review/${id}`); await q.getByText('Brake once').first().waitFor(); await wait(1500)   // nothing is to come: a draft that comes back
    const n = await sentTo(id), left = await q.evaluate(async () => { const f = document.querySelector('.rw textarea'); return f ? f.value : null }), board = await ann.ask('more/kept/since', null, undefined).then((x) => x.records.filter((r) => r.c === 'my-reviews' && r.v).length, () => 0)
    return n !== 1 ? `it is there ${n} times` : left?.includes('Brake once') || board ? 'it is there, and its draft stands as if it were not' : ''
  },
  'a review, closed before it leaves': async () => {
    const b = await browserOf(), id = await review(), p = await b.open(`#/review/${id}`)
    await note(p, 'Look up')
    await closed(p, 'community/reviews/sendReview', () => button(p, /^Send review/).click(), false)
    const q = await b.open(`#/review/${id}`); await until(async () => (await sentTo(id)) > 0); await wait(2500)   // nothing is to come: a second one, or its draft
    const n = await sentTo(id), left = await q.evaluate(() => document.querySelector('.rw textarea')?.value ?? null)
    return n !== 1 ? `it is there ${n} times` : left?.includes('Look up') ? 'it is there, and its draft stands as if it were not' : ''
  },
  'a review in two tabs': async () => {
    const b = await browserOf(), id = await review(), one = await b.open(`#/review/${id}`)
    await note(one, 'Turn later')
    const two = await b.open(`#/review/${id}`); await until(async () => (await two.locator('.rw textarea').inputValue()) === 'Turn later')
    await button(one, /^Send review/).click(); await one.locator('.rv-went').waitFor(); await wait(2500)   // nothing is to come: what the other tab makes of it
    const send = two.getByRole('button', { name: /^Send review/ })
    if (await send.isVisible() && await send.isEnabled()) { await send.click(); await wait(2500) }   // nothing is to come: a second one
    const n = await sentTo(id); return n === 1 ? '' : `it is there ${n} times`
  },
  'a review with a note from each of two tabs': async () => {
    const b = await browserOf(), id = await review(), one = await b.open(`#/review/${id}`), two = await b.open(`#/review/${id}`)
    for (const [p, w, other] of [[one, 'From the first', two], [two, 'From the second', one], [one, 'Once more', two]]) { await p.bringToFront(); await note(p, w); await button(p, /^Add note at/).click(); await until(() => other.locator('.rn-one').filter({ hasText: w }).isVisible(), 4000) }
    await two.goto('about:blank'); await two.goto(`${BASE}/#/review/${id}`); await two.locator('.rn-one').first().waitFor(); await until(async () => (await two.locator('.rn-one').count()) === 3, 3000)
    const all = await two.locator('.rn-one').allInnerTexts(), gone = ['From the first', 'From the second', 'Once more'].filter((w) => !all.some((t) => t.includes(w)))
    return gone.length ? `gone: ${gone.join(', ')}` : ''
  },
  'a message in two tabs': async () => {
    const b = await browserOf(), one = await b.open(`#/messages/${thread.id}`), say = /^Message to/
    await field(one, say).fill('At nine')
    const two = await b.open(`#/messages/${thread.id}`), had = await until(async () => (await field(two, say).inputValue()) === 'At nine', 10_000)
    await one.bringToFront(); await field(one, say).press('Enter'); await wait(3500)   // nothing is to come: what the other tab makes of it
    const still = await field(two, say).inputValue(); if (still) { await field(two, say).press('Enter'); await wait(2500) }   // nothing is to come: a second one
    const n = (await ann.ask('community/messages/messages', thread.id)).items.filter((m) => m.text === 'At nine').length
    return n === 1 ? '' : `it is there ${n} times (${had ? 'both had it' : 'one had it'})`
  },
  'a comment in a tab that was doubled': async () => {
    const b = await browserOf(), one = await b.open(`#/lap/${his.id}`)
    await talk(one, 'Nice line')
    const typed = await one.evaluate(() => JSON.stringify(sessionStorage)), two = await b.open(`#/lap/${his.id}`, { f: (s) => { if (!sessionStorage.length) for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v) }, x: typed })
    if (!(await until(() => field(two, 'Add a comment').isVisible(), 4000))) await button(two, /comments?$/).click()
    await until(async () => (await field(two, 'Add a comment').inputValue()) === 'Nice line')
    await one.bringToFront(); await field(one, 'Add a comment').press('Enter'); await until(async () => (await comments('Nice line')) > 0); await wait(2000)   // nothing is to come: what the other tab makes of it
    await two.bringToFront(); if (await field(two, 'Add a comment').inputValue()) { await field(two, 'Add a comment').press('Enter'); await wait(2500) }   // nothing is to come: a second one
    const n = await comments('Nice line'); return n === 1 ? '' : `it is there ${n} times`
  },
  'a comparison in a tab that was doubled': async () => {
    const b = await browserOf(), at = `#/analysis/new?a=${hers.id}&b=${his.id}`, one = await b.open(at)
    await field(one, /title/i).fill('Twice?')
    const typed = await one.evaluate(() => JSON.stringify(sessionStorage)), two = await b.open(at, { f: (s) => { if (!sessionStorage.length) for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v) }, x: typed })
    await until(async () => (await field(two, /title/i).inputValue()) === 'Twice?')
    for (const p of [one, two]) { await p.bringToFront(); const post = p.getByRole('button', { name: 'Post', exact: true }).last(); if (await post.isVisible()) await post.click(); await p.waitForURL(/#\/analysis\/an-/) }
    const n = (await ann.ask('community/analyses/analyses', { handle: me })).items.filter((x) => x.title === 'Twice?').length; return n === 1 ? '' : `it is there ${n} times`
  },
  'a comment that is refused by then': async () => {
    const b = await browserOf(), p0 = await lap(ruth, `Once ${salt}`), p = await b.open(`#/lap/${p0.id}`)
    await talk(p, 'Watch the second one from here')
    await closed(p, 'community/places/commentAt', () => field(p, 'Add a comment').press('Enter'), false)
    await ruth.ask('social/remove', p0.id)
    const q = await b.open('#/me'); await until(() => q.locator('.off-unsent').isVisible(), 12_000); await wait(12_000)   // nothing is to come: a line at the foot has gone by then
    return (await said(q)).includes('Watch the second one from here') ? '' : 'its words are nowhere'
  },
  'a message a day later': async () => {
    const b = await browserOf(), p = await b.open(`#/messages/${thread.id}`)
    await field(p, /^Message to/).fill('Bring the grey tyres')
    await closed(p, 'community/messages/send', () => field(p, /^Message to/).press('Enter'), false)
    const q = await b.open('#/me', { f: () => { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.due.')) { const d = JSON.parse(localStorage.getItem(k)); if (!d.old) localStorage.setItem(k, JSON.stringify({ ...d, old: 1, at: d.at - 2 * 864e5 })) } }, x: 0 }); await until(() => q.locator('.off-unsent').isVisible(), 6000)
    const n = (await ann.ask('community/messages/messages', thread.id)).items.filter((m) => m.text === 'Bring the grey tyres').length
    if (n) return n === 1 ? '' : `it is there ${n} times`
    if ((await said(q)).includes('Bring the grey tyres')) return ''
    await q.goto(`${BASE}/#/messages/${thread.id}`); await field(q, /^Message to/).waitFor()
    return await until(async () => (await field(q, /^Message to/).inputValue()).includes('grey tyres'), 3000) ? '' : 'it is not there, and nothing says so'
  },
  'a profile, closed before it leaves': async () => {
    const b = await browserOf(), p = await b.open('#/me')
    await button(p, 'Edit profile').click(); await field(p, 'Bio').fill('Twenty years in the rain')
    await closed(p, 'social/updateMe', () => button(p, 'Save').click(), false)
    const q = await b.open('#/me'); await until(() => q.locator('.off-unsent').isVisible(), 6000)
    if ((await ann.ask('social/me')).bio === 'Twenty years in the rain') return ''
    if (!(await said(q)).includes('Twenty years in the rain')) return 'it is not there, and nothing says so'
    // The form says too what it began with (social/meanwhile.ts): those are not the words that did not get there.
    const words = (await q.locator('.off-words').innerText()).split('\n'), twice = words.filter((w, i) => words.indexOf(w) !== i)
    return twice.length ? `it shows what stood there before as well: ${words.join(' / ')}` : ''
  },
  'a profile and who sees it, closed once they are taken: nothing is said': async () => {
    const b = await browserOf(), p = await b.open('#/me')
    await button(p, 'Edit profile').click(); await field(p, 'Bio').fill('Rain "or" shine')
    await closed(p, 'social/updateMe', () => button(p, 'Save').click(), true)
    const q = await b.open('#/me'); if (!(await until(() => noDue(q)))) return 'it is still written down as on its way'
    return await q.locator('.off-unsent').count() ? 'it is there, and said not to be' : ''
  },
  'a new collection with a lap in it, closed before it leaves': async () => {
    const b = await browserOf(), p = await b.open(`#/lap/${his.id}`)
    await button(p, /^Save/).click(); await button(p, 'Add to collection').click(); await button(p, /New collection/).click({ timeout: 5000 }).catch(() => {}); await field(p, 'Name').fill('Wet lines')
    await closed(p, 'community/collections/putCollection', () => button(p, 'Create').click(), false)
    await b.open('#/me'); const its = async () => (await ann.ask('community/collections/collections')).find((c) => c.title === 'Wet lines')
    if (!(await until(async () => !!(await its()), 12_000))) return 'it is not there'
    await until(async () => (await its()).items.length > 0, 4000); const c = await its(); return (c.items?.length ?? c.count) ? '' : `it is there without the lap: ${JSON.stringify(c).slice(0, 160)}`
  },
  'who sees a collection with a lap of one\'s own in it, closed before it leaves': async () => {
    const own = await ann.ask('social/share', { track: { name: `Once ${salt}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' }), c = await ann.ask('community/collections/putCollection', { key: `once-own-${salt}`, title: 'Shown', about: '', visibility: 'public', lap: own.id }), b = await browserOf(), p = await b.open(`#/collection/${c.id}`)
    await button(p, /Edit/).click(); await field(p, 'About').waitFor(); const only = p.getByRole('dialog').getByRole('radio', { name: 'Only me' }).or(p.getByRole('dialog').getByRole('button', { name: 'Only me' })).first(); await only.click()
    await closed(p, 'community/collections/putCollection', () => button(p, 'Save').click(), false)
    const q = await b.open('#/me'); return await until(() => q.locator('.off-unsent').getByText('Collection').isVisible(), 8000) ? '' : 'it is still public, and nothing says so'
  },
  'the notes alone of a comparison changed, closed before it leaves': async () => {
    const x = await ann.ask('community/analyses/postAnalysis', { key: `once-an-${salt}`, a: hers.id, b: his.id, title: 'Noted', text: '', notes: [{ atM: 200, text: 'Early here' }], visibility: 'public' }), b = await browserOf(), p = await b.open(`#/analysis/new?edit=${x.id}`)
    await p.locator('.an-notes textarea').first().fill('Later here, by a kart'); await closed(p, 'community/analyses/editAnalysis', () => p.getByRole('button', { name: 'Save', exact: true }).last().click(), false)
    const q = await b.open('#/me'); if (!(await until(() => q.locator('.off-unsent').getByText('Later here, by a kart').isVisible(), 8000))) return 'it is not there, and nothing says so'
    // Gone with the way back it is no less unread: it is the only copy.
    await q.evaluate(() => { location.hash = '#/clubs' }); await until(async () => !(await q.locator('.off-unsent').count())); await q.reload()
    return await until(() => q.locator('.off-unsent').getByText('Later here, by a kart').isVisible(), 8000) ? '' : 'one press elsewhere, and its words are gone'
  },
  'what stands there and cannot be read holds up nothing': async () => {
    const b = await browserOf(), id = (await ann.ask('social/me')).id, p = await b.open('#/me', { f: (id) => { if (sessionStorage.getItem('put')) return; sessionStorage.setItem('put', '1'); localStorage.setItem('pacer.online.due.a', 'null'); localStorage.setItem('pacer.online.due.b', JSON.stringify({ who: id, path: 'social/like', at: Date.now() - 1e8 })); localStorage.setItem('pacer.online.due.c', '{'); localStorage.setItem('pacer.online.due.d', JSON.stringify({ who: id, path: 'community/places/commentAt', body: '{', at: Date.now() })) }, x: id })
    return await until(() => button(p, 'Edit profile').isVisible(), 8000) && await until(() => noDue(p), 8000) ? '' : 'the page does not come, or they stay'
  },
  'an old Public over a newer Only me': async () => {
    const c = await ann.ask('community/collections/putCollection', { key: `once-col-${salt}`, title: 'Mine', about: '', visibility: 'private' }), b = await browserOf(), p = await b.open(`#/collection/${c.id}`)
    await button(p, /Edit/).click(); await field(p, 'About').waitFor(); await p.getByRole('dialog').getByRole('radio', { name: 'Public' }).or(p.getByRole('dialog').getByRole('button', { name: 'Public' })).first().click()
    await closed(p, 'community/collections/putCollection', () => button(p, 'Save').click(), false)
    // On another device, once this one was put away.
    await ann.ask('community/collections/putCollection', { id: c.id, title: 'Mine', about: '', visibility: 'private' })
    const q = await b.open('#/me'); await until(() => q.locator('.off-unsent').isVisible(), 6000)
    const is = (await ann.ask('community/collections/collectionOf', c.id)).visibility; return is === 'private' ? '' : `it is ${is} again`
  },
  'a story, closed before it leaves': async () => {
    const b = await browserOf(), p = await b.open(`#/lap/${hers.id}`)
    await button(p, 'Send').click(); await button(p, /story/i).click(); await field(p, 'Your words').fill('First dry one')
    await closed(p, 'community/stories/addStory', () => p.getByRole('dialog').last().getByRole('button', { name: 'Add to story' }).click(), false)
    await b.open('#/me'); const has = async () => { const all = new Set(); JSON.stringify(await ann.ask('community/stories/stories'), (_, v) => { if (v?.words === 'First dry one') all.add(v.id); return v }); return all.size }
    await until(async () => (await has()) > 0, 12_000); await wait(1500)   // nothing is to come: a second one
    const k = await has(); return k === 1 ? '' : `it is there ${k} times`
  },
  'a lap posted in two tabs': async () => {
    const b = await browserOf(), one = await posting(b, 'Two tabs'), two = await posting(b, 'Two tabs')
    await post(one); if (await field(two, 'Caption').isVisible()) await post(two)
    const n = (await ann.ask('social/userLaps', me)).items.filter((x) => x.caption === 'Two tabs').length; return n === 1 ? '' : `it is there ${n} times`
  },
  'a lap posted in the second tab while the first still sends it': async () => {
    const b = await browserOf(), one = await posting(b, 'Slow line'), two = await posting(b, 'Slow line'), held = []
    await b.c.route('**/api/social/share', async (r) => { held.push(r); if (held.length > 1) await r.continue() })
    await press(one); if (!(await until(async () => held.length === 1))) return 'the first sends nothing'
    await press(two); await wait(3000)   // nothing is to come: the same from the second
    const n = held.length; await held[0].continue()
    const shut = await until(async () => !(await field(two, 'Caption').isVisible())), told = await two.getByText('Posted in another tab').isVisible(); await wait(1500)
    const k = (await ann.ask('social/userLaps', me)).items.filter((x) => x.caption === 'Slow line').length
    return n === 1 && k === 1 && shut && told ? '' : `sent ${n} times, there ${k} times, the second ${shut ? 'shut' : 'still open'}, ${told ? '' : 'not '}told`
  },
  'a lap the first tab could not send goes from the second': async () => {
    const b = await browserOf(), one = await posting(b, 'Second goes'), two = await posting(b, 'Second goes'), held = []
    await b.c.route('**/api/social/share', async (r) => { held.push(r); if (held.length > 1) await r.continue() })
    await press(one); await until(async () => held.length === 1); await press(two); await wait(1000)
    await held[0].fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'invalid', message: 'Not now.' } }) })
    const n = async () => (await ann.ask('social/userLaps', me)).items.filter((x) => x.caption === 'Second goes').length; await until(async () => (await n()) === 1); return (await n()) === 1 ? '' : `it is there ${await n()} times`
  },
  'a comparison posted in the second tab while the first still sends it': async () => {
    const [b, one, two] = await compared('Both at once'), held = []
    await b.c.route('**/api/community/analyses/postAnalysis', async (r) => { held.push(r); if (held.length > 1) await r.continue() })
    await postIt(one); if (!(await until(async () => held.length === 1))) return 'the first sends nothing'
    await postIt(two); await wait(3000)   // nothing is to come: the same from the second
    const n = held.length; await held[0].continue()
    const at = await Promise.all([one, two].map((p) => p.waitForURL(/#\/analysis\/an-/).then(() => new URL(p.url()).hash, () => 'nowhere'))); await wait(1500)
    const k = await those('Both at once'); return n === 1 && k === 1 && at[0] === at[1] ? '' : `sent ${n} times, there ${k} times, the tabs at ${at.join(' and ')}`
  },
  'a comparison the first tab could not send goes from the second': async () => {
    const [b, one, two] = await compared('The second goes'), held = []
    await b.c.route('**/api/community/analyses/postAnalysis', async (r) => { held.push(r); if (held.length > 1) await r.continue() })
    await postIt(one); await until(async () => held.length === 1); await postIt(two); await wait(1000)
    await held[0].fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'invalid', message: 'Not now.' } }) })
    await until(async () => (await those('The second goes')) === 1); const k = await those('The second goes'); return k === 1 ? '' : `it is there ${k} times`
  },
  'a lap posted in one tab, with other words in the second': async () => {
    const b = await browserOf(), one = await posting(b, 'Short'), two = await posting(b, 'Mind the kerb on the way out'); await post(one)
    return await field(two, 'Caption').isVisible() && await field(two, 'Caption').inputValue() === 'Mind the kerb on the way out' ? '' : 'the words of the second are gone'
  },
}
try {
  for (const [name, f] of Object.entries(CASES).filter(([n]) => n.includes(only))) {
    const why = await f().catch((e) => `the walk stops: ${e.message.split('\n').slice(0, 3).join(' ').slice(0, 300)}`)
    if (why) bad++
    console.log(why ? `FAIL ${name}: ${why}` : `ok   ${name}`)
    for (const c of browser.contexts()) await c.close()
  }
} finally { await browser.close() }
console.log(bad ? `${bad} wrong` : 'all well'); process.exit(bad ? 1 : 0)
