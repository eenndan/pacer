// Reports, walked in the online build (SRV-98): a problem told without an account, a message, a story and a comparison reported where they are, staff who decide with a reason, the log, and an objection of somebody shut
// out: PACER_SERVER=http://127.0.0.1:8787 [PACER_STATE=...] node scripts/online/notices.mjs [folder for pictures]
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { as, sampleDrive } from '../../../server/scripts/client.mjs'
import { stateOf } from '../../../server/scripts/state.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], run = Date.now().toString(36).slice(-5), h = (x) => `nw_${x}_${run}`
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const [eve, bob, boss] = await Promise.all(['eve', 'bob', 'boss'].map((x) => as(h(x))))
spawnSync(process.execPath, [fileURLToPath(new URL('../../../server/scripts/staff.mjs', import.meta.url)), h('boss'), '--state', stateOf(BASE)])
for (const [w, n] of [[eve, 'Eve Marsh'], [bob, 'Bob Ode'], [boss, 'Kim Staff']]) await w.ask('social/updateMe', { handle: (await w.ask('social/me')).handle, name: n })
const mail = `${h('eve')}@example.test`, six = async () => /\d{6}/.exec((await eve.ask('more/account/outbox', mail)).find((m) => /^\d{6} /.test(m.subject)).subject)[0], of = await eve.ask('more/account/sendCode', mail, 'email')
await eve.ask('more/account/enterCode', mail, await six(), 'email', of)
const given = await sampleDrive(), share = (w) => w.ask('social/share', { track: { name: `Walk ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'First time out', visibility: 'public' }), his = await share(eve), hers = await share(bob)
await bob.ask('social/setPrivacy', { messages: 'everyone' }); await bob.ask('social/follow', h('eve'))
const t = await eve.ask('community/messages/startThread', [h('bob')]); await eve.ask('community/messages/send', t.id, { text: 'You drive like my grandmother' }); await bob.ask('community/messages/answerRequest', t.id, true)
await eve.ask('community/stories/addStory', { attach: { kind: 'lap', postId: his.id }, words: 'Look at this' })
const pair = await eve.ask('community/analyses/postAnalysis', { a: his.id, b: hers.id, title: 'Where Bob loses it', text: 'Everywhere.', notes: [], visibility: 'public' })
const browser = await chromium.launch({ channel: 'chrome' }), errors = []
const VIEWS = [[390, 844, 'dark'], [390, 844, 'light'], [1440, 900, 'dark'], [1440, 900, 'light']]
async function open(who, [width, height, theme] = VIEWS[0]) {
  const c = await browser.newContext({ viewport: { width, height }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.77.${width % 200}.${theme.length + Math.floor(Math.random() * 200)}` } })
  if (who) { const [name, value] = who.cookie().split('='); await c.addCookies([{ name, value, url: BASE }]) }
  await c.addInitScript((x) => localStorage.setItem('pacer.theme', x), theme)
  const p = await c.newPage()
  p.setDefaultTimeout(15_000)
  p.on('pageerror', (e) => errors.push(String(e)))
  return p
}
/** The same place in both sizes and both looks: that it is there, and a picture of it for whoever wants one. */
const look = async (name, who, hash, ready) => { for (const v of VIEWS) { const p = await open(who, v); await p.goto(`${BASE}/${hash}`); await ready(p); await p.evaluate((x) => { document.documentElement.dataset.theme = x }, v[2]); if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${name}-${v[0]}-${v[2]}.png` }) } await p.context().close() } }
const button = (p, name, exact = true) => p.getByRole('button', { name, exact })
try {
  // ---- without an account
  const guest = await open(null)
  await guest.goto(`${BASE}/#/me`)
  await guest.getByRole('link', { name: 'Report a problem' }).click()
  await guest.getByLabel('Where is it?').fill(`${BASE}/#/lap/${his.id}`)
  await guest.getByLabel('What is wrong with it?').fill('My daughter is in this video, and nobody asked us.')
  await guest.getByLabel('Your e-mail').fill(`parent_${run}@example.test`)
  ok('it is not sent before it is said to be right', await button(guest, 'Send the report').isDisabled())
  await guest.getByRole('checkbox').check()
  await button(guest, 'Send the report').click()
  await guest.getByText('We have your report').waitFor()
  ok('a problem is told without an account, and has a number', /Its number is [A-Z2-9]{8}/.test(await guest.locator('.nt').innerText()))
  await look('notice', null, `#/notice?${encodeURIComponent(`${BASE}/#/lap/${his.id}`)}`, (p) => p.getByLabel('What is wrong with it?').waitFor())

  // ---- where they are
  const page = await open(bob), sheet = page.locator('.soc-dialog'), tell = async (name) => {
    await button(sheet, `Report the ${name}…`).click()
    await sheet.getByLabel('Rude or hateful').check()
    if (shots) await page.screenshot({ path: `${shots}/tell-${name}.png` })
    await button(sheet, 'Report').click()
    await sheet.getByRole('status').waitFor()
    await button(sheet, 'Done').click()
    await sheet.waitFor({ state: 'detached' })
  }
  await page.goto(`${BASE}/#/messages/${t.id}`)
  await page.getByText('You drive like my grandmother').last().hover()
  await button(page, 'React').first().click()
  await button(page, 'Report').click(); await tell('message')
  await page.goto(`${BASE}/#/analysis/${pair.id}`)
  await button(page, 'Mute, block or report').click(); await tell('comparison')
  await page.goto(`${BASE}/#/stories/${h('eve')}`)
  await page.locator('.st-view').getByRole('button', { name: 'More' }).click()
  await button(page, 'Mute, block or report').click(); await tell('story')
  await page.goto(`${BASE}/#/me?privacy`)
  await page.getByText('Muted, blocked and reported').click()
  ok('a message, a comparison and a story are reported where they are, and stand among one’s own', (await Promise.all(['message', 'comparison', 'story'].map((k) => page.getByText(`Eve Marsh's ${k}`, { exact: true }).count()))).every((n) => n === 1))

  // ---- staff
  const desk = await open(boss), one = (name) => desk.getByRole('listitem', { name, exact: true })
  await desk.goto(`${BASE}/#/staff`)
  const lap = one('Lap · Eve Marsh')
  ok('staff read what was written, by whom and to whom to answer', (await lap.innerText()).includes('My daughter is in this video') && (await lap.innerText()).includes(`parent_${run}@example.test`))
  const wrote = await as(undefined)
  await wrote.ask('more/notices/tell', { where: 'A message to my son, on Sunday', why: 'Somebody threatens him there.', mail: `mother_${run}@example.test`, true: true })
  await desk.reload()
  const told = desk.getByRole('listitem', { name: 'Problem · In their own words' })
  await button(told, 'Hide or shut what they mean…').click()
  await desk.getByRole('textbox', { name: 'Link or @name' }).fill(`${BASE}/#/lap/${hers.id}`)
  ok('nothing is hidden without a reason', await button(desk, 'Hide it').isDisabled())
  await desk.getByLabel(/Why\?/).fill('A child is in it.')
  if (shots) { await desk.waitForTimeout(400); await desk.screenshot({ path: `${shots}/bylink.png` }) }
  await button(desk, 'Hide it').click()
  await told.getByText('Something was done').waitFor()
  ok('what was told in words: a link hides what it names, and it is settled as done, where it stands', !!(await wrote.raw('social/post', hers.id)).error)
  await desk.goto(`${BASE}/#/staff?log`); await button(desk, /^Put back the lap/, false).first().click(); await desk.getByText('It can be seen again').waitFor(); await desk.goto(`${BASE}/#/staff`); await button(told, 'Hide or shut what they mean…').waitFor()
  ok('and the log has the way back, with the report', (await wrote.raw('social/post', hers.id)).value?.id === hers.id)
  await look('staff', boss, '#/staff', (p) => p.getByRole('listitem', { name: 'Lap · Eve Marsh' }).waitFor())
  await button(one('Message · Eve Marsh'), 'Hide…').click()
  ok('of a message staff are told not to say what was reported, or by whom', await desk.getByText('Name the rule, and not who reported it or what only they can know.').isVisible() && !(await desk.getByLabel(/Why\?/).getAttribute('placeholder')) && await button(desk, 'Hide it').isDisabled())
  await desk.getByLabel(/Why\?/).fill('Not in this tone, please.')
  if (shots) { await desk.waitForTimeout(400); await desk.screenshot({ path: `${shots}/why.png` }) }
  await button(desk, 'Hide it').click()
  await one('Message · Eve Marsh').getByText(/^Hidden/).first().waitFor()
  await button(lap, 'Shut the account…').click()
  await desk.getByLabel(/Why\?/).fill('Films of children, more than once.')
  await button(desk, 'Shut the account').click()
  await lap.getByText(/^Account shut/).first().waitFor(); ok('what was decided stays in its place, with the way back', await button(lap, 'Undo').isVisible() && await button(lap, 'Hide…').count() === 0)

  // ---- shut out
  const out = await open(null)
  await out.goto(`${BASE}/#/me`)
  await out.getByLabel('E-mail').fill(mail); await out.keyboard.press('Enter')
  await button(out, 'Fill in').click()
  await button(out, 'Object to it').waitFor()
  ok('somebody shut out reads why', await out.getByText('Films of children, more than once.').isVisible())
  if (shots) { await out.waitForTimeout(400); await out.screenshot({ path: `${shots}/shut.png` }) }
  await button(out, 'Object to it').click()
  await out.getByLabel('Why is that wrong?').fill('Her father was standing beside me and said yes.')
  if (shots) { await out.waitForTimeout(400); await out.screenshot({ path: `${shots}/object.png` }) }
  await button(out, 'Send').click()
  await out.getByText('You objected.').waitFor()
  ok('somebody shut out objects', true)
  await desk.reload()
  const says = one('Objection · Eve Marsh')
  await says.waitFor()
  ok('staff read it beside why it was shut', (await says.innerText()).includes('Her father was standing') && (await says.innerText()).includes('Films of children'))
  await look('objection', boss, '#/staff', (p) => p.getByRole('listitem', { name: 'Objection · Eve Marsh' }).waitFor())
  await button(says, 'Open again…').click()
  await button(desk, 'Open it again').click()
  await says.waitFor({ state: 'detached' })
  await desk.getByRole('link', { name: 'Log' }).or(desk.getByRole('radio', { name: 'Log' })).or(desk.getByRole('tab', { name: 'Log' })).first().click()
  await desk.getByText(`@${h('boss')} opened the account again`).waitFor()
  ok('and all of it is in the log', (await desk.locator('.stf').innerText()).includes(`@${h('boss')} shut the account`))
  await look('log', boss, '#/staff?log', (p) => p.getByText('opened the account again').first().waitFor())
  // ---- a stranger who asks to write, blocked where they ask (SRV-101): the question and "Accept" stood there on
  const [kim, ralf] = await Promise.all([as(h('kim')), as(h('ralf'))]); await ralf.ask('social/updateMe', { handle: h('ralf'), name: 'Ralf P.' })
  const asks = await ralf.ask('community/messages/startThread', [h('kim')]); await ralf.ask('community/messages/send', asks.id, { text: 'Are you at the track on Saturday?' })
  const hers2 = await open(kim), box = hers2.locator('.soc-dialog'); await hers2.goto(`${BASE}/#/messages/${asks.id}`)
  await button(hers2, 'Accept').waitFor(); if (shots) await hers2.screenshot({ path: `${shots}/asks.png` })
  await button(hers2, 'Block…').click(); await box.getByRole('button', { name: /^Report/ }).click()
  ok('a child is among the reasons, and more in words is about them', await box.getByLabel('A child is shown, named or written to').count() === 1 && decodeURIComponent(await box.getByRole('link', { name: 'say more in your own words' }).getAttribute('href')).endsWith(`#/u/${h('ralf')}`)); if (shots) await hers2.screenshot({ path: `${shots}/reasons.png` })
  await button(box, 'Back').click(); await box.getByRole('button', { name: /^Block/ }).click(); await box.getByRole('button', { name: /^Block/ }).click(); await button(box, 'Done').click()
  ok('blocked, nothing is there to accept', await hers2.getByText('Ralf P. is blocked.').waitFor().then(() => true, () => false) && await button(hers2, 'Accept').count() === 0); if (shots) await hers2.screenshot({ path: `${shots}/blocked.png` })
} catch (e) { bad++; console.log(e.stack.slice(0, 1200)) } finally { await browser.close(); await boss.ask('social/signOut').catch(() => {}) }
ok(`no error in the page${errors.length ? `: ${errors[0]}` : ''}`, !errors.length)
process.exit(bad ? 1 : 0)
