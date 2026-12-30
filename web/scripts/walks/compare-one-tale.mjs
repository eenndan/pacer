// One comparison, one tale (SRV-104.37). Four hands had been at Compare within a day: of one corner the page said 0.54 s, the button under it 0.31, "0.31 + 0.23" stood over "0.306 + 0.236", and what was sent named another corner. So each
// figure of a pair is read where it stands and held against the list, the list against the two lap times. Loaded by ../smoke.mjs, which says how to run them.
import { expect, PHONE, until } from '../smoke-kit.mjs'

const flat = (t) => t.replace(/\s+/g, ' ').trim(), ms = (t) => Math.round(1000 * Number(t.replace('−', '-'))), clock = (t) => { const [m, s] = t.split(':'); return Math.round(60000 * m + 1000 * s) }
/** `said`: hundredths; `is`: ms. */
const same = (said, is) => Math.abs(1000 * said - Math.abs(is)) <= 5.01

async function tale({ page, go, on, step }, as, pair) {
  const main = page.locator('main'), open = async (more = '') => { await page.goto('about:blank'); await go(`?social-as=${as}#/compare/${pair}${more}`); await page.locator('.cs-loss li').first().waitFor() }
  const sheet = page.locator('dialog[open]'), shut = async () => { await page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' }) }
  step(`${pair}: the list, and the two lap times`)
  await open()
  const film = page.locator('.cs-most')
  await film.waitFor()
  const rows = await page.locator('.cs-loss ol:not(li ol) > li > .cs-row').evaluateAll((all) => all.map((e) => ({ name: e.querySelector('.what b').textContent.replace(' – ', ' to '), ms: e.querySelector('.ls-ms').textContent, text: e.innerText })))
  for (const r of rows) { r.ms = ms(/[+−]\d\.\d{3}/.exec(r.ms)[0]); r.two = /(\d\.\d{3}) ([+−]) (\d\.\d{3}) s/.exec(r.text) }
  const all = flat(await main.innerText()), [one, two] = [...all.matchAll(/\d:\d\d\.\d{3}/g)].map(([t]) => clock(t)), gap = two - one, rest = /too close to tell: ([+−]?\d\.\d{3}) s/.exec(all), sum = rows.reduce((s, r) => s + r.ms, rest ? ms(rest[1]) : 0)
  expect(rows.length && Math.abs(sum - gap) <= 1, `the list comes to ${sum} ms, the lap times are ${gap} apart`)
  for (const r of rows) if (r.two) expect(Math.abs(ms(r.two[1]) + (r.two[2] === '−' ? -1 : 1) * ms(r.two[3]) - Math.abs(r.ms)) <= 1, `${r.name}: ${r.two[0]} are not ${r.ms} ms`)
  expect(all.includes(`${(Math.abs(gap) / 1000).toFixed(3)} s quicker`), `nothing over the list says ${gap} ms`)

  step(`${pair}: what stands round it`)
  /** Whatever part is named with a figure, it is one of the list's rows, and the figure is that row's. */
  const holds = (where, said) => {
    const t = flat(said), found = rows.filter((r) => t.includes(r.name) && !rows.some((x) => x !== r && x.name.length > r.name.length && x.name.includes(r.name) && t.includes(x.name))), figures = [...t.matchAll(/(\d\.\d\d) s\b/g)].map((m) => Number(m[1]))
    expect(found.length, `${where} names no row of the list: "${t}"`)
    expect(figures.some((v) => found.some((r) => same(v, r.ms))), `${where} has another figure than the list (${found.map((r) => `${r.name} ${r.ms} ms`)}): "${t}"`)
    return found
  }
  // On a phone it says what to do there, by the corner alone: the figure is that of its row, and says that it is lost (SRV-104.52).
  const line = flat(await film.innerText()), does = /^(?:In|Out of) (C\d+): .* 0\.\d\d s lost$/.exec(line)?.[1], [top] = holds('the line over the films', does ? line.replace(does, rows.find((r) => r.name.split(' ')[0] === does)?.name ?? does) : line)
  expect(!/and out of it/.test(all), 'a corner with its way out has a second name')

  step(`${pair}: the clocks, while the films run and where they stand`)
  const apart = (texts, gap_, where) => { const [p, q] = texts.map(clock); expect(Math.abs(Math.abs(p - q) - ms(gap_)) <= 1 /* each is rounded by itself, the gap as the desktop has it */, `${where}: ${texts.join(' and ')} are not ${gap_} s apart`) }
  await until(page, () => { const t = document.querySelector('.cmp-stage video').currentTime; return t > 1.5 }, 'the films do not play')
  /** Thirty pictures of films that run: what stands over them is of one place. */
  const ran = await page.evaluate(() => new Promise((ok) => { const seen = [], look = () => { seen.push([...[...document.querySelectorAll('.cmp-chip .now')].map((e) => e.textContent), /(\d\.\d{3}) s/.exec(document.querySelector('.cmp-stage').textContent)?.[1]]); if (seen.length < 30) requestAnimationFrame(look); else ok(seen) }; look() }))
  for (const [p, q, by] of ran) apart([p, q], by, 'over films that run')
  await on('button', 'Pause').first().click()
  await until(page, () => [...document.querySelectorAll('.cmp-stage video')].every((v) => v.paused && !v.seeking), 'the films play on')
  await until(page, () => { const t = document.querySelector('.cmp-stage').innerText, was = window.__t; window.__t = t; return t === was }, 'what stands over the films changes on')
  const clocks = await page.locator('.cmp-chip .now').allTextContents()
  apart(clocks, /(\d\.\d{3}) s/.exec(flat(await page.locator('.cmp-stage').innerText()))[1], 'over the films')

  step(`${pair}: what is sent, and what is asked`)
  await on('button', 'Send').first().click()
  const card = sheet.locator('.cc')
  await card.getByText(/ s in | s from C| on the way from /).waitFor()
  holds('the card that is sent', (await card.innerText()).replace(/was \d\.\d{3} s/, ''))
  await shut()

  step(`${pair}: at a corner`)
  const c = /C\d+/.exec(top.name)[0], alone = !/^C\d+ to /.test(top.name)
  await open(`?p=${c.toLowerCase()}`)
  const pill = /(\d\.\d{3}) s/.exec(flat(await page.locator('.cmp-stage').innerText())), own = pill && ms(pill[1])
  if (alone && top.two) expect(own === ms(top.two[1]), `${c} by itself is ${own} ms over the films and ${top.two[1]} s in the list`)
  await on('button', 'Send').first().click()
  await card.getByText(new RegExp(`${c}\\b`)).first().waitFor()
  const sent = flat(await card.innerText()).replace(/was \d\.\d{3} s/, '')
  expect(new RegExp(`(in ${c} alone|${c}: level)`).test(sent) && (/level/.test(sent) || same(Number(/(\d\.\d\d) s in/.exec(sent)[1]), own)), `${c} was sent, ${own} ms, and its card says "${sent}"`)
  await shut()
  step(`${pair}: what is asked about it, and the way there from another corner`)
  if (!/^pebble/.test(as)) {   // who is ahead there has nobody to ask
    await on('button', 'Ask for a review').first().click()
    await card.getByText(new RegExp(`${c} alone|${c}: level`)).waitFor()
    const asked = flat(await card.innerText())
    expect(/: level/.test(asked) ? /: level/.test(sent) : same(Number(/(\d\.\d\d) s in/.exec(asked)[1]), own), `asked about ${c}, ${own} ms, the card says "${asked}"`)
    await shut()
  }
  const to = main.locator('.ti').getByRole('button', { name: /^Go to C\d/ })
  let ways = 0
  for (const other of ['c1', 'c2', 'c3', 'c4']) {
    await page.evaluate((h) => { location.hash = h }, `#/compare/${pair}?p=${other}`)
    await main.locator('.ti h2').getByText(new RegExp(`${other}$`, 'i')).waitFor()
    if (!(await to.count())) continue
    ways++
    const [there] = holds(`the button at ${other}`, await to.innerText())
    if (ways > 1) continue
    await to.click()
    if (!there.two) continue
    await page.locator('.cmp-stage').getByText(/quicker in C\d/).first().waitFor({ state: 'attached' })
    const badge = flat(await page.locator('.cmp-stage').innerText())
    expect([...badge.matchAll(/(\d\.\d{3}) s (?:[A-Z][\w. ]+ )?quicker (in [^|]*?way out|here)/g)].every((m) => ms(m[1]) === Math.abs(there.ms) && m[2] !== 'here'), `${there.name} plays, ${there.ms} ms, and over the films stands "${badge}"`)
  }
  return `${rows.length} rows, ${gap} ms, ${ways} ways there`
}

/** One's own lap behind, by a corner with its way out; by several together; the same two the other way round; and one ahead. */
const PAIRS = [['tuck_n_roll', 's141/s23'], ['marshal_mallow', 's16/s121'], ['tuck_n_roll', 's23/s141'], ['pebble_pike', 's181/s41']]
export default Object.fromEntries([['compare-one-tale'], ['compare-one-tale-phone', PHONE]].map(([name, as]) => [name, { as, walk: async (w) => { const said = []; for (const [who, pair] of PAIRS) said.push(await tale(w, who, pair)); return said.join('; ') } }]))
