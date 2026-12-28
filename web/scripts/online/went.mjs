// What is said after something is sent (SRV-101; docs/walks, "Whether it went, and to whom"): to whom, where it is, who cannot open it, and that a word is still on its way. Each line is something people went looking for. Half a minute.
// PACER_SERVER=http://localhost:8802 npx tsx scripts/online/went.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8802', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7)
const { as, monthOld, sampleDrive } = await import('../../../server/scripts/client.mjs')
let bad = 0, n = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
/** One may fail and the next are asked all the same. */
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
const drive = await sampleDrive(), [rob, mia, jon, far] = await Promise.all(['rob', 'mia', 'jon', 'far'].map((x) => as(`${x}_${salt}`)))
await monthOld(rob, mia, jon, far)
for (const p of [rob, mia, jon, far]) await p.ask('social/setPrivacy', { messages: 'everyone' })
const lap = (who, f, visibility = 'public') => {
  const trace = structuredClone(drive.trace)
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  return who.ask('social/share', { key: `went-${salt}-${Math.round(f * 100000)}`, track: { id: drive.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility })
}
const [open, narrow, hers] = await Promise.all([lap(rob, 1.2), lap(rob, 1.21, 'followers'), lap(mia, 1.22), lap(jon, 1.23)])
for (const p of [mia, jon]) { await p.ask('social/follow', `rob_${salt}`, true); await rob.ask('social/follow', p.handle ?? `${p === mia ? 'mia' : 'jon'}_${salt}`, true) }
await mia.ask('social/comment', open.id, 'How late do you brake?')
await mia.ask('community/reviews/askReview', { postId: hers.id, ask: 'Where do I lose it?', corners: [], to: { handles: [`rob_${salt}`] }, key: `went-ask-${salt}` })
const club = await rob.ask('social/makeClub', { name: `Went ${salt}`, homeTrackId: drive.track.id })
await Promise.all([mia, jon].map((p) => p.ask('social/joinClub', club.id)))

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] }), page = await ctx.newPage()
page.setDefaultTimeout(8_000)
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(BASE)
await page.evaluate((h) => fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }), `rob_${salt}`)
await page.reload()
const dialog = page.getByRole('dialog'), toast = page.locator('.k-toast'), on = (role, name) => page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }).first(), go = (h) => page.evaluate((x) => { location.hash = x }, h)
const shot = async (what) => { if (shots) { await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/${++n}-${what}.png` }) } }, said = async (text) => { await toast.filter({ hasText: text }).waitFor() }
const sendTo = async (id, ...names) => {
  const before = typeof names.at(-1) === 'function' ? names.pop() : null
  await go(`#/lap/${id}`)
  await on('button', 'Send').click()
  await dialog.getByRole('button', { name: 'Send to somebody else' }).click()
  for (const x of names) { await dialog.locator('input[type=search]').fill(`${x}_${salt}`); await dialog.getByRole('button', { name: new RegExp(`${x}_${salt}`) }).or(dialog.getByRole('checkbox', { name: new RegExp(`${x}_${salt}`) })).first().click() }
  await before?.()
  await dialog.locator('.snd button[type=submit]').click()
}
try {
  await line('a word on its way says so, and that it has gone once it has', async () => {
    const th = await rob.ask('community/messages/startThread', [`mia_${salt}`])
    await go(`#/messages/${th.id}`)
    let free; const held = new Promise((f) => { free = f })
    await page.route('**/api/community/messages/send', async (r) => { await held; await r.continue() })
    await page.getByRole('textbox').first().fill('Hello'); await page.locator('.ms-send').click()
    const went = page.locator('.ms-went'), was = await went.innerText().finally(free)
    await went.getByText('Sent').waitFor(); await page.unrouteAll({ behavior: 'wait' })
    return was === 'Sending' || was
  })
  await line('whoever cannot open what they were sent is named as such, there and in the conversation', async () => {
    await sendTo(narrow.id, 'far', async () => { await dialog.locator('.nm-foot .snd-but').getByText("Can't open it: doesn't follow you").waitFor(); await dialog.getByRole('button', { name: 'Ask them to follow you' }).click(); await shot('ask'); if (!(await dialog.locator('.snd-say').inputValue()).startsWith('Follow me')) throw new Error('no words to ask with') }); await said(`Sent to far_${salt}. Can't open it: doesn't follow you`); await shot('cannot')
    await toast.getByRole('button', { name: 'See it' }).click(); await page.locator('.ms-cannot').waitFor(); await shot('chat')
  })
  await line('and it is so: to them it is not there', async () => { const t = (await far.ask('community/messages/threads')).items[0], all = (await far.ask('community/messages/messages', t.id)).items; return all.some((m) => m.attach?.gone === true) || JSON.stringify(all).slice(0, 200) })
  await line('of whoever can, nothing of the kind', async () => { await sendTo(narrow.id, 'mia'); await said(`Sent to mia_${salt}`); const all = await toast.innerText(); await toast.getByRole('button', { name: 'See it' }).click(); await page.locator('.ms-m.mine .cc').waitFor(); await page.waitForTimeout(900); return !/open it/.test(all) && !(await page.locator('.ms-cannot').count()) || all })
  await line('sent to two both are named, and both conversations are there', async () => { await sendTo(open.id, 'mia', 'jon'); await said(new RegExp(`Sent to (mia_${salt} and jon|jon_${salt} and mia)_${salt}`)); await toast.getByRole('button', { name: 'See it' }).click(); await page.waitForURL(/#\/messages$/) })

  await line('the driver’s own answer to a question is one, and it is said who has it', async () => {
    await go(`#/lap/${open.id}`); await on('button', /^\d+ comment/).click(); await on('button', `Reply to mia_${salt}`).click()
    await page.keyboard.type('At the board'); await page.locator('.cm-send').click()
    await page.locator('.cm-told').getByText(`mia_${salt} sees new comments in Activity`).waitFor(); await page.locator('.cm-ok').waitFor(); await shot('answer')
    if (await page.getByRole('button', { name: 'Mark answered' }).count()) return 'it asks to be ticked off'
    if (!(await mia.ask('social/activity')).items.some((x) => x.kind === 'reply' || x.kind === 'comment')) return 'she has it not'
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  })

  await line('an answer to somebody else under it ticks nothing off', async () => {
    const q = await jon.ask('social/comment', open.id, 'And in the wet?'), other = await mia.ask('community/places/commentAt', open.id, 'I wonder too', {}, `went-too-${salt}`, q.id)
    await page.reload(); await go('#/'); await go(`#/lap/${open.id}`); await on('button', /^\d+ comment/).click(); await page.locator(`[data-id="${other.id}"]`).getByRole('button', { name: `Reply to mia_${salt}` }).click()
    await page.keyboard.type('So do I'); await page.locator('.cm-send').click(); await page.locator('.cm-told').waitFor()
    const ticked = await page.locator(`[data-id="${q.id}"] > .cm-what > .cm-by .cm-ok`).count(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    return !ticked || 'it does'
  })

  await line('a story says for whom it is, and for how long, before and after', async () => {
    await go('#/'); await go(`#/lap/${open.id}`); await on('button', 'Send').click(); await dialog.getByRole('button', { name: /story/ }).click()
    await dialog.getByText('Everybody can see it, for 24 hours.').waitFor(); await shot('story'); await dialog.getByRole('button', { name: 'Add to story' }).click(); await said('In your story for 24 hours. Everybody can see it')
  })
  await line('and it is so: a stranger has it', async () => { const all = JSON.stringify(await far.ask('community/stories/rings')); return all.includes(`rob_${salt}`) || all.slice(0, 200) })
  await line('one of a lap for followers says that', async () => { await go('#/'); await go(`#/lap/${narrow.id}`); await on('button', 'Send').click(); await dialog.getByRole('button', { name: /story/ }).click(); await dialog.getByText('Only your followers can see it, for 24 hours.').waitFor(); await page.keyboard.press('Escape') })

  await line('a review that was sent says so for as long as it stands', async () => {
    await go('#/activity'); await page.getByRole('link', { name: 'Review', exact: true }).first().click()
    await page.locator('.rv-side textarea').first().fill('Later, and once'); await page.getByRole('radiogroup', { name: 'First thing to work on' }).getByRole('radio').first().click(); await on('button', /^Send review/).click()
    await page.locator('.rv-went').getByText(`Sent to mia_${salt}`).waitFor(); await shot('review')
  })
  await line('and Activity asks for it no more', async () => { await go('#/activity'); await page.getByRole('link', { name: 'Answered', exact: true }).waitFor(); return !(await page.getByRole('link', { name: 'Review', exact: true }).count()) || 'it does' })

  await line('a duel says where the other finds it, and where one hears', async () => {
    await go('#/duels'); await on('button', /^(New duel|Challenge somebody)$/).click(); await dialog.locator('.du-search input').fill(`jon_${salt}`); await dialog.locator('.du-people button').first().click(); await dialog.locator('.du-form > .primary').click()
    await page.locator('.du-went').getByText(`It stands in your messages with jon_${salt}.`).waitFor(); await shot('duel')
    return (await jon.ask('social/activity')).items.some((x) => x.kind === 'duel') || 'jon has it not'
  })

  await line('what goes with a word to the club can be left out, and comes back as it was', async () => {
    const link = `${new URL(BASE).origin}/#/clubday/${club.id}/x`; await rob.ask('more/clubs/tell', club.id, { text: `The result\n${link}` })
    await go(`#/club/${club.id}`); const one = page.locator('.to-one', { hasText: 'The result' }); await one.getByText('To everybody in the club').waitFor()
    await one.getByRole('button', { name: 'Take it back' }).click(); await one.getByRole('button', { name: 'Take it back for everybody?' }).click(); await said('nobody has it any more'); await toast.getByRole('button', { name: 'Write it again' }).click()
    const words = await dialog.getByRole('textbox').first().inputValue(); await dialog.locator('.to-link').waitFor(); await dialog.getByText('No phone rings.').waitFor(); await shot('again')
    await dialog.getByRole('button', { name: 'Leave it out' }).click(); await dialog.getByRole('button', { name: /^Send to 2 drivers/ }).click(); await said('Sent to everybody in the club'); await toast.getByRole('button', { name: 'See it' }).click(); await page.locator('.to-one:focus').waitFor()
    return words === 'The result' && (await mia.ask('more/clubs/posts', club.id)).items[0].text === 'The result' || words
  })
  await line('a day called off says who hears of it, and one nobody comes to that nobody does', async () => {
    const on_ = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), drop = async (x) => { const one = page.locator('.to-one', { hasText: x }); await one.getByRole('button', { name: 'Take it back' }).click(); await one.getByRole('button', { name: /for everybody\?|^Call it off\?$/ }).click() }
    const [a, b] = await Promise.all(['Day one', 'Day two'].map((text) => rob.ask('more/clubs/tell', club.id, { text, on: on_ })))
    await mia.ask('more/clubs/answer', a.id, { yes: true }); await rob.ask('more/clubs/answer', b.id, { yes: true })
    await page.reload(); await page.locator('.to-one', { hasText: 'Day one' }).waitFor()
    await drop('Day one'); await said('Who said they come is told, unless they muted club news'); await drop('Day two'); await said('Nobody is told')
    return (await mia.ask('social/activity')).items.some((x) => x.off) || 'she was not told'
  })
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
