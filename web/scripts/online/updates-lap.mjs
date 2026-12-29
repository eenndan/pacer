// Somebody is in the middle of putting a lap in as the server is stopped for an update (SRV-102): node scripts/online/updates-lap.mjs <the commit that ran before> [--keep]
// Four drivers with the older app open and a recording in it: one has the sheet open and half filled in; one has posted, and the film is being cut; one posts while nobody answers, and waits; and one does so and closes the page. Afterwards three of them load the page anew, twice.
// Then `npm run update`, and the newer server at the same address. Each lap has to be there once, with its words and its film, or say how to make it. By hand, as updates.mjs.
import { chromium } from 'playwright'
import { oldServer, until, wait } from './oldserver.mjs'

const commit = process.argv[2], salt = Math.random().toString(36).slice(2, 6)
if (!commit) { console.error('node scripts/online/updates-lap.mjs <commit> [--keep]'); process.exit(1) }
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`) }
const { BASE, start, stop, npm, films, pull, end, log } = await oldServer(commit)
// Without 3D: a film is cut by the processor here, and the sample's own would be drawn beside it.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu', '--disable-software-rasterizer', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] }), errors = []
try {
  await start()
  const files = films('films')
  const person = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.8.${name.length}.${name.charCodeAt(0)}` } }), p = { name, handle: `${name}_${salt}`, ctx, words: `${name}'s lap, ${salt}` }
    p.fresh = async () => { p.page = await ctx.newPage(); p.page.setDefaultTimeout(30_000); p.main = p.page.getByRole('main'); p.page.on('pageerror', (e) => errors.push(`${name}: ${e.stack.split('\n').slice(0, 3).join(' ')}`)); await p.page.goto(BASE) }
    p.ask = (path, ...a) => p.page.evaluate(async ([path, a]) => { const r = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json(); if (r.error) throw new Error(`${path}: ${r.error.code}`); return r.value }, [path, a])
    p.button = (n) => p.page.getByRole('button', { name: n, exact: true }).filter({ visible: true }).first()
    p.laps = async () => ((await p.ask('social/userLaps', p.handle)).items ?? [])   // all there are: the account is new, and a second one without its words would be a second one
    await p.fresh(); await p.ask('more/account/local', p.handle); await p.page.reload()
    await p.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90_000 })
    await p.page.evaluate(() => { location.hash = '#/analyse' }); await p.page.locator('input[type=file]').first().setInputFiles(files)
    await p.button('Open analysis').click({ timeout: 90_000 }); await p.main.getByRole('button', { name: 'Share', exact: true }).click()
    await p.page.getByRole('menuitem', { name: /^Post lap/ }).click(); await p.page.getByRole('combobox', { name: 'Caption' }).fill(p.words)
    await p.button('Next').or(p.button('Post')).waitFor()
    return p
  }
  const post = async (p) => { await p.button('Next').or(p.button('Post')).click(); const f = p.page.locator('dialog[open]').last().getByLabel("Track's name"); if (await f.waitFor({ timeout: 4000 }).then(() => true, () => false)) { await f.fill(`Kerb ${p.name} ${salt}`); await p.page.keyboard.press('Enter') } }
  const says = async (p) => (await p.page.locator('body').innerText()).replace(/\s+/g, ' ')
  const cat = await person('cat'), dan = await person('dan'), eve = await person('eve'), fay = await person('fay')

  await post(eve)
  ok('Eve has posted, and her film is being cut', await until(async () => (await eve.laps()).length === 1, 40_000))
  const cutting = (await eve.ask('social/post', (await eve.laps())[0].id)).media
  await stop()
  ok('  it is not there yet as the server stops, and then nobody answers', cutting?.state === 'preparing' && await fetch(BASE).then(() => false, () => true), cutting)
  await post(dan); await post(fay); await wait(3000)   // nothing is to come: nobody answers
  console.log(`     Dan's page meanwhile: ${/[^.!]*(not sent|answer|sent yet|waiting)[^.!]*[.!]/i.exec(await says(dan))?.[0]?.slice(-200) ?? 'says nothing of it'}`)
  await fay.page.close()
  pull(); ok('`npm run update`', npm() === 0)
  await start()

  const once = async (p, how) => { ok(`${how}: the lap is there, once`, await until(async () => (await p.laps()).length === 1, 120_000), await p.laps().then((l) => l.length, String)); await wait(1500); ok(`${how}: and stays the only one`, (await p.laps()).length === 1 && (await p.laps())[0].caption === p.words) }   // nothing is to come: a second one
  const film = async (p, how) => ok(`${how}: with its film`, await until(async () => { const m = (await p.ask('social/post', (await p.laps())[0].id)).media; return m?.state === 'ready' && !!m.video && await p.page.evaluate(async (u) => (await fetch(u)).ok, m.video.url) }, 240_000), await p.laps().then((l) => p.ask('social/post', l[0].id)).then((l) => ({ ...l.media, video: l.media?.video?.url }), String))
  await once(eve, 'posted before, its film cut while nobody answered'); await film(eve, '  Eve')
  console.log(`     Dan's lap ${(await dan.laps()).length ? 'got there by itself, as the server came back' : 'is not there yet'}`)
  // After its last try the page says so, and has every word still. Pressed again, it is the same lap (its key), whether the first was heard or not.
  if (!(await dan.laps()).length) {
    ok('Dan\'s page says that nobody answered, and his words stand there', await until(async () => /doesn't answer/.test(await says(dan)), 120_000) && await dan.page.getByRole('combobox', { name: 'Caption' }).inputValue() === dan.words, (await says(dan)).slice(-260))
    await post(dan)
  }
  await once(dan, 'posted while nobody answered, the page left open, and pressed again'); await film(dan, '  Dan')
  ok('the half filled sheet stands there as it was', await cat.page.getByRole('combobox', { name: 'Caption' }).inputValue() === cat.words)
  await post(cat); await once(cat, 'posted from the old page after the update'); await film(cat, '  Cat')
  await fay.fresh(); await once(fay, 'posted while nobody answered, the page closed, and opened again')
  const m = (await fay.laps())[0]?.media
  ok('  Fay\'s says that its film was not finished, and why', m?.state === 'failed' && /closed/.test(m.line ?? ''), m ?? 'none')
  // Loaded anew while the film is on its way is midway.mjs's; here it is the version that changes under it.
  for (const p of [cat, dan, eve, fay]) { await p.page.reload(); await p.main.waitFor(); await wait(12_000); await p.page.reload(); await p.main.waitFor(); await once(p, `${p.name}, with the new app`); if (p !== fay) await film(p, `  ${p.name}`) }   // nothing is to come: the new version takes over by itself
  ok('no error in any page', !errors.length, errors.slice(0, 6).join('\n     '))
} catch (e) { bad++; console.log(`FAIL ${e.stack}\n${log().slice(-1500)}`) } finally { await browser.close().catch(() => {}); await end() }
console.log(bad ? `\n${bad} not as it should be` : '\nall as it should be')
process.exit(bad ? 1 : 0)
