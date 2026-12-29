// Messages, duels, reviews and talks over a lap. Loaded by ../smoke.mjs, which says how to run them.

import { held } from '../held.mjs'
import { engine, expect, PHONE, until, voice } from '../smoke-kit.mjs'
import { answers } from '../wait-guard.mjs'

/** Two seconds of it, by the button that begins it. */
const spoken = async (page, on, begin) => {
  await on('button', begin).click()
  await on('button', 'Stop').waitFor()
  await page.getByRole('region', { name: 'Record your voice' }).getByText(/^0:5[0-8]$/).waitFor()
  await on('button', 'Stop').click()
  await on('button', 'Listen').waitFor()
}
/** Whether this browser plays any sound at all: Firefox does not on a machine without a sound device, as CI's. It begins by the system's clock and fails
 *  only then: the sound is to come to its end. Asked after a press; null: it does, else its reason. */
const hears = (page) => page.evaluate(async () => {
  const n = 16000, b = new DataView(new ArrayBuffer(44 + n)), put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)))
  put(0, 'RIFF'); b.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); put(36, 'data'); b.setUint32(40, n, true)
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128)
  const url = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })), a = new Audio(url)
  let no = ''
  void a.play().catch((e) => { no = `${e.name} ${e.message}` })
  for (let i = 0; i < 80 && !a.error && !no && !a.ended; i++) await new Promise((ok) => setTimeout(ok, 100))
  URL.revokeObjectURL(url)
  return a.ended && !a.error ? null : a.error?.message || no || `stood at ${a.currentTime} s`
})
/** The talk runs; its sound with it, or the page says that this browser plays none. */
const given = async (page) => {
  await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]')?.value) > 500, 'the talk does not run')
  const deaf = await hears(page), said = deaf === null ? null : await page.locator('.tk-no').textContent({ timeout: 6000 }).catch(() => '')
  if (said === null) { expect(!(await page.locator('.tk-no').count()), `a sound plays here, and the talk's does not: ${await page.locator('.tk-no').allInnerTexts()} ${await page.evaluate(() => window.__why)}`); return '' }
  expect(/^(This browser can’t play its sound|Its sound didn’t start)/.test(said), `this browser plays no sound, and the page says "${said}": ${deaf}`)
  return `no sound can be played here (${deaf}), and it says so`
}
/** A browser that has no recorder (Playwright's WebKit for Linux): it says so, offers no recording, and the same talk goes without a sound. */
const recorder = (page) => page.evaluate(() => typeof MediaRecorder !== 'undefined')
const unspoken = async (page, on, send) => {
  await page.getByText('This browser can’t record sound. Go on without sound, or write.').waitFor()
  expect(!(await on('button', 'Record').count()) && await on('button', 'Write').count(), 'a recording is offered, or writing is not')
  await on('button', 'Without sound').click()
  await on('button', 'Stop').waitFor()
  await page.getByRole('region', { name: 'Record your voice' }).getByText(/^0:5[0-8]$/).waitFor()
  await on('button', 'Stop').click()
  await on('button', 'Watch').waitFor()
  await on('button', /^To the (message|review)$/).click()
  await on('textbox', 'What is said').fill('Later on the brakes')
  await on('button', send).click()
  await on('button', /^Play the talk, /).filter({ hasText: 'No sound' }).click()
  await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]')?.value) > 500, 'the talk does not run')
  await page.getByText('Later on the brakes').first().waitFor()
  expect(!(await page.locator('.tk-no').count()), 'a talk without a sound is said to have lost it')
  return 'no recorder here: it says so, and the talk went without sound'
}
const toMessage = (page) => page.evaluate(() => { location.hash = '#/compare/s156/s1?talk&thread=th-rival' })
/** Up to the recorder, from the request. */
const toReview = async ({ page, go, on }) => {
  await go('#/reviews')
  await on('link', /What am I doing wrong here/).click()
  await on('textbox', /^Note at C/).fill('Brake later')
  await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click()   // no corner chooses itself (SRV-97.10)
  await on('button', 'Answer by voice').click()
  await on('region', 'Record your voice').or(on('button', /^Against/).first()).first().waitFor()
  if (await on('button', /^Against/).count()) await on('button', /^Against/).first().click()
}
/** How many sounds the community's store has; `n`: whether it is so many. */
const sounds = (n) => new Promise((ok) => { const q = indexedDB.open('pacer-community'); q.onsuccess = () => { const db = q.result, all = db.transaction('records').objectStore('records').getAll(); all.onsuccess = () => { db.close(); const k = all.result.filter((r) => r.c === '~talk-sounds').length; ok(n === undefined ? k : k === n) } } })

/** Who asks for a duel first on the page. The sample's askers change twice a week, Thursday 09:00 and Sunday 21:00 UTC (community/api/duels.ts withMe): a name written here is red from then on. */
const asker = async (page) => (await page.getByRole('listitem').getByText(/\S challenges you/).first().innerText()).match(/(\S.*?) challenges you/)[1]

export default {
  'message-a-comparison': async ({ page, go, on, step }) => {
    await go('#/compare/s156/s1')
    await on('button', 'Send').click()
    const sheet = on('dialog', 'Send')
    await sheet.getByRole('button', { name: 'Send to Kerb Heron' }).click()
    // Nothing is gone yet (SRV-101): a line can be written with it.
    const to = on('dialog', 'Send to')
    await to.getByRole('button', { name: 'Leave out Kerb Heron' }).waitFor()
    await to.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByText('Sent to Kerb Heron').waitFor()
    // It says so and then closes, for a fifth of a second: until it has, what is typed behind it goes nowhere (SRV-99; WebKit on a busy runner, twice).
    await to.waitFor({ state: 'detached' })
    step('in the conversation')
    await go('#/messages/th-rival')
    await page.getByRole('region', { name: 'Kerb Heron' }).getByRole('link', { name: /Mika Marrow.*Apex Otter|Apex Otter.*Mika Marrow/ }).waitFor()
    await page.getByRole('textbox', { name: 'Message to Kerb Heron' }).fill('Look at C6')
    await page.getByRole('region', { name: 'Kerb Heron' }).getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByRole('listitem').filter({ hasText: 'Look at C6' }).waitFor()
  },
  /** Send and Post do not go away under a finger while the page is still coming in (SRV-77). */
  'compare-send-stays': async ({ page, ctx, step, url }) => {
    const late = (n) => async (r) => { await new Promise((ok) => setTimeout(ok, n)); await r.continue().catch(() => {}) }
    let n = 0
    await ctx.route(/\/assets\/.*\.js/, (r) => late((n++ * 7919) % 900)(r))   // its parts one after another, as over a slow line
    await page.addInitScript(() => { const seen = (window.__stood = []), look = () => { const b = document.querySelector('.cs-share .primary'); if (b) seen.push(b.offsetTop); requestAnimationFrame(look) }; requestAnimationFrame(look) })
    for (const [width, height] of [[1440, 900], [1100, 800], [390, 844]]) {
      step(`${width} wide`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await page.goto(`${url}#/compare/s156/s1`)
      await page.locator('.cs-loss li').first().waitFor()
      await page.waitForTimeout(500)
      await page.waitForFunction(() => window.__stood.length > 5)   // a busy machine draws fewer frames than that in half a second
      const at = await page.evaluate(() => window.__stood)
      expect(at.length > 5 && Math.max(...at) - Math.min(...at) <= 22, `"Post comparison" stood at ${[...new Set(at)]}`)   // half its height: a press on its middle is one on it still
    }
    // Two recordings: once their lines are laid on each other the gap can turn from "behind" to "Level", which says more (SRV-83). And without films there are the map's own buttons over it.
    await ctx.addInitScript(() => { delete window.VideoEncoder })
    // Letters a third larger, as a machine with other letters has them, or a phone set so: the words took a line more, and the button went down with them.
    for (const [width, height, larger = 1] of [[390, 844], [390, 844, 1.3], [800, 1000], [1440, 900]]) {
      step(`${width} wide, no film${larger > 1 ? ', larger letters' : ''}`)
      await page.setViewportSize({ width, height })
      await page.goto('about:blank')
      await page.goto(`${url}#/compare/s156/s1`)
      await page.locator('.cs-loss li').first().waitFor()
      await page.waitForTimeout(500)
      await page.waitForFunction(() => window.__stood.length > 5)
      const at = await page.evaluate(async (larger) => {
        const words = document.querySelector('.cs-first small'), drawn = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        if (larger > 1) for (const e of [words, words.previousElementSibling]) e.style.fontSize = `${parseFloat(getComputedStyle(e).fontSize) * larger}px`
        // With the letters it has, one sentence gives way to the other.
        await drawn()
        if (larger > 1) window.__stood.length = 0
        await drawn()
        words.textContent = "Too close for GPS to be sure (under 0.92\u00a0s)."
        await drawn()
        await drawn()
        return window.__stood
      }, larger)
      expect(at.length > 2 && Math.max(...at) - Math.min(...at) <= 2, `"Post comparison" stood at ${[...new Set(at)]}`)
    }
  },
  duel: async ({ page, go, on }) => {
    await go('#/duels')
    await on('button', 'New duel').click()
    const sheet = on('dialog', 'New duel')
    await sheet.getByRole('button', { name: /^Velvet Vole/ }).click()
    await sheet.getByRole('button', { name: 'Challenge Velvet Vole' }).click()
    await sheet.waitFor({ state: 'detached' })
    await go('#/duels')
    await on('radio', /^Asked/).click()
    await page.getByRole('listitem').filter({ hasText: 'Gantry Harbour' }).first().waitFor()
    const who = await asker(page)
    await page.getByRole('listitem').filter({ hasText: `${who} challenges you` }).getByRole('button', { name: 'Accept' }).click()
    await on('button', 'Add my lap').waitFor()   // it is on, and its page is open
    await go('#/duels')
    await on('radio', /^Running/).click()
    await page.getByRole('listitem').filter({ hasText: who }).first().waitFor()
  },
  'duel-other-terms': async ({ page, go, on }) => {
    await go('#/duels')
    await on('radio', /^Asked/).click()
    const who = await asker(page)
    await page.getByRole('listitem').filter({ hasText: `${who} challenges you` }).getByRole('link').first().click()
    await on('button', 'Suggest other terms').click()
    const sheet = on('dialog', 'New duel')
    await sheet.getByRole('button', { name: /^Challenge / }).click()
    await sheet.waitFor({ state: 'detached' })
    await go('#/duels')
    await on('radio', /^Asked/).click()
    await page.getByText(`Waiting for ${who}`).first().waitFor()
    if (await page.getByText(`${who} challenges you`).count()) throw new Error('the first terms still wait for an answer')
  },
  /** The words of a review are kept in the very moment, however the page goes (SRV-97.35): of a note that was just added 12 of 12 were gone with a reload in the same moment, and 9 of 12 with the tab. At an eighth of the speed in Chrome, which alone lets a walk set it; the others go through all of it at their own. */
  'review-words-stay': { as: { viewport: { width: 1280, height: 800 } }, walk: async ({ page, go: to, step }) => {
    await to('?social-as=chicane_moth#/reviews')
    const base = page.url().split('#')[0].split('?')[0], at = `${base}?social-as=chicane_moth#/review/rq-s9`, ctx = page.context(), lost = [], ADD = "[...document.querySelectorAll('.rw button')].find((x) => /^Add note at/.test(x.textContent.trim())).click()"
    const open = async (init) => { const p = await ctx.newPage(); if (init) await p.addInitScript(init); await p.goto(at); await p.getByRole('textbox', { name: /^Note at/ }).waitFor(); return p }
    const has = (p, text) => p.waitForFunction((t) => `${document.querySelector('.rn')?.textContent ?? ''} ${document.querySelector('.rw textarea')?.value}`.includes(t), text, { timeout: 6000 }).then(() => true, () => false)
    const ways = { 'loaded anew': (p) => p.evaluate(`${ADD}; location.reload()`), 'left for elsewhere': (p) => p.evaluate(`${ADD}; location.href = 'about:blank'`), 'the tab closed': async (p) => { await p.evaluate(ADD); await p.close() }, 'another lap opened': (p) => p.evaluate(`${ADD}; location.hash = '#/lap/s3'`), 'typed, and loaded anew': (p) => p.evaluate('location.reload()') }
    for (const [name, go] of Object.entries(ways)) {
      step(name); const p = await open(); await p.getByRole('textbox', { name: /^Note at/ }).fill(`Word ${name}`); if (engine === 'chrome') await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 8 }); await go(p).catch(() => {}); if (!p.isClosed()) await p.close()
      const q = await open(); if (!(await has(q, `Word ${name}`))) lost.push(name)
      // From the start again for the next: what is typed there is what stands in the field.
      await q.getByRole('textbox', { name: /^Note at/ }).fill(''); await q.waitForTimeout(600); await q.close()   // nothing is to come: typing is written after 0.4 s
    }
    step('written before what was kept has been read')
    const slow = () => { const get = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { const r = get.call(this, k); if (!/review/.test(String(k?.[0]))) return r; const like = { get result() { return r.result }, get error() { return r.error }, set onsuccess(f) { r.onsuccess = () => setTimeout(f, 2500) }, set onerror(f) { r.onerror = f } }; return like } }
    // Closed before that, loaded anew before that, and stayed on until all of it stands there: the new words alone were written over the kept ones, which came back only with the read (red in WebKit first, where it was slow by itself).
    const early = { 'and the tab closed': (p) => p.close(), 'and loaded anew': async (p) => { await p.reload(); await p.close() }, 'and another lap opened': async (p) => { await p.evaluate("location.hash = '#/lap/s3'"); await p.waitForTimeout(3000); await p.close() } /* nothing is to come: the kept ones are read after 2.5 s, and nobody is there any more */, 'and stayed on': async (p) => { if (!(await has(p, 'Word loaded anew'))) lost.push('those from before, on the page itself'); await p.close() } }
    for (const [name, go] of Object.entries(early)) {
      const p = await open(slow); await p.getByRole('textbox', { name: /^Note at/ }).fill(`Early ${name}`); await p.evaluate(ADD); await go(p)
      const q = await open(); if (!(await has(q, `Early ${name}`))) lost.push(`written too early, ${name}`); if (!(await has(q, 'Word loaded anew'))) lost.push(`those from before, by one written too early, ${name}`); await q.close()
    }
    expect(!lost.length, `the words of a review are lost: ${lost.join(', ')}`)
    return engine === 'chrome' ? 'at an eighth of the speed' : 'at full speed: only Chrome lets a walk slow the page'
  } },
  review: async ({ page, go, on }) => {
    await go('#/reviews')
    await on('link', /What am I doing wrong here/).click()
    const note = page.getByRole('textbox', { name: /^Note at C/ }), said = 'Get on the throttle sooner on the way out.'   // a starter until WEB-334: what was saved with it is shown as it was
    await note.fill(said)
    await on('button', /^Add note at C/).click()
    // Reloaded at once, a note is still there, to be sent (WEB-280).
    await page.reload()
    const send = on('button', 'Send review, 1 note')
    await send.waitFor().catch(() => { throw new Error('a note is lost by a reload right after it was added') })
    // Pressed before the reload it was once not kept in time, and Send asked where to begin.
    await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click()
    await send.click()
    const sent = () => page.getByRole('article').filter({ hasText: said }).getByRole('button', { name: 'Delete your review' }).waitFor()
    await sent().catch(() => { throw new Error('the review is not shown as sent') })
    await page.reload()
    await sent().catch(() => { throw new Error('a sent review is not there after a reload') })
  },
  // A style sheet the page waits for (SRV-94): nobody says that it does not come; and one that is only slow, each time it is asked for, is not thrown away for that.
  ...Object.fromEntries([['silent', (n) => n > 1 ? 0 : null], ['slow', () => 10_000]].map(([how, late]) => [`style-sheet-${how}`, async ({ page, go, step }) => {
    let asked = 0
    await page.route(/\/composer-[^/]*\.css/, async (r) => { const ms = late(++asked); if (ms === null) return; await new Promise((ok) => setTimeout(ok, ms)); await r.continue().catch(() => {}) })
    await go('#/analysis/new?a=s1&b=s156')
    step('the page comes')
    await page.getByRole('main').getByRole('textbox', { name: 'Title' }).waitFor()
    if (asked !== 2) throw new Error(`the composer's style sheet was asked for ${asked} times, not 2`)
    const left = await page.locator('link[rel=stylesheet][href*="composer-"]').count()
    if (left !== 1) throw new Error(`it is in the page ${left} times`)
  }])),
  // In WebKit on GitHub's machine it once stood at the first click for 20 s, and takes 12 s where Chrome takes 2 (SRV-96): it says what held the page.
  'analysis-post': async ({ page, go, on, step }) => {
    const tell = await held(page)
    let said = ''
    try {
      await go('#/compare/s156/s1')
      await on('button', 'Post comparison').first().click()
      step('the composer')
      const title = 'Where the smoke went', main = page.getByRole('main')
      await main.getByRole('textbox', { name: 'Title' }).fill(title)
      await main.getByRole('button', { name: 'Post', exact: true }).click()
      step('posted')
      await on('heading', title).first().waitFor()
      said = await tell()   // a reload begins the page's own count anew
      await page.reload()
      await on('heading', title).first().waitFor()
    } catch (e) { console.log(`        analysis-post\n${said || await tell()}`); throw e }
    return `\n${said}`
  },
  'talk-over': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/compare/s156/s1')
    await on('button', 'Record your voice').first().click()
    await on('button', 'Record').click()
    step('recording')
    await on('button', 'Stop').waitFor()
    await on('button', 'C2').first().click()
    await page.getByRole('region', { name: 'Record your voice' }).getByText(/^0:5[0-7]$/).waitFor()
    await on('button', 'Stop').click()
    await on('button', 'Listen').waitFor()
    await on('button', 'Post it').click()
    step('the composer')
    await on('textbox', 'What is said').fill('Later on the brakes')
    await page.getByRole('main').getByRole('button', { name: 'Post', exact: true }).click()
    step('played again')
    await page.getByText('Later on the brakes').waitFor()
    await page.reload()
    const bar = on('slider', /^Place in the talk/)
    await bar.waitFor()
    await on('button', 'Play the talk').last().click()
    await until(page, () => Number(document.querySelector('input[aria-label^="Place in the talk"]').value) > 1500, 'the talk does not run')
    expect(!(await page.getByText('isn’t in this browser').count()), 'the sound is not there')
    // WEB-306: one figure for one corner, in the talk and in the table under it.
    const said = page.locator('.tk .cmp-delta[data-part]')
    await said.waitFor()
    const [, inTalk] = /([\d.]+) s\s+.* quicker in C2/.exec(await said.innerText()) ?? [], [, inTable] = /([\d.]+) s/.exec(await page.getByRole('row').filter({ has: page.getByRole('button', { name: 'C2', exact: true }) }).locator('td small').first().innerText()) ?? []
    expect(inTalk && Math.abs(inTalk - inTable) < 0.006, `C2 is ${inTalk} s in the talk and ${inTable} s in the table`)
    return `C2: ${inTalk} and ${inTable} s`
  },
  // WEB-334: the pencil is on the recorder; the lap runs until the pen touches; what was drawn comes back when it was drawn; and it is sent with one press.
  'talk-draw': { as: PHONE, walk: async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/compare/s156/s1?p=c2')
    await on('button', 'Record your voice').first().click()
    // By the sound itself: a beep as the pen is lifted, looked for in the recording. By the page's clock, from when it showed that it records, the walk was early itself, by 0.2 s on GitHub (SRV-94).
    await page.evaluate(() => addEventListener('pointerup', (e) => { if (e.target.closest?.('.cmp-glass')) window.__voice && window.__beep() }, true))
    await page.evaluate(() => { window.__jam = 400 })
    await on('button', /^(Record|Without sound)$/).first().click()
    await on('button', 'Stop').waitFor()
    if (await page.locator('.cmp-play[aria-label="Play"]').count()) await page.locator('.cmp-play').click()
    await page.locator('.cmp-play[aria-label="Pause"]').waitFor()
    step('the pen')
    await on('button', 'Draw').click()
    await on('group', 'Tool').waitFor()
    const place = () => page.evaluate(() => document.querySelector('.cmp-bar .soc-scrub').value), p0 = await place()
    await page.waitForTimeout(700)
    expect(await place() !== p0 && await on('button', 'Pause').count(), 'the lap stops before the pen touches')
    const drawn = page.getByRole('img', { name: /'s picture: / }).first(), b = await drawn.boundingBox(), at = (x, y) => [b.x + x * b.width, b.y + y * b.height]
    const stroke = async () => { await page.mouse.move(...at(0.3, 0.6)); await page.mouse.down(); await page.mouse.move(...at(0.5, 0.45)); await page.mouse.move(...at(0.6, 0.6)); await page.mouse.up() }
    await stroke()
    await page.waitForTimeout(600)
    expect(await page.locator('.cmp-draw').getByRole('button', { name: 'Undo' }).isEnabled(), 'a quick stroke is gone as the lap comes to a stop')
    step('on, and another')
    await page.locator('.cmp-draw').getByRole('button', { name: 'Play' }).click()
    await page.waitForTimeout(900)
    expect(await page.locator('.cmp-draw').getByRole('button', { name: 'Undo' }).isDisabled(), 'the line stays as the lap goes on')
    await stroke()
    await page.waitForTimeout(500)
    await on('button', 'Stop').click()
    await on('button', 'Listen').or(on('button', 'Watch')).waitFor()
    expect(!(await page.locator('.cmp-draw').count()), 'the pen is still out')
    step('one press')
    await on('button', 'Send').last().click()
    await on('dialog', /Send/).waitFor()
    await page.keyboard.press('Escape')
    await on('button', 'Keep it').click()
    await on('button', 'Open').click()
    step('kept')
    const bar = on('slider', /^Place in the talk/)
    await bar.waitFor()
    const all = await page.evaluate(async () => {
      const out = [], look = (x, d) => { if (!x || typeof x !== 'object' || d > 9 || x instanceof Blob || ArrayBuffer.isView(x)) return; if (Array.isArray(x.events) && x.ink) out.push(x.events.filter((e) => e.ink?.length).map((e) => e.at)); else for (const v of Object.values(x)) look(v, d + 1) }
      const ask = (q) => new Promise((ok, no) => { q.onerror = no; q.onsuccess = () => ok(q.result) })
      for (const { name } of await indexedDB.databases()) { const db = await ask(indexedDB.open(name)); for (const s of db.objectStoreNames) look(await ask(db.transaction(s).objectStore(s).getAll()), 0); db.close() }
      return out
    })
    if (!await page.evaluate(() => !!window.__voice)) { expect(all[0]?.length === 2, `what was drawn comes back at ${JSON.stringify(all)}`); return 'no recorder here: without its sound' }
    const beeps = await page.evaluate(async () => {
      const ask = (q) => new Promise((ok, no) => { q.onerror = no; q.onsuccess = () => ok(q.result) }), db = await ask(indexedDB.open('pacer-community'))
      const kept = (await ask(db.transaction('records').objectStore('records').getAll())).filter((r) => r.c === '~talk-sounds'); db.close()
      const { bytes } = kept.at(-1).v, a = await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(bytes instanceof Blob ? await bytes.arrayBuffer() : bytes), x = a.getChannelData(0), n = 240, out = []
      // How much of 3 kHz there is in each 5 ms (Goertzel).
      for (let i = 0, was = -1e9; i + n <= x.length; i += n) { const w = 2 * Math.cos((2 * Math.PI * 3000) / a.sampleRate); let p = 0, q = 0; for (let k = 0; k < n; k++) { const r = x[i + k] + w * p - q; q = p; p = r } const e = Math.sqrt(Math.max(0, p * p + q * q - w * p * q)) / n; if (e > 0.1) { if (i - was > a.sampleRate / 10) out.push(Math.round((1000 * i) / a.sampleRate)); was = i } }
      return out
    })
    const got = all[0] ?? [], heard = [beeps[0], beeps.find((x) => x > beeps[0] + 400)]
    expect(got.length === 2 && heard.every((x, i) => Math.abs(got[i] - x) < 150), `lifted at ${beeps.join(', ')} ms of the sound, comes back at ${JSON.stringify(all)}`)
    return `lifted at ${heard.join(' and ')} ms of the sound, back at ${got.join(' and ')}`
  } },
  'talk-message': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/messages/th-rival')
    const field = on('textbox', /^Message to/)
    await field.fill('Look here')
    await toMessage(page)
    if (!(await recorder(page))) return unspoken(page, on, 'Send')
    step('refused')
    await on('button', 'Record').waitFor()
    await page.evaluate(() => { window.__no = 'NotAllowedError' })
    await on('button', 'Record').click()
    await page.getByText(/^The microphone is blocked/).waitFor()
    await page.evaluate(() => { window.__no = '' })
    await spoken(page, on, 'Try again')
    step('no room')
    await page.evaluate(() => { window.__full = true })
    await on('button', 'To the message').click()
    await page.getByText(/^This browser has no room/).waitFor()
    await page.evaluate(() => { window.__full = false })
    await on('button', 'Try again').click()
    step('sent')
    await on('textbox', 'What is said').fill('Later on the brakes')
    expect((await field.inputValue()) === 'Look here', 'what was typed is gone')
    await on('button', 'Send').click()
    const play = on('button', /^Play the talk, /)
    await play.click()
    const told = await given(page)
    await on('button', 'Close the talk').click()
    step('deleted')
    await page.locator('.ms-m.mine').last().hover()
    await page.locator('.ms-m.mine').last().getByRole('button', { name: 'React' }).click()
    await on('button', 'Delete').click()
    await answers(page, sounds, 0, { what: 'its sound is gone' })
    await on('button', 'Undo').click()
    await play.waitFor()
    await answers(page, sounds, 1, { what: 'its sound is back' })
    return told
  },
  'talk-no-recorder': async (at) => {
    await at.page.addInitScript(() => { delete window.MediaRecorder })
    await at.go('#/messages/th-rival')
    await toMessage(at.page)
    await unspoken(at.page, at.on, 'Send')
    at.step('a review')
    await toReview(at)
    return unspoken(at.page, at.on, /^Send review/)
  },
  'talk-review': async ({ page, go, on, step }) => {
    await voice(page)
    await toReview({ page, go, on })
    if (!(await recorder(page))) return unspoken(page, on, /^Send review/)
    await spoken(page, on, 'Record')
    await on('button', 'To the review').click()
    step('waits')
    await on('textbox', 'What is said').fill('Two corners')
    await on('button', 'Remove the talk').click()
    await on('button', 'Undo').click()
    await on('textbox', 'What is said').waitFor()
    expect((await on('textbox', /^Note at C/).inputValue()) === 'Brake later', 'the note is gone')
    await on('button', /^Send review/).click()
    step('sent')
    await on('button', /^Play the talk, /).waitFor()
    await on('button', 'Delete your review').click()
    await answers(page, sounds, 0, { what: 'its sound is gone' })
    await on('button', 'Undo').click()
    await on('button', /^Play the talk, /).click()
    return given(page)
  },
  'talk-own-laps': async ({ page, go, on, step }) => {
    await voice(page)
    await go('#/analyse')
    await on('button', 'Try the demo').click()
    await on('button', 'Open analysis').click()
    await on('group', 'Session summary').waitFor()
    await page.evaluate(() => { location.hash = '#/compare/open-4/open-7' })
    await on('button', 'Record your voice').click()
    await spoken(page, on, 'Record')
    await on('button', 'Keep it').click()
    step('whose')
    await on('textbox', 'Your name').fill('Dana')
    await on('button', 'Continue').click()
    await on('button', 'Next').click()
    await on('button', 'Open').click()
    step('kept')
    await on('slider', /^Place in the talk/).waitFor()
    await page.getByText(/Only me/).first().waitFor()
    expect((await page.evaluate(sounds)) === 1, 'its sound is not there')
  },
}
