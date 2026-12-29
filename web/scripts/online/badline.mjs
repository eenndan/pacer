// One bar at the track (SRV-94): each thing one can send, on a line that fails in each way: PACER_SERVER=http://127.0.0.1:8787 node scripts/online/badline.mjs [--all | a part of a name [a way]]
// By itself the few that say most, for each pull request; `--all`: each in every way, eight minutes.
// It has to be there once, the page has to say what is so, and nothing typed may be lost. By real clicks, as a table; what does not hold is a FAIL.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { sampleDrive, unbroken } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', salt = Math.random().toString(36).slice(2, 7), [, , asked = '', onlyWay = ''] = process.argv, all = asked === '--all', only = all ? '' : asked, few = process.argv.length < 3
const WAYS = {
  before: 'cut before it leaves', after: 'taken, and the answer lost', late: 'answered after 20 s', shut: 'closed before it leaves', gone: 'closed once it is taken', twice: 'pressed twice', away: 'nothing for a minute',
}
const FEW = { things: ['a comment', 'a message', 'a comparison'], ways: ['after', 'shut'] }
const dir = mkdtempSync(join(tmpdir(), 'pacer-badline-'))
let bad = 0, made = null
/** A made-up recording with a film. */
const recording = () => (made ??= execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nfor p in sg.generate(sys.argv[2], laps=3, chapters=1, ffmpeg=sys.argv[3] or None).paths: print(p)', fileURLToPath(new URL('../../..', import.meta.url)), dir, process.env.PACER_FFMPEG ?? ''], { encoding: 'utf8' }).trim().split('\n')[0])
const table = {}, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
// No 3D where there is no graphics card, as keep.mjs has it.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...(process.env.PACER_PLAIN ? ['--disable-gpu', '--disable-software-rasterizer'] : []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f().catch(() => false)) return true; await wait(150) } return false }
/** So many pages at once: most of the time each only waits. */
let free = 4
const line_ = [], turn = async (f) => { if (free) free--; else await new Promise((ok) => line_.push(ok)); try { return await f() } finally { const next = line_.shift(); if (next) next(); else free++ } }
async function person(name) {
  // Without the worker that keeps the pages: a line it opens is not one that can be cut here.
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })).newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(25_000)
  const ask = async (path, ...args) => { const a = await (await page.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(args.map((v, i) => [i, v])) })).json(); if (a.error) throw new Error(`${path}: ${a.error.message}`); return a.value }
  await page.goto(BASE)
  await ask('more/account/local', handle)
  await page.reload()
  return { page, ask, handle }
}
const bar = (page) => page.locator('.off-line').filter({ hasText: 'Not sent yet' })
/** That it is not sent yet is said within `ms`, and still at the end of them: one that came and went said nothing. */
const saidFor = async (page, ms) => { const from = Date.now(), came = await until(() => bar(page).isVisible(), ms); await wait(Math.max(0, ms - (Date.now() - from)));   // nothing is to come: its end
  return came && await bar(page).isVisible() }
/** Written down until it is answered (online/due.ts): a message stands there from the press on. */
const due = (page) => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pacer.online.due.')))
/** Nothing of it is on its way any more, by the page's own word. Looked at twice: what comes back to be sent again stands in its field a moment after that. */
const rests = async (page) => { for (let n = 0; n < 2; n++) { if (n) await wait(300); if (await due(page) || await bar(page).isVisible()) return false } return true }
/** The page says that it is sent. That it shows it is not enough: a comment stands in its place from the press on, with "Not sent yet" at the foot, and a page that was honest so was called a liar where
 *  the server was slow (SRV-94). Ask the server after this, never before: what is sent by the page's word has to be there. */
const says = async (page, x) => await rests(page) && await x.sent()
const LONG = 60_000
/** What the page says from the break on, all the while, until it is there and shown: never that it did not get there, and past the first seconds that it is not sent yet. A machine's own slowness is
 *  nobody's fault and is told of: held to six seconds, a page that waited rightly for a slow answer was called a liar (SRV-94). Answers with what was wrong. */
async function said(page, x) {
  const from = Date.now(), no = page.locator('[role=alert], .k-toasts').filter({ hasText: /doesn't answer|didn't|try again|offline/i }).filter({ visible: true })
  for (let mute = 0; Date.now() - from < LONG; await wait(200)) {
    if (await no.count()) return `the page says that it did not get there: "${(await no.first().innerText()).slice(0, 120)}"`
    if (await rests(page) && await x.sent().catch(() => false) && (await x.there()) > 0) { const s = (Date.now() - from) / 1000; await wait(1500); if (s > 6) console.log(`     (after ${s.toFixed(0)} s)`); return await no.count() ? 'the page shows it, and then says that it did not get there' : '' }
    mute = Date.now() - from < 5000 || await bar(page).count() ? 0 : mute + 1
    if (mute > 10) return 'nothing says that it is not sent yet'
  }
  return 'after a minute it is still said, or written down, as not sent'
}
try {
  const given = await sampleDrive(), ways = Object.keys(WAYS).filter((w) => (few ? FEW.ways.includes(w) : !onlyWay || w === onlyWay))
  delete given.trace.openMs
  const lap = (p, track, caption = '') => p.ask('social/share', { track, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public' })
  /** For each way a driver and a lap of their own: what one leaves behind is not taken for another's. */
  const ben = await person('ben'), first = await lap(ben, { name: `Bad line ${salt}` }), track = first.track.id
  const run = async (way) => {
    const ann = await person(`ann${way}`), ruth = await person(`ruth${way}`), { ask } = ann
    await unbroken(864e5, 30)   // a day is made of a lap that was driven on it
    const his = await lap(ruth, { id: track }), hers = await lap(ann, { id: track }), t = await ask('community/messages/startThread', [ruth.handle])
    await ask('social/follow', ruth.handle, true); await ruth.ask('social/follow', ann.handle, true)
    const x = await ruth.ask('community/analyses/postAnalysis', { a: his.id, b: hers.id, title: 'Two', text: '', notes: [], visibility: 'public' })
    const at0 = new Date().setHours(0, 0, 0, 0), day = await ruth.ask('community/days/makeDay', { trackId: track, from: at0, to: at0 + 864e5, date: new Date(at0 + 432e5).toISOString().slice(0, 10) })
    await ruth.ask('community/days/askToDay', day.id, [ann.handle])
    const club = await ask('social/makeClub', { name: `Bad ${way} ${salt}`, homeTrackId: track })
    const ctx = ann.page.context()
    const thingsOn = (page) => {
    const main = page.locator('body'), button = (n, of = main) => of.getByRole('button', { name: n }).filter({ visible: true }).first(), box = (n) => main.getByRole('textbox', { name: n }).or(main.getByRole('combobox', { name: n })).filter({ visible: true }).first()
    /** `there`: how often the server has it. `sent`: the page shows it as done. `kept`: the words are still where they were typed. */
    const typed = (words, path, at, field, there, shown, into) => ({ path, at, into, open: async () => { await into?.(); await box(field).waitFor({ timeout: 25_000 }); await box(field).fill(words) }, press: () => box(field).press('Enter'), there, sent: async () => (await box(field).inputValue()) === '' && await shown(), kept: async () => (await box(field).inputValue()).includes(words), again: () => box(field).press('Enter') })
    const pressed = (path, at, name, there, sent) => ({ path, at, open: () => button(name).waitFor(), press: () => button(name).click(), there, sent, again: () => button(name).click() })
    const seen = (words) => () => main.getByText(words, { exact: true }).filter({ visible: true }).first().isVisible()
    const comments = () => button(/comments?$/).click()
    return {
      'a comment': typed('Later there', 'community/places/commentAt', `#/lap/${his.id}`, 'Add a comment', async () => (await ask('community/places/commentsAt', his.id)).filter((c) => c.text === 'Later there').length, seen('Later there'), comments),
      'a comment on a comparison': typed('Both early', 'community/analyses/commentAnalysis', `#/analysis/${x.id}`, 'Your comment', async () => (await ask('community/analyses/analysisComments', x.id)).filter((c) => c.text === 'Both early').length, seen('Both early')),
      'a message': typed('See you', 'community/messages/send', `#/messages/${t.id}`, /^Message to/, async () => (await ask('community/messages/messages', t.id)).items.filter((m) => m.text === 'See you').length, seen('See you')),
      'a like': pressed('social/like', `#/lap/${his.id}`, /^Like/, async () => Number((await ask('social/post', his.id)).likedByMe), async () => (await button(/^Like/).getAttribute('aria-pressed')) === 'true'),
      'a follow': pressed('social/follow', `#/u/${ben.handle}`, /^Follow(ing)?$/, async () => Number((await ask('social/user', ben.handle)).following), async () => (await button(/^Follow(ing)?$/).getAttribute('aria-pressed')) === 'true'),
      'an answer to a day': pressed('community/days/joinDay', `#/day/${day.id}`, 'I was there', async () => Number((await ask('community/days/day', day.id)).me === 'in'), async () => !(await button('I was there').isVisible())),
      'a report': { path: 'social/report', at: `#/lap/${his.id}`, open: async () => { await button(/^More/).click(); await page.getByRole('menuitem', { name: /report/i }).or(page.getByRole('button', { name: /report/i })).first().click(); await page.getByRole('button', { name: /^Report the/ }).click(); await page.getByRole('radio').first().check() },
        press: () => page.getByRole('button', { name: 'Report', exact: true }).click(), there: async () => (await ask('social/reports')).length, sent: () => page.getByRole('dialog').getByRole('status').isVisible(), kept: () => page.getByRole('radio').first().isChecked(), again: () => page.getByRole('button', { name: 'Report', exact: true }).click() },
      'a comparison': { path: 'community/analyses/postAnalysis', at: `#/analysis/new?a=${hers.id}&b=${his.id}`, open: () => page.getByRole('textbox', { name: /title/i }).first().fill('Mine then'), press: () => page.getByRole('button', { name: 'Post', exact: true }).last().click(),
        there: async () => (await ask('community/analyses/analyses', { handle: ann.handle })).items.filter((a) => a.title === 'Mine then').length, sent: async () => /#\/analysis\/an-/.test(page.url()), kept: async () => (await page.getByRole('textbox', { name: /title/i }).first().inputValue()) === 'Mine then', again: () => page.getByRole('button', { name: 'Post', exact: true }).last().click() },
      "a club's day": { path: 'more/clubs/planDay', at: `#/club/${club.id}`, open: async () => { await page.getByRole('button', { name: 'New', exact: true }).click(); await page.getByRole('button', { name: /^A day at a track/ }).click(); await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Winter') }, press: () => page.getByRole('button', { name: 'Make the day' }).click(),
        there: async () => (await ask('more/clubs/days', club.id)).length, sent: async () => !(await page.getByRole('dialog').isVisible()), kept: async () => (await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).inputValue()) === 'Winter', again: () => page.getByRole('button', { name: 'Make the day' }).click() },
      'a lap with its film': { path: 'social/share', at: '#/analyse', open: async () => {
        await page.locator('input[type=file]').first().setInputFiles(recording())
        const open = button('Open analysis'), share = main.getByRole('button', { name: 'Share', exact: true })
        // The first page lies down over the analysis whenever it is ready, on a slow machine more than three seconds after it: it is put away then, and not only at once (SRV-94).
        let away = 0; await page.addLocatorHandler(open, async () => { away++; await open.click() }); await share.waitFor({ timeout: 90_000 })
        // Put away with the menu of Share open, it takes that with it: then, and only then, Share is pressed once more.
        for (let was = -1; was !== away;) { was = away; await share.click({ timeout: 30_000 }); if (await page.getByRole('menuitem', { name: /^Post lap/ }).first().click({ timeout: 8000 }).then(() => true, (e) => { if (was === away) throw e; return false })) break }
        await page.getByRole('combobox', { name: 'Caption' }).fill('Bad lap'); await wait(1200) },
        // Where nobody has been it asks what the track is called.
        press: async () => { await button(/^(Next|Post)$/).click(); const called = page.getByLabel("Track's name"); if (await called.waitFor({ timeout: 1500 }).then(() => true, () => false)) { await called.fill(`Lap ${way} ${salt}`); await called.press('Enter') } }, there: async () => (await ask('social/userLaps', ann.handle)).items.filter((p) => p.caption === 'Bad lap').length,
        sent: async () => !(await page.getByRole('combobox', { name: 'Caption' }).isVisible()), kept: async () => (await page.getByRole('combobox', { name: 'Caption' }).inputValue()) === 'Bad lap', again: () => button(/^(Next|Post)$/).click(),
        // Nobody makes the film of a page that is closed: the lap says so.
        then: async (out) => {
          const is = async () => { const p = (await ask('social/userLaps', ann.handle)).items.find((p) => p.caption === 'Bad lap'); return p && (await ask('social/post', p.id)) }
          if (!(await until(async () => (await is()).media?.state === 'failed', 6000))) return out.push(`its film is said to be ${(await is())?.media?.state}`)
          await page.evaluate((h) => { location.hash = h }, `#/lap/${(await is()).id}`)
          if (!(await until(() => main.getByText("The video wasn't finished").first().isVisible(), 8000))) out.push('the lap does not say that its film was not made')
        } },
      'a comment deleted': { path: 'social/deleteComment', at: `#/lap/${hers.id}`, before: () => ask('community/places/commentAt', hers.id, 'Not this', {}), into: comments, open: async () => { await comments(); await main.locator('[data-id]').filter({ hasText: 'Not this' }).getByRole('button', { name: /more|do/i }).last().click(); await button('Delete').waitFor() },
        press: () => button('Delete').click(), there: async () => Number(!(await ask('community/places/commentsAt', hers.id)).some((c) => c.text === 'Not this')), sent: async () => !(await main.locator('[data-id]').filter({ hasText: 'Not this' }).first().isVisible()), again: null },
    }
    }
    const names = Object.keys(thingsOn(ann.page)).filter((n, _, all) => (few ? FEW.things.includes(n) : all.includes(only) ? n === only : n.includes(only)))
    await Promise.all(names.map((name) => turn(async () => {
      // A window of its own: of the tabs in one, all but the foremost get one frame a second, and a press waits for several. On a slow machine a button that was there could not be pressed for 25 s.
      const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() })).newPage(), x = thingsOn(page)[name]
      page.setDefaultTimeout(25_000)
      const say = (line) => { (table[name] ??= {})[way] = line; if (line !== 'holds') bad++; console.log(`${line === 'holds' ? 'ok  ' : 'FAIL'} ${name}, ${WAYS[way]}${line === 'holds' ? '' : `: ${line}`}`) }
      const line = `**/api/${x.path}`
      try {
        await x.before?.()
        await page.goto('about:blank'); await page.goto(`${BASE}/${x.at}`)
        await x.open()
        await wait(600)
        let met = 0, landed = false
        const out = []
        if (way === 'before') await page.route(line, (r) => { met++; return r.abort() }, { times: 1 })
        if (way === 'after') await page.route(line, async (r) => { met++; await r.fetch(); await r.abort() }, { times: 1 })
        // One without an answer is told of below: thrown here, as when its page was closed over it, it ended the whole walk.
        if (way === 'late') await page.route(line, async (r) => { met++; await wait(20_000); const a = await r.fetch().catch(() => null); if (a) { await r.fulfill({ response: a }).catch(() => {}); landed = true } }, { times: 1 })
        if (way === 'away') await page.route(line, async (r) => { if (met++ % 2) await r.fetch(); await r.abort() })
        if (way === 'shut') await page.route(line, () => { met++ }, { times: 1 })
        if (way === 'gone') await page.route(line, async (r) => { await r.fetch(); met++ }, { times: 1 })
        if (way === 'twice') {
          // The first is not answered before the second is pressed, however slow the machine.
          let both = () => {}
          const pressed = new Promise((ok) => (both = ok))
          await page.route(line, async (r) => { met++; await pressed; await wait(700); await r.continue() })
          const go = x.press(); await x.press().catch(() => {}); await go; both()
        } else await x.press()
        if (!(await until(async () => met > 0, 8000))) { return say('nothing was asked') }
        if (way === 'shut' || way === 'gone') {
          await wait(300)
          await page.goto('about:blank'); await page.goto(`${BASE}/${x.at}`)
          // As soon as it is there; and then a moment for a second one.
          await until(async () => (await x.there()) > 0, 20_000); await wait(3000); await x.into?.(); await wait(500)
          const n = await x.there(), stand = async () => !!(await x.kept?.().catch(() => false))
          // What is there is taken out of its field as soon as the page knows; how soon that is, is the machine's.
          const kept = n === 1 ? !(await until(async () => !(await stand()), 15_000)) : await stand()
          await x.then?.(out)
          if (n > 1) out.push(`it is there ${n} times`)
          if (n === 0) out.push(`it is not there${kept === false ? ', and what was typed is lost' : ''}`)
          if (n === 1 && kept) out.push('it is there, and its words stand as if it were not')
        } else if (way === 'before' || way === 'after') {
          const wrong = await said(page, x)
          if (wrong) out.push(wrong)
          const n = await x.there()
          if (n !== 1) out.push(`it is there ${n} times`)
          if (n && !(await x.sent().catch(() => false))) out.push('it is there, and the page does not show it')
        } else if (way === 'away') {
          // Half of the tries arrive: the page can't know, and pressed again it is still there once.
          if (!(await saidFor(page, 4500))) out.push('nothing says that it is not sent yet')
          if (!(await until(async () => !(await bar(page).isVisible()), 80_000))) out.push('after 80 s it is still said to be on its way')
          await until(async () => (await x.sent().catch(() => false)) || (x.kept && await x.kept().catch(() => false)), 10_000)
          // The server tells the open page what changed, so some show it though no answer came.
          if (await x.sent().catch(() => false)) return say((await x.there()) === 1 ? out.join('; ') || 'holds' : 'the page says it is sent, and it is not')
          if (x.kept && !(await x.kept().catch(() => false))) out.push('what was typed is lost')
          await page.unroute(line)
          await (x.again ?? x.press)()
          await wait(4000)
          const told = await until(() => says(page, x), LONG), n = await x.there()
          if (n !== 1 || !told) out.push(`pressed again: ${n} times there, and ${told ? 'said' : 'not said'}`)
        } else {
          if (way === 'late') { if (!(await saidFor(page, 9000))) out.push('for 9 s nothing says that it is on its way') } else await wait(6000)
          const back = way === 'twice' && /^a (like|follow)$/.test(name)
          if (back && !(await until(() => rests(page), LONG))) out.push('after a minute it is still said, or written down, as not sent')
          // Asked only of what is not sent: a field that is gone, as it should be, is looked for for 25 s.
          let sent = back ? await x.sent().catch(() => false) : await until(() => says(page, x), LONG)
          const kept = !sent && await x.kept?.().catch(() => false)
          let n = await x.there()
          // What the page had said was sent was not there then: that is not made good by what comes later. Otherwise the held one is waited for, as it could be a second.
          if (way === 'late' && (n || !sent)) { if (!(await until(async () => landed, LONG))) out.push('the one that was held got no answer'); await wait(2000); n = await x.there() }
          // Pressed twice, what can be taken back is taken back: what stands has to be what is shown.
          if (back) { if (n !== Number(sent)) out.push(`there: ${n}, shown: ${sent}`); return say(out.join('; ') || 'holds') }
          if (n > 1) out.push(`it is there ${n} times`)
          if (n && !sent) out.push('it is there, and the page says it is not')
          if (!n && sent) out.push('the page says it is sent, and it is not')
          if (!n && !sent && x.kept && !kept) out.push('what was typed is lost')
          if (!n && !sent) out.push('not sent though the line is there again')
          if (!sent && x.again) { await x.again().catch(() => out.push('it cannot be pressed again')); await wait(2500); sent = await until(() => says(page, x), LONG); n = await x.there(); if (n !== 1 || !sent) out.push(`pressed again: ${n} times there, ${sent ? 'said' : 'not said'}`) }
        }
        if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${name.replace(/\W+/g, '-')}-${way}.png` })
        say(out.join('; ') || 'holds')
      } catch (e) { say(`could not be tried: ${e.message.split('\n').slice(0, 3).join(' ').slice(0, 260)}; it showed "${await page.locator('body').innerText({ timeout: 3000 }).then((t) => t.replace(/\s+/g, ' ').slice(0, 300), () => 'nothing')}"`) }
      finally { await page.context().close() }
    })))
    await ctx.close(); await ruth.page.context().close()
  }
  await Promise.all(ways.map((w) => run(w).catch((e) => { bad++; console.log(`FAIL ${w}: ${e.message.slice(0, 400)}`) })))
  console.log(`\n| | ${ways.map((w) => WAYS[w]).join(' | ')} |\n|---|${ways.map(() => '---').join('|')}|`)
  for (const [name, by] of Object.entries(table)) console.log(`| ${name} | ${ways.map((w) => by[w] ?? '–').join(' | ')} |`)
} finally { await browser.close(); rmSync(dir, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
