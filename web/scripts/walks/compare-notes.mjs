// A place in Compare stays that place (SRV-104): in what is written about it, in the story that is told of it, and under a mouse that only passes by. Loaded by ../smoke.mjs.

import { expect, PHONE, until } from '../smoke-kit.mjs'

/** Where the films stand, 0..1 of the lap, and what their clock says. */
const stood = (page) => page.evaluate(() => ({ at: Number(document.querySelector('.cmp-scrub input').value) / 1000, clock: document.querySelector('.cmp-chip .now').textContent }))
/** Both films stand, and the clock is that of the place, and no more the one that was there (`was`): a slow machine shows the frame a good while later. */
const still = async (page, was) => {
  await until(page, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused && !v.seeking), 'the films play on')
  if (was) await until(page, (was) => document.querySelector('.cmp-chip .now').textContent !== was, `the clock stays at ${was}`, was)
  await until(page, () => { const is = document.querySelector('.cmp-chip .now').textContent + document.querySelector('.cmp-scrub input').value, w = window; if (w.__is !== is) { w.__is = is; w.__since = performance.now() } return performance.now() - w.__since > 900 }, 'the clock does not come to rest')
}
/** Stopped at the apex of the corner that was chosen, whose films begin at its beginning. */
const atApex = async ({ page, on }) => {
  const from = await page.evaluate(() => document.querySelector('.cmp-scrub input').min / 1000)
  await until(page, (from) => Math.abs(document.querySelector('.cmp-scrub input').min / 1000 - from) < 1e-6, 'no corner', from)
  await on('button', 'Apex').click()
  await still(page)
  // The frame of the apex is there once the gap of the two clocks is the one the page tells at that place.
  await until(page, () => { const s = (e) => { const m = /(\d+):(\d+\.\d+)/.exec(e.textContent); return 60 * m[1] + Number(m[2]) }, [a] = document.querySelectorAll('.cmp-stage video'), now = s(document.querySelector('.cmp-chip .now')); return Math.abs(a.currentTime - now) < 0.06 }, 'the clock is not that of the film')
}
const near = (a, b) => Math.abs(a - b) < 0.0005
/** Compare with C2 chosen by a press. */
const inC2 = async ({ page, go, on }) => {
  await go('?social-as=apex_otter#/compare/s156/s1')
  await page.locator('.cs-loss li').first().waitFor()
  await until(page, () => document.querySelector('.cmp-stage video')?.readyState > 1, 'no film')
  const part = page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name: 'C2', exact: true })
  if (await part.isVisible()) await part.click(); else for (let i = 0; i < 12 && !(await on('button', 'C2; back to the whole lap').count()); i++) { await on('button', 'Next corner').first().click(); await page.waitForTimeout(150) }
  await on('button', 'Apex').waitFor()
}

/** Where the story holds at the note of these words: note, "Held" and clock in one look, for on a slow machine it had gone on between two. */
const heldAt = async (page, text) => (await page.waitForFunction((text) => {
  const s = document.querySelector('.an-story'), m = /(\d+):(\d+\.\d+)/.exec(s?.querySelector('.cmp-chip .now')?.textContent ?? '')
  return s?.dataset.phase === 'hold' && s.querySelector('.an-caption').textContent.includes(text) && s.querySelector('.an-reading') && m ? { at: 60 * m[1] + Number(m[2]) } : null
}, text, { timeout: 40_000, polling: 'raf' }).then((h) => h.jsonValue())).at

export default {
  // Stopped at the apex, then a little before it: the films stand there in the composer too, each note is of its own place, and the story holds at each and not at the corner's exit.
  ...Object.fromEntries([['compare-note-keeps-its-place'], ['compare-note-keeps-its-place-phone', PHONE]].map(([name, as]) => [name, { as, walk: async (hands) => {
    const { page, on, step } = hands
    step('stopped at the apex')
    await inC2(hands)
    await atApex(hands)
    const apex = await stood(page)
    await page.evaluate(() => { window.__stood = []; const look = () => { const v = document.querySelector('.an-compose .cmp-scrub input')?.value; if (v !== undefined && window.__stood.at(-1) !== v) window.__stood.push(v); if (window.__stood.length < 9) requestAnimationFrame(look) }; look() })
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').waitFor()
    // From its first picture, and not a while later: on a slow machine it stood at the line for a second or three, and then jumped.
    const stands = (await page.evaluate(() => window.__stood)).map((v) => v / 1000)
    expect(stands.length && stands.every((f) => near(f, apex.at)), `the composer stood at ${stands.join(', then ')}; the films stood at ${apex.at}, ${apex.clock}`)
    const places = page.locator('.an-note-place')
    expect(/C2/.test(await places.first().innerText()) && (await places.first().innerText()).includes(apex.clock), `the note is of ${await places.first().innerText()}, the films stood at ${apex.clock}`)
    await page.locator('.an-notes textarea').first().fill('Slowest here')
    step('a second note a little before it')
    for (let i = 0; i < 20; i++) await on('button', 'One frame back').click()
    await still(page, apex.clock)
    const before = await stood(page)
    expect(before.at < apex.at - 0.01, `twenty frames back it is still at ${before.clock}`)
    await on('button', 'Note here').click()
    await until(page, () => document.querySelectorAll('.an-note-place').length === 2, 'no second note')
    expect((await places.first().innerText()).includes(before.clock) && (await places.last().innerText()).includes(apex.clock), `the notes are of ${(await places.allInnerTexts()).join(' and ')}, not of ${before.clock} and ${apex.clock}`)
    await on('button', 'Note here').click()
    expect(await places.count() === 2, 'a third note lies on the second')
    await page.locator('.an-notes textarea').first().fill('Still on the brake')
    step('from note to note')
    await places.last().click()
    await page.waitForTimeout(300)
    expect(near((await stood(page)).at, apex.at), `the note of the apex shows ${(await stood(page)).clock}`)
    step('the story')
    await page.getByLabel('Title').fill('Two places in C2')
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'Two places in C2' }).waitFor()
    await on('button', 'Play the story').click()
    for (const [text, is] of [['Still on the brake', before], ['Slowest here', apex]]) {
      const at = await heldAt(page, text), was = Number(is.clock.split(':')[1])
      expect(Math.abs(at - was) < 0.05, `the story holds at ${at.toFixed(3)} for a note at ${is.clock}`)
    }
    return `${before.clock} and ${apex.clock}`
  } }])),
  // A page that gets no turn for 200 ms just as it comes to the note runs past it: it goes back, and says "Held" only of the note's own picture.
  'compare-story-held-back': async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/analysis/new?a=s1&b=s156&atM=174&toM=232&standsM=180')
    await page.getByLabel('Title').fill('Held back')
    await page.locator('.an-notes textarea').first().fill('Here')
    const at = Number(/(\d+\.\d+)/.exec(await page.locator('.an-note-place').first().innerText())[1])
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'Held back' }).waitFor()
    await on('button', 'Play the story').waitFor()
    await page.evaluate((at) => {
      const clock = () => Number(/:(\d+\.\d+)/.exec(document.querySelector('.cmp-chip .now')?.textContent ?? '')?.[1] ?? 0)
      window.__said = null; window.__most = 0
      const look = () => {
        const now = clock(), { phase } = document.querySelector('.an-story').dataset
        if (phase === 'run' && !window.__held && now > at - 0.2) { window.__held = true; const end = performance.now() + Math.max(0, at - now) * 2000 + 200;   // at half the speed: as long as it takes to the note, and 200 ms more
          while (performance.now() < end); }
        window.__most = Math.max(window.__most, now)
        if (phase === 'hold' && document.querySelector('.an-reading')) window.__said ??= now
        requestAnimationFrame(look)
      }
      look()
    }, at)
    await on('button', 'Play the story').click()
    await until(page, () => window.__said !== null, 'it is never held', null, 30_000)
    const { said, most, held } = await page.evaluate(() => ({ said: window.__said, most: window.__most, held: window.__held }))
    expect(held && most > at + 0.02, `the page was not late: at the most ${most} for a note at ${at}`)
    expect(Math.abs(said - at) < 0.02, `"Held" is said at ${said}, the note is of ${at}; it had run to ${most}`)
    return `ran to ${most}, held at ${said}, the note at ${at}`
  },
  // A picture that takes longer to come than its words take to read: the note is held all the same, and its time runs from then.
  'compare-story-waits-for-its-picture': async ({ page, go, on }) => {
    await go('?social-as=apex_otter#/analysis/new?a=s1&b=s156&atM=174&toM=232&standsM=180')
    await page.getByLabel('Title').fill('Late')
    await page.locator('.an-notes textarea').first().fill('Here')
    await on('button', 'Post').click()
    await page.getByRole('heading', { name: 'Late' }).waitFor()
    await on('button', 'Play the story').waitFor()
    await page.evaluate(() => {
      const w = window.__w = { hold: 0, held: 0, over: 0 }
      window.addEventListener('seeked', (e) => { if (!e.isTrusted || document.querySelector('.an-story')?.dataset.phase !== 'hold') return; e.stopImmediatePropagation(); setTimeout(() => e.target.dispatchEvent(new Event('seeked')), 2000) }, true)
      const look = () => {
        const { phase } = document.querySelector('.an-story').dataset, t = performance.now()
        if (phase === 'hold') { w.hold ||= t; if (document.querySelector('.an-reading')) w.held ||= t } else if (w.hold) w.over ||= t
        requestAnimationFrame(look)
      }
      look()
    })
    await on('button', 'Play the story').click()
    await until(page, () => window.__w.over, 'it holds for ever', null, 40_000)
    const { hold, held, over } = await page.evaluate(() => window.__w), s = (ms) => `${(ms / 1000).toFixed(1)} s`
    expect(held, `it held for ${s(over - hold)} and went on before the picture was there`)
    expect(held - hold > 3000, `the picture was not late: ${s(held - hold)}`)
    expect(over - held > 2000, `once its picture was there the note stood for ${s(over - held)}`)
    return `there after ${s(held - hold)}, held for ${s(over - held)}`
  },
  // Of two laps there is one draft: come to again from another place, that place is in it too, and once it was taken away a reload does not bring it back.
  'compare-note-in-a-draft': async (hands) => {
    const { page, on } = hands
    await inC2(hands)
    await atApex(hands)
    await on('button', 'Post comparison').click()
    await page.locator('.an-notes textarea').first().fill('Here')
    await page.goBack()
    await page.locator('.cs-loss li').first().waitFor()
    await page.getByRole('group', { name: 'Part of the lap' }).getByRole('button', { name: 'C8', exact: true }).click()
    await atApex(hands)
    const c8 = await stood(page), places = page.locator('.an-note-place')
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').waitFor()
    expect((await places.allInnerTexts()).map((t) => /C\d/.exec(t)?.[0]).join() === 'C2,C8', `the draft has ${await places.allInnerTexts()}`)
    expect(near((await stood(page)).at, c8.at), `it stands at ${(await stood(page)).clock}, the films stood at ${c8.clock}`)
    expect(await page.locator('.an-notes > li.on').innerText().then((t) => /C8/.test(t)), 'the note that was come for is not the one that is chosen')
    await page.reload()
    await page.getByLabel('Title').waitFor()
    expect(await places.count() === 2, `loaded again with nothing typed there are ${await places.count()} notes`)
    // The preview has a player of its own, and so has what comes after it.
    await on('radio', 'Preview').click()
    await on('button', 'Play the story').waitFor()
    await on('radio', 'Edit').click()
    await on('button', 'Note here').waitFor()
    await still(page)
    expect(near((await stood(page)).at, c8.at), `back from the preview it stands at ${(await stood(page)).clock}`)
    await on('button', 'Remove note B').click()
    await page.reload()
    await page.getByLabel('Title').waitFor()
    expect(await places.count() === 1, `loaded again there are ${await places.count()} notes`)
  },
  // Two moments of one corner, each drawn on and with words: two notes. The second drawing took the first one's place, and its words were lost.
  'compare-two-drawings': async (hands) => {
    const { page, on } = hands
    await inC2(hands)
    await atApex(hands)
    await on('button', 'Post comparison').click()
    await page.getByLabel('Title').waitFor()
    await still(page)
    const draw = async (words) => {
      await on('button', 'Draw on the picture').click()
      const g = page.locator('.cmp-glass').first()
      await g.waitFor()
      const b = await g.boundingBox()
      await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.7, { steps: 6 })
      await page.mouse.up()
      await page.getByRole('textbox', { name: 'Say what you see' }).fill(words)
      await page.locator('.cmp').getByRole('button', { name: 'Save', exact: true }).click()
    }
    await draw('Too slow here')
    await until(page, () => /Drawing/.test(document.querySelector('.an-notes').textContent), 'the first drawing is in no note')
    const was = (await stood(page)).clock
    for (let i = 0; i < 6; i++) await on('button', 'One frame back').click()
    await still(page, was)
    await draw('Still on the brake')
    await until(page, () => document.querySelectorAll('.an-notes > li').length === 2, 'the second drawing has no note of its own', null, 5000)
    const words = await page.locator('.an-notes textarea').evaluateAll((all) => all.map((t) => t.value))
    expect(words.join() === 'Still on the brake,Too slow here', `the notes say ${words.join(' | ')}`)
  },
  // A mouse on its way to a button leaves stopped films where they are; it shows a line of its own. A press takes them there.
  'compare-mouse-passes-by': async (hands) => {
    const { page, on } = hands
    await inC2(hands)
    await atApex(hands)
    const is = await stood(page)
    for (const box of ['.cs-chart', '.cs-map-box']) {
      await page.locator(box).scrollIntoViewIfNeeded()
      const b = await page.locator(box).boundingBox()
      await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.4)
      await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.6, { steps: 12 })
      await page.waitForTimeout(300)
      expect(near((await stood(page)).at, is.at), `over ${box} the films went from ${is.clock} to ${(await stood(page)).clock}`)
    }
    // It rests there, and the films are stepped on: the address, and with it all that asks where they stand, is of the films.
    await page.waitForFunction(() => /[?&]at=/.test(location.hash))
    const was = await page.evaluate(() => location.hash)
    const c = await page.locator('.cs-chart').boundingBox()
    await page.mouse.move(c.x + c.width * 0.6, c.y + c.height * 0.5)
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft')
    await page.waitForFunction((h) => location.hash !== h, was, { timeout: 4000 }).catch(() => { throw new Error('stepped under a resting mouse, the address stays where the films were') })
    const b = await page.locator('.cs-chart').boundingBox()
    await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.4)
    await page.waitForTimeout(400)
    expect(!near((await stood(page)).at, is.at), 'a press on the chart moves nothing')
  },
}
