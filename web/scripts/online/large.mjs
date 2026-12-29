// A race day, a club, a review and a collection at 400 % (320 by 256) and with letters twice as big, every sheet of them opened (SRV-105): what walks/large.mjs asks of the app that stays on the machine.
// PACER_SERVER=http://localhost:8787 node scripts/online/large.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'
import { stands, unread } from '../walks/large.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), [boss, ann] = await Promise.all(['wilhelmina', 'ann'].map((x) => as(`${x}_${run}`))); await monthOld(boss, ann)
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }
await boss.ask('social/updateMe', { handle: `wilhelmina_${run}`, name: 'Wilhelmina Featherstone-Haugh', bio: '' }); await ann.ask('social/updateMe', { handle: `ann_${run}`, name: 'Ann Marsh', bio: '' }); await ann.ask('social/setPrivacy', { messages: 'everyone' })
const drive = await sampleDrive(), lap = (who, f) => { const t = structuredClone(drive.trace); t.t = t.t.map((x) => Math.round(x * f * 1000) / 1000); t.speed = t.speed.map((v) => v / f); t.minSpeed = Math.min(...t.speed); t.maxSpeed = Math.max(...t.speed); return who.ask('social/share', { key: `large-${run}-${Math.round(f * 1000)}`, track: { id: drive.track.id }, lapTimeS: t.t.at(-1), trace: t, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
const his = await lap(boss, 1.2), hers = await lap(ann, 1.23), club = await boss.ask('social/makeClub', { name: `Kerb hoppers of the ${run}`, about: 'Karts on Sundays', homeTrackId: drive.track.id }); await ann.ask('social/joinClub', club.id)
const day = (x) => new Date(Date.now() + x * 864e5).toISOString().slice(0, 10), said = await boss.ask('more/clubs/tell', club.id, { text: 'Practice day. Who has room in the van?', on: day(9), at: '09:30', trackId: drive.track.id }); await ann.ask('more/clubs/answer', said.id, { yes: true, text: 'Two seats and a trailer' })
const race = `rc-${run}large${Math.random().toString(36).slice(2, 12)}`, put = (ops) => boss.ask('more/races/put', club.id, race, ops), names = [['12', 'Hana Ito'], ['7', 'Ben Okoro'], ['21', 'Maximiliane-Theodora Hohenbrandenburger'], ['4', 'Tom Reed']]
await put([{ k: 'day', title: 'Winter Cup, round 3', on: day(-1), heats: 3 }, ...names.map(([kart, name]) => ({ k: 'driver', id: kart, kart, name }))])
await put(names.flatMap(([d], i) => [1, 2].map((heat) => ({ k: 'time', driver: d, heat, ms: 43100 + i * 311 + heat * 77, kart: d })))); await put([{ k: 'time', driver: '4', heat: 1, ms: 42001, kart: '4' }, { k: 'strike', driver: '4', heat: 1, ms: 42001, why: 'Cut the track' }])
const q = await ann.ask('community/reviews/askReview', { postId: hers.id, ask: 'Where do I lose the most?', corners: [], to: { handles: [`wilhelmina_${run}`] }, key: `large-review-${run}` }), set = await boss.ask('community/collections/putCollection', { title: 'Braking late, and what it costs', about: 'For a wet morning', visibility: 'public' })
for (const [l, note] of [[his, 'Look at the hairpin'], [hers, 'And here without']]) await boss.ask('community/collections/collect', set.id, l.id, true, note)
const NOT = /^(Delete|Take them out|Sign out|Send|Play|Pause|Sound|Follow|Like|Copy|Leave|Make these results final|Typed wrong|Add$|Open the video)/
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })
/** The page itself: not wider than its window, and what stands still over it leaves half of it. */
const page_ = () => { const out = [], over = document.documentElement.scrollWidth - innerWidth; if (over > 1) out.push(`scrolls sideways by ${over} px: ${((e) => e && `${e.tagName}.${e.className} "${e.textContent.trim().slice(0, 40)}"`)([...document.querySelectorAll('main *')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1).at(-1))}`); const still = [...document.querySelectorAll('body *')].filter((e) => /fixed|sticky/.test(getComputedStyle(e).position) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > innerWidth / 2 && r.bottom > 0 && r.top < innerHeight).map(([e, r]) => [e, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)]), sum = still.reduce((x, [, h]) => x + h, 0); if (sum > innerHeight * 0.55) out.push(`${Math.round(sum)} of ${innerHeight} px stand still over it: ${still.map(([e, h]) => `${e.tagName}.${e.className} ${Math.round(h)}`).join(', ')}`); return out }
try {
  for (const [how, viewport, standard] of [['400 %', { width: 320, height: 256 }, 16], ['letters of 200 %', { width: 390, height: 844 }, 32]]) {
    const c = await browser.newContext({ viewport, locale: 'en-GB', reducedMotion: 'reduce' }), i = boss.cookie().indexOf('='); await c.addCookies([{ name: boss.cookie().slice(0, i), value: boss.cookie().slice(i + 1), url: BASE }])
    const page = await c.newPage(), wrong = new Set(), seen = new Set(); await (await c.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard } }); page.setDefaultTimeout(15_000)
    let opened = 0
    for (const at of [`#/race/${race}`, `#/race/${race}?heat=1`, `#/race/${race}?heat=3`, `#/club/${club.id}`, `#/club/${club.id}?tab=results`, `#/club/${club.id}?tab=drivers`, `#/club/${club.id}?tab=more`, `#/review/${q.id}`, `#/collection/${set.id}`, '#/drivers', '#/me?privacy']) {
      const fresh = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/${at}`); await page.waitForFunction(() => document.querySelector('main h1') && !document.querySelector('main [aria-busy=true]'), null, { timeout: 15_000 }) }
      await fresh()
      for (let k = 0; k < 4; k++) { await page.waitForTimeout(200); const is = await page.evaluate(page_); if (!is.length) break; if (k === 3) for (const x of is) wrong.add(`${at.slice(0, 14)}: ${x}`) }
      for (let turn = 0; turn < 40; turn++) {
        const name = await page.evaluate(([seen, not]) => { for (const e of document.querySelectorAll('main button:not(:disabled, [role=radio], [role=tab], [aria-pressed], [aria-expanded])')) { const x = (e.ariaLabel ?? e.textContent).trim(), key = `${e.className} ${x.split(/[\s,:]/)[0].replace(/\d+/g, '#')}`; if (seen.includes(key) || new RegExp(not).test(x) || !e.checkVisibility({ visibilityProperty: true }) || e.closest('[inert]')) continue; e.click(); return [key, x.slice(0, 40), e.hasAttribute('aria-haspopup')] } return null }, [[...seen], NOT.source])
        if (!name) break
        seen.add(name[0])
        if (await page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: name[2] ? 4000 : 600, polling: 'raf' }).then(() => true, () => false)) {
          opened++
          let is = []
          await stands(page)
          for (let k = 0; k < 8; k++) { await page.waitForTimeout(250); is = await page.evaluate(unread).catch((e) => [e.message.split('\n')[0]]) ?? ['it was gone before it was looked at']; if (!is.length && k) break }
          for (const x of is) wrong.add(`${at.slice(0, 14)}, "${name[1]}": ${x}`)
          if (shots) await page.screenshot({ path: `${shots}/${++n}-${standard}-${name[1].replace(/\W+/g, '-')}.png` })
        }
        await fresh()
      }
    }
    // A lap without a film is drawn, its corners named: C6 stood under the time of the lap, and C8 under the track's name.
    await page.goto('about:blank'); await page.goto(`${BASE}/#/lap/${his.id}`); await page.waitForFunction(() => document.querySelector('.ls-foot .k-time') && document.querySelector('.ls-pic > *'), null, { timeout: 15_000 }); await page.waitForTimeout(1500)   // nothing is to come: a name under the time
    const under = await page.evaluate(() => { const of = (s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => [e.textContent, e.getBoundingClientRect()]), words = of('.ls-foot > *'); return of('.ls-numbers b').filter(([, b]) => words.some(([, w]) => b.x < w.right && b.right > w.x && b.y < w.bottom && b.bottom > w.y)).map(([n]) => n) })
    ok(`${how}: no corner of a lap is named under its time`, !under.length, under.join(' '))
    ok(`${how}: ${opened} sheets can be read and reached`, !wrong.size && opened > 12, [`${wrong.size}`, ...wrong].join('\n        '))
    await c.close()
  }
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
