// What a club shows outside, with real clicks on a phone (SRV-98): said before its link is given, looked at as somebody who is not in it, a day of it too, and back; and a club at home on a track that only its
// driver knows, which was there for nobody else. PACER_SERVER=http://localhost:8787 node scripts/online/outside.mjs [folder for pictures]
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), h = (x) => `ow_${x}_${run}`, [pat, finn, far] = await Promise.all(['pat', 'finn', 'far'].map((x) => as(h(x)))), g = await sampleDrive(); await monthOld(pat, finn, far)
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
const share = (w, k, visibility, track) => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask('social/share', { track, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility }) }
const one = await share(pat, 1, 'public', { name: `Outside ${run}` }); await share(finn, 3, 'public', { id: one.track.id }); const yard = await share(pat, 1, 'private', { name: `Yard ${run}` })
const club = await pat.ask('social/makeClub', { name: `Karters ${run}`, about: 'Every Thursday', homeTrackId: one.track.id }), home = await pat.ask('social/makeClub', { name: `Yard club ${run}`, about: '', homeTrackId: yard.track.id }); for (const k of [club, home]) await finn.ask('social/joinClub', k.id)
await pat.ask('more/clubs/tell', club.id, { text: 'Bring gloves on Thursday' })
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), errors = []
const phone = async (who, size = { width: 390, height: 844 }) => { const c = await browser.newContext({ viewport: size, hasTouch: size.width < 500, isMobile: size.width < 500 }); if (who) { const [name, value] = who.cookie().split('='); await c.addCookies([{ name, value, url: BASE }]) } const p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => errors.push(e.message)); return p }
const shot = async (p, n) => { if (shots) { await p.waitForTimeout(600); await p.screenshot({ path: `${shots}/${n}.png` }) } }, seen = (on, text) => on.getByText(text).first().waitFor().then(() => true, () => false)
try {
  const page = await phone(pat), main = page.locator('main.soc'), sheet = page.locator('dialog.k-sheet').last(), bar = page.locator('#as')
  await page.goto(`${BASE}/#/club/${club.id}`); ok('who runs it reads its news there', await seen(main, 'Bring gloves on Thursday'))
  await page.getByRole('button', { name: /^More about/ }).click(); await sheet.getByRole('button', { name: 'Invite a friend' }).click()
  ok('before the link is given it says what they see, and what they do not', await seen(sheet, /the names of all its drivers/) && await seen(sheet, /its news with the dates in it, and who comes/)); await shot(page, 'invite')
  const sees = sheet.getByRole('button', { name: 'See what they see' }); await sees.click(); await bar.waitFor(); await main.getByRole('button', { name: 'Join the club' }).waitFor()
  ok('looked at from there: Join, its result, and no news', await seen(main, h('finn')) && await main.getByText('Bring gloves').count() === 0 && await seen(bar, 'Who is not in the club sees this')); await shot(page, 'as-anybody')
  ok('it says what is not there, and offers no follower', await seen(bar, /Not here: its news, who comes/) && await bar.getByRole('button', { name: 'A follower' }).count() === 0)
  await main.getByRole('button', { name: 'Join the club' }).click(); ok('nothing is done there', await seen(page.locator('body'), /You are only looking/) && await page.locator('dialog.k-sheet[open]').count() === 0)
  for (const [tab, what] of [['Results', /2 drivers/], ['Ranking', h('finn')], ['Drivers', h('finn')], ['Laps', 'Laps of its drivers']]) { await main.getByRole('button', { name: tab, exact: true }).or(main.getByRole('tab', { name: tab, exact: true })).or(main.getByRole('radio', { name: tab, exact: true })).first().click(); ok(`${tab}: there, all of it`, await seen(main, what) && !(await page.waitForTimeout(1500).then(() => main.getByText('only looking at how').count()))); await shot(page, `as-${tab.toLowerCase()}`) }
  await main.getByRole('button', { name: 'Results', exact: true }).or(main.getByRole('tab', { name: 'Results', exact: true })).or(main.getByRole('radio', { name: 'Results', exact: true })).first().click(); await main.locator('.cb-day .bd-go').first().click(); await page.waitForURL(/#\/clubday\//)
  ok('a day of it: laid over each other', await seen(main, h('finn')) && await seen(main, 'Open in Compare') && await main.locator('canvas, svg').first().waitFor().then(() => true, () => false)); await page.waitForTimeout(1500); await shot(page, 'as-day')
  await page.evaluate((x) => { location.hash = `#/u/${x}` }, h('finn')); await page.waitForURL(/#\/u\//); ok('one of its drivers can be pressed, as anybody has them', await seen(main, `@${h('finn')}`) && await main.getByRole('button', { name: 'Follow', exact: true }).first().waitFor().then(() => true, () => false)); await shot(page, 'as-driver')
  await page.reload(); ok('loaded again there one is still only looking', await bar.waitFor({ timeout: 8000 }).then(() => true, () => false) && page.url().includes('#/u/')); await page.goBack(); await page.waitForURL(/#\/clubday\//)
  await page.evaluate(() => { location.hash = '#/activity' }); await page.waitForURL(/#\/clubday\//); ok('no other page is gone to', true)
  await bar.getByRole('button', { name: 'Done' }).click(); await page.waitForURL((u) => !u.search); await main.getByRole('link', { name: 'See it as others do' }).waitFor()
  ok('Done: the same day, and oneself again; it can be looked at from here too', page.url().includes('#/clubday/')); await shot(page, 'day')
  await page.goto(`${BASE}/#/club/${club.id}?tab=results`); await page.getByRole('button', { name: `More about Karters ${run}` }).click(); await shot(page, 'more'); await sheet.getByRole('link', { name: /See it as others do/ }).click(); await bar.waitFor()
  ok('from its menu, at the part one was at', page.url().includes('tab=results') && page.url().includes('as=anybody'))
  await bar.getByRole('button', { name: 'Done' }).click(); await page.waitForURL((u) => !u.search); await page.goto(`${BASE}/#/club/${club.id}`); ok('and its news is there again', await seen(main, 'Bring gloves on Thursday'))

  for (const [n, who] of [['nobody', null], ['who is not in it', far], ['one of its drivers', finn]]) {
    const p = await phone(who), m = p.locator('main.soc'); await p.goto(`${BASE}/#/club/${home.id}`)
    ok(`${n}: a club at home on a track of its driver's alone is there`, await seen(m, `Yard club ${run}`) && await seen(m, '2 drivers') && (await m.getByText(`Yard ${run}`, { exact: true }).count() > 0) === (who === finn), (await m.innerText()).slice(0, 120)); await shot(p, `yard-${n.replaceAll(' ', '-')}`); await p.context().close()
  }
  // Who runs it, is not in it any more and does not know its track changes its words, in the form.
  const mill = await share(finn, 5, 'public', { name: `Mill ${run}` }), third = await pat.ask('social/makeClub', { name: `Mill club ${run}`, about: 'Old', homeTrackId: mill.track.id }); await finn.ask('social/joinClub', third.id); await pat.ask('social/joinClub', third.id, false); await finn.ask('social/setVisibility', mill.id, 'private')
  await page.goto(`${BASE}/#/club/${third.id}`); await page.getByRole('button', { name: `More about Mill club ${run}` }).click(); await sheet.getByRole('button', { name: 'Edit' }).click(); await page.getByLabel('What it is about').fill('New words'); await page.getByRole('button', { name: 'Save' }).click(); await seen(main, 'New words')
  const after = await finn.ask('social/club', third.id); ok('its words are new, and its home is where it was', after.about === 'New words' && after.homeTrack?.name === `Mill ${run}`, JSON.stringify(after.homeTrack))
  const wide = await phone(pat, { width: 1440, height: 900 }); await wide.goto(`${BASE}/?as=anybody&club=1&of=${encodeURIComponent(club.id)}#/club/${club.id}`); await wide.locator('#as').waitFor(); await seen(wide.locator('main.soc'), h('finn')); await shot(wide, 'wide'); ok('on a computer the bar and the page stand beside each other', await wide.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  ok('no error on the page', !errors.length, errors.join(' | '))
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
