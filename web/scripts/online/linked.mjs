// A lap opened from a link answers a press before all of it is there (SRV-99), counted and not timed: PACER_SERVER=http://localhost:8787 node scripts/online/linked.mjs [folder for pictures]
// What is held back here is held for good until it is let go, so a slow machine says the same as a quick one. On a phone of five years ago Like, Compare and Send came 1.3 to 3 s after the lap could be read.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2]
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(BASE).hostname}`] }), errors = []
async function visitor(viewport, hold) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await ctx.newPage(), asked = []
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(String(e.message)))
  const ask = async (path, ...a) => (await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(a.map((v, i) => [i, v])) })).json()).value
  await ask('more/account/local', `linked_${Math.random().toString(36).slice(2, 9)}`)
  let free; const held = new Promise((yes) => { free = yes })
  await page.route('**/*', async (r) => { const q = r.request(), what = `${new URL(q.url()).pathname} ${q.postData() ?? ''}`; asked.push(what); if (hold.is(what)) { hold.n = (hold.n ?? 0) + 1; await held } await r.continue().catch(() => {}) })
  return { page, ask, asked, free }
}
try {
  // Somebody else's lap that is not the record of its class: that one is asked for last.
  const who = await visitor({ width: 390, height: 844 }, { is: () => false })
  let id, record
  for (let n = 1; !id && n < 80; n++) { const l = await who.ask('social/post', `s${n}`), best = l && (await who.ask('social/recordBook', l.track.id))?.[0]?.classes.find((c) => c.vehicleClass === l.vehicleClass)?.lap; if (best && best.id !== l.id) { id = l.id; record = best.id } }
  await who.page.context().close()
  for (const [name, viewport] of [['a phone', { width: 390, height: 844 }], ['a desk', { width: 1440, height: 900 }]]) {
    const hold = { is: (q) => q.startsWith('/api/social/post ') && q.includes(`"${record}"`) }, v = await visitor(viewport, hold), main = v.page.getByRole('main'), like = main.getByRole('button', { name: /^Like, / })
    await v.page.goto(`${BASE}/#/lap/${id}`)
    await like.waitFor()
    for (let i = 0; i < 200 && !hold.n; i++) await v.page.waitForTimeout(50)
    const dialog = v.page.getByRole('dialog'), shut = async () => { await v.page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' }) }, follow = main.getByRole('button', { name: /^Follow / })
    ok(`${name}: the row is there while the record's lap is still on its way`, hold.n === 1 && !(await follow.count()))
    const [liked] = await Promise.all([v.page.waitForResponse((r) => r.url().endsWith('/api/social/like')), like.click()])
    ok('...and Like is answered, and kept', liked.ok() && await like.getAttribute('aria-pressed') === 'true' && (await v.ask('social/post', id)).likedByMe === true)
    ok('...and Compare leads on', /^#\/compare\//.test(await main.locator('.lp-go').first().getAttribute('href') ?? ''))
    if (viewport.width < 768) {
      await main.locator('.lp-acts').getByRole('button', { name: /comment/ }).click(); await dialog.locator('textarea').first().waitFor(); await shut()
      ok('...and one can write a comment', true)
      const react = main.getByRole('button', { name: 'React', exact: true }); await react.click()
      ok('...and React has its faces', await main.locator('#lp-react button').first().isVisible()); await react.click()
      await main.getByRole('button', { name: 'More', exact: true }).first().click(); await dialog.getByText('Mute, block or report').waitFor(); await shut()
      ok('...and More its sheet', true)
    } else { await main.locator('.lp-acts').getByRole('button', { name: /comment/ }).click(); ok('...and one can write a comment', await v.page.locator('textarea:visible').count() > 0) }
    await v.page.evaluate(() => { document.querySelector('.ls').kept = document.querySelector('.lp-acts').kept = true })
    if (shots) await v.page.screenshot({ path: `${shots}/${name.slice(2)}-early.png` })
    v.free(); await follow.waitFor()
    ok('the rest comes, and picture and row are the same ones: no film begins anew, and nothing opens by itself', await v.page.evaluate(() => !!document.querySelector('.ls').kept && !!document.querySelector('.lp-acts').kept) && await like.getAttribute('aria-pressed') === 'true' && !(await dialog.count()))
    if (shots) { await v.page.waitForTimeout(1500); await v.page.screenshot({ path: `${shots}/${name.slice(2)}-whole.png` }) }
    await v.page.context().close()
  }
  const hold = { is: (q) => /\/assets\/SocialApp-[\w-]+\.js/.test(q) }, v = await visitor({ width: 390, height: 844 }, hold), has = (re) => v.asked.filter((q) => re.test(q)).length
  await v.page.goto(`${BASE}/#/lap/${id}`)
  for (let i = 0; i < 100 && !(has(/\/LapPage-[\w-]+\.js/) && has(/^\/api\/social\/post /)); i++) await v.page.waitForTimeout(100)
  ok('its page and the lap are asked for beside the app, not after it', hold.n >= 1 && has(/\/LapPage-[\w-]+\.js/) >= 1 && has(/^\/api\/social\/post /) === 1)
  v.free(); await v.page.getByRole('main').getByRole('button', { name: /^Like, / }).waitFor()
  ok('and once', has(new RegExp(`^/api/social/post .*"${id}"`)) === 1)
  const none = await visitor({ width: 390, height: 844 }, { is: () => false }), only = none.page.getByRole('main')
  await none.page.route('**/api/social/post', (r) => (r.request().postData().includes(`"${record}"`) ? r.fulfill({ json: { error: { code: 'not-found', message: "That lap isn't here any more." } } }) : r.fallback()))
  await none.page.goto(`${BASE}/#/lap/${id}`); await only.getByRole('button', { name: /^Follow / }).waitFor()
  ok('and where the record was deleted meanwhile, the lap is there all the same', await only.getByRole('button', { name: /^Like, / }).isVisible() && !(await only.getByRole('alert').count()))
} catch (e) { bad++; console.log(`FAIL ${e.message.split('\n').slice(0, 6).join(' | ')}`) }
if (errors.length) { bad++; console.log(`FAIL errors: ${errors.join('\n')}`) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
