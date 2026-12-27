// Two tabs of one person (SRV-85): what is done in one, by real clicks, the other goes by with its very next page, though it asks who it is only when that is another.
//   PACER_SERVER=http://localhost:8787 npx tsx scripts/online/tabs.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const errors = [], address = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`
const enter = (ctx, handle) => ctx.request.post(`${BASE}/api/more/account/local`, { headers: { Origin: BASE, 'Content-Type': 'application/json' }, data: { 0: handle } })
const person = async (handle) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, extraHTTPHeaders: { 'CF-Connecting-IP': address() } }); await enter(ctx, handle); return ctx }
async function tab(ctx, name) {
  const page = await ctx.newPage(), known = []
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.stack}`.split('\n').slice(0, 3).join(' ')))
  page.on('response', async (r) => { if (r.status() >= 500) errors.push(`${name} ${r.status()} ${r.url()}`); if (r.url().endsWith('/circle/known')) known.push((await r.json().catch(() => ({}))).value) })
  await page.goto(BASE)
  await page.getByRole('main').waitFor()
  return { page, known, go: (h) => page.evaluate((x) => { location.hash = x }, h) }
}
try {
  const other = `tabs_b_${salt}`
  await (await person(other)).close()
  const ctx = await person(`tabs_a_${salt}`), one = await tab(ctx, 'one'), two = await tab(ctx, 'two'), b = (await (await ctx.request.post(`${BASE}/api/social/user`, { headers: { Origin: BASE, 'Content-Type': 'application/json' }, data: { 0: other } })).json()).value.user
  // Whom the second tab offers to write to is out of whom the reader knows.
  const offers = async () => {
    await two.go('#/messages')
    await two.page.getByRole('button', { name: 'New message' }).first().click()
    const sheet = two.page.getByRole('dialog').filter({ hasText: 'New message' }), rows = sheet.getByRole('group', { name: 'Drivers' })
    await rows.locator('.k-skel, .k-skeleton').first().waitFor({ state: 'detached' })
    const seen = await rows.getByRole('button').or(rows.getByText('Nobody by that name.')).first().waitFor().then(() => rows.textContent())
    await two.page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await two.go('#/tracks')
    return seen.includes(`@${other}`)
  }
  /** What the second tab was told of the reader since. */
  const says = async (f) => { for (let i = 0; i < 40; i++) { if (two.known.some((k) => k && f(k))) return true; await two.page.waitForTimeout(50) } return false }
  // Looked at before, so that there is something old to go by.
  ok('somebody not followed is not offered', !(await offers()))
  // An answer stands for 20 s until the line to the server is open (online/reader.ts), and a slow machine may take as long for one look: then it is right to ask.
  let quiet = false
  for (let i = 0; i < 3 && !quiet; i++) { const n = two.known.length; await offers(); quiet = two.known.length === n }
  ok('nothing changed: the second tab does not ask who it is again', quiet)
  const does = async (f) => { two.known.length = 0; await f(); await two.page.waitForTimeout(300) }
  const moderate = async (name) => {
    await one.page.getByRole('button', { name: `More about ${b.name}` }).click()
    await one.page.getByRole('button', { name: /Mute, block or report/ }).click()
    await one.page.getByRole('dialog').getByRole('button', { name }).click()
  }
  await one.go(`#/u/${other}`)
  const follow = one.page.getByRole('main').getByRole('button', { name: 'Follow', exact: true })
  await does(async () => { await follow.click(); await one.page.getByRole('main').getByRole('button', { name: 'Following', exact: true }).waitFor() })
  ok('Follow: offered in the second tab at once', await offers())
  if (shots) await two.page.screenshot({ path: `${shots}/tabs-followed.png` })
  await does(async () => { await moderate(new RegExp(`^Mute`)); await one.page.getByRole('dialog').getByText(/is muted/).waitFor() })
  await offers()
  ok('Mute: the second tab knows it', await says((k) => k.muted.includes(b.id)))
  await one.page.keyboard.press('Escape')
  await one.page.reload()
  await does(async () => { await moderate(/^Block/); await one.page.getByRole('dialog').getByRole('button', { name: /for sure/ }).click(); await one.page.getByRole('dialog').getByText(/is blocked/).waitFor() })
  ok('Block: offered no more', !(await offers()))
  ok('and the second tab knows whom', await says((k) => k.blocked.includes(b.id)))
  await one.go('#/me')
  await one.page.keyboard.press('Escape')
  await does(async () => {
    await one.page.getByRole('button', { name: 'Edit profile' }).click()
    const form = one.page.getByRole('dialog')
    await form.getByLabel('Name', { exact: true }).fill(`Tabs ${salt}`)
    await form.getByRole('button', { name: 'Save', exact: true }).click()
    await form.waitFor({ state: 'detached' })
  })
  await offers()
  ok('Save: another name is there too', await says((k) => k.me?.name === `Tabs ${salt}`))
} catch (e) { ok(String(e).split('\n').slice(0, 3).join(' '), false) }
ok(`no error in the pages ${errors.join('; ')}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
