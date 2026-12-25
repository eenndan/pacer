// A day of three people in three browsers on one server, with real clicks (SRV-46): PACER_SERVER=http://localhost:8787 node scripts/online/day.mjs [folder for pictures]
// Ann finds that Ben was at the track too, makes it a day, asks him, and sends Cem the link; each says yes for themselves. Their laps are the sample's own, laid into this machine's store.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result[0].results.rows }
const host = new URL(BASE).hostname, browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${host}`, '--autoplay-policy=no-user-gesture-required'] }), errors = []
async function person(name, viewport) {
  const ctx = await browser.newContext({ viewport, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } }), page = await ctx.newPage(), handle = `day_${name}_${salt}`
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${String(e.stack).split('\n').slice(0, 4).join(' ')}`))
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`) })
  await page.goto(BASE)
  const ask = (path, ...args) => page.evaluate(async ([p, a]) => (await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json()), [path, args])
  await ask('more/account/local', handle)
  const me = (await ask('social/me')).value
  await page.reload()
  return { page, ctx, ask, me, handle, main: page.getByRole('main'), go: (h) => page.evaluate((x) => { location.hash = x }, h), button: (n) => page.getByRole('button', { name: n }).first(), shot: async (n) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${n}-${name}.png`, fullPage: true }) } } }
}
/** A sample lap once more, as this person's own of a moment ago: its line, its figures and its film's still. */
const copy = async (p, from, vis = 'public') => {
  const id = `day-${salt}-${p.handle}`, cols = (await db("SELECT name FROM pragma_table_info('laps')")).map((r) => r[0]), now = Date.now() - 60_000
  const put = { id: `'${id}'`, author_id: `'${p.me.id}'`, created_at: now, open_at: vis === 'public' ? now : 'NULL', visibility: `'${vis}'`, caption: "''", mentions: 'NULL', likes: 0, comments: 0, saves: 0, session: 'NULL' }
  await db(`INSERT INTO laps (${cols.join()}) SELECT ${cols.map((c) => put[c] ?? c).join()} FROM laps WHERE id = '${from}'`)
  await db(`INSERT INTO lap_data (lap_id, trace) SELECT '${id}', trace FROM lap_data WHERE lap_id = '${from}'`)
  return id
}
let step = ''
const now = (s) => { step = s; console.log(`     ${s}`) }
try {
  const [ann, ben, cem] = [await person('ann', { width: 1440, height: 900 }), await person('ben', { width: 390, height: 844 }), await person('cem', { width: 390, height: 844 })]
  const board = await db("SELECT l.track_id, l.vehicle_class, group_concat(l.id) FROM laps l JOIN users u ON u.id = l.author_id WHERE u.sample = 1 AND l.visibility = 'public' AND l.conditions = 'Dry' GROUP BY 1, 2 HAVING COUNT(DISTINCT l.author_id) > 3 ORDER BY 1, 2 LIMIT 1"), [one, two, three] = (await db(`SELECT id FROM laps WHERE id IN ('${board[0][2].split(',').join("','")}') GROUP BY author_id ORDER BY MIN(lap_time_s)`)).map((r) => r[0])
  const laps = [await copy(ann, two), await copy(ben, one), await copy(cem, three)]
  await db(`INSERT INTO ties (kind, by_id, to_id, at) VALUES ('follow', '${ann.me.id}', '${ben.me.id}', 1), ('follow', '${ben.me.id}', '${ann.me.id}', 1)`)

  now('Ann finds that Ben was there too')
  await ann.go('#/days')
  await ann.page.getByText('Were these together?').waitFor()
  await ann.shot('1-found')
  await ann.page.locator('.dy-card a', { hasText: 'Day_ben' }).or(ann.page.locator('.dy-card a').first()).first().click()
  await ann.button('Make it a day').waitFor()
  ok('found: both laps, and Ben knows nothing', (await ann.page.locator('.dy-bests li').count()) === 2 && !(await ben.ask('social/activity', null)).value.items.some((i) => i.kind === 'day'))
  await ann.button('Make it a day').click()
  await ann.page.waitForURL(/#\/day\/dy-/)
  await ann.button('Who was there too?').waitFor()
  ok('made: only Ann is in it', (await ann.page.locator('.dy-bests li').count()) === 1)
  await ann.shot('2-alone')

  now('she asks Ben, and makes a link for Cem')
  await ann.ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  await ann.button('Who was there too?').click()
  await ann.shot('3-ask')
  await ann.button('Copy a link').click()
  await ann.page.getByRole('textbox', { name: 'The link' }).waitFor()
  const link = await ann.page.getByRole('textbox', { name: 'The link' }).inputValue()
  await ann.page.locator('.dy-ask').getByRole('button', { name: 'Ask', exact: true }).click()
  await ann.page.getByText('Asked, no answer yet').waitFor()

  now('Ben hears of it, and says yes')
  await ben.go('#/activity')
  await ben.page.getByText('Were you there too?').first().waitFor()
  await ben.shot('4-activity')
  await ben.page.getByRole('link', { name: 'Answer' }).first().click()
  await ben.button('I was there').waitFor()
  await ben.shot('5-asked')
  await ben.button('I was there').click()
  await ben.page.locator('.dy-learn').waitFor()
  await ben.shot('6-in')
  await ann.page.locator('.dy-bests li').nth(1).waitFor()
  ok('Ann\'s open page has him by itself', (await ann.page.locator('.dy-bests li').count()) === 2)

  now('Cem opens the link')
  await cem.page.goto(link)
  await cem.page.reload()
  await cem.button('I was there').waitFor()
  await cem.shot('7-link')
  await cem.button('I was there').click()
  await cem.page.locator('.dy-bests li').nth(2).waitFor()
  ok('the secret is gone from the address once he is in', !cem.page.url().includes('k='))
  await cem.page.getByRole('textbox', { name: 'Say something' }).fill(`Same again on Sunday? ${salt}`)
  await cem.button('Send').click()
  await ann.page.getByText(`Same again on Sunday? ${salt}`).waitFor()
  ok('what he says is on Ann\'s page at once', true)

  now('three laps: the corners, the film, the lesson, the picture')
  await ann.page.locator('.dy-kings li').first().waitFor()
  await ann.shot('8-three')
  const gain = await ann.page.locator('.dy-learn li').first().innerText()
  ok(`one could learn from another: ${gain.replace(/\s+/g, ' ')}`, /gains 0\.\d\d s on you in C\d+/.test(gain.replace(/\s+/g, ' ')))
  await ann.page.locator('.dy-four').click()
  await ann.page.locator('.cs-stage').waitFor()
  await ann.page.waitForTimeout(4000)
  await ann.shot('9-film')
  await ann.button('Picture').click()
  await ann.page.locator('.du-pic canvas').waitFor()
  await ann.shot('10-picture')
  await ann.page.keyboard.press('Escape')
  await ann.page.locator('.dy-learn li a').first().click()
  await ann.page.waitForURL(/#\/learn\//)
  await ann.page.getByRole('main').getByText(/C\d/).first().waitFor()
  await ann.shot('11-learn')

  now('Ben closes his lap, and leaves')
  await ben.ask('social/setVisibility', laps[1], 'private')
  await cem.page.waitForFunction(() => document.querySelectorAll('.dy-bests li').length === 2, null, { timeout: 30_000 }).then(() => ok('closed: gone from Cem\'s open page by itself', true), () => ok('closed: gone from Cem\'s open page by itself', false))
  await cem.page.reload()
  await cem.page.locator('.dy-bests li').first().waitFor()
  ok('closed: out of the day for Cem', (await cem.page.locator('.dy-bests li').count()) === 2)
  await ben.button('Leave this day').click()
  await ben.button('Leave, with your laps and words?').click()
  await ben.page.waitForURL(/#\/days$/)
  await cem.page.waitForTimeout(1500)
  ok('left: nobody finds him there', !(await cem.ask('community/days/day', new URL(link).hash.split('/')[2].split('?')[0])).value.people.some((u) => u.id === ben.me.id))
} catch (e) { ok(`${step}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false); if (shots) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shots}/failed-${i}.png` }) }
await db(`DELETE FROM users WHERE handle LIKE 'day_%_${salt}'`)
ok(`no error in any page${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
