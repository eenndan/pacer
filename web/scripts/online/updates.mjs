// The server on somebody's own machine is brought up to date while a browser has the old app open (SRV-102): node scripts/online/updates.mjs <the commit that ran before> [--keep]
// A checkout at that commit runs its own server; Ann has a recording kept here, half a comment, half a message, choices, a film half way up and a comment nobody answered. Then as docs/DEPLOY.md, section 7 says: stopped,
// the newer version taken, `npm run update`, started, the tab still open, then loaded anew twice; and all the way back. In a temporary folder, with a browser and a port of its own; of this checkout only what is committed.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { mp4 } from '../../../server/scripts/files.mjs'
import { oldServer, until, wait } from './oldserver.mjs'

const commit = process.argv[2], salt = Math.random().toString(36).slice(2, 6)
if (!commit) { console.error('node scripts/online/updates.mjs <commit> [--keep]'); process.exit(1) }
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || more === '' ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`) }
const { dir, theirs, BASE, git, start, stop, npm, built, films, pull, end, log } = await oldServer(commit)
let browser = null
try {
  await start()
  const files_ = () => readdirSync(join(theirs, 'web/dist-online/assets')), first = built(), was_ = new Set(files_())

  browser = await chromium.launchPersistentContext(join(dir, 'browser'), { channel: 'chrome', headless: true, viewport: { width: 1280, height: 900 }, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
  const errors = [], page = await browser.newPage()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(e.stack.split('\n').slice(0, 3).join(' '))); page.on('response', (r) => { if (r.status() >= 500 || (r.status() === 404 && r.url().includes('/assets/'))) errors.push(`${r.status()} ${new URL(r.url()).pathname}`) })
  const ask = (path, ...a) => page.evaluate(async ([path, a]) => { const r = await (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json(); if (r.error) throw new Error(`${path}: ${r.error.code} ${r.error.message}`); return r.value }, [path, a])
  const go = (h) => page.evaluate((x) => { location.hash = x }, h), put = (b) => page.evaluate(async (b) => ({ $blob: (await (await fetch('/api/blob', { method: 'PUT', body: new Uint8Array(b) })).json()).value.key }), [...b])
  const shown = () => page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => /assets\/index-/.test(s))?.replace(/^.*?assets/, 'assets')), box = () => page.getByRole('main').getByRole('textbox').first(), word = () => page.getByRole('combobox', { name: 'Add a comment' }).or(page.getByRole('textbox', { name: 'Add a comment' })).filter({ visible: true }).first()
  const rows = (name, store) => page.evaluate(([name, store]) => new Promise((yes) => { const q = indexedDB.open(name); q.onupgradeneeded = () => q.transaction.abort(); q.onerror = () => yes([]); q.onsuccess = () => { const g = q.result.transaction(store).objectStore(store).getAll(); g.onsuccess = () => { q.result.close(); yes(JSON.parse(JSON.stringify(g.result))) } } }), [name, store])

  // ---- in the old one
  await page.goto(BASE)
  await ask('more/account/local', `ben_${salt}`); const { trace, lapTimeS } = await ask('social/post', 's1'); delete trace.openMs
  const share = (caption, visibility = 'public') => ask('social/share', { track: { name: 'Updates' }, lapTimeS, trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility }), his = await share('Ben\'s')
  await ask('more/account/local', `ann_${salt}`); await page.reload(); const ann = (await ask('social/me')).id
  await page.waitForFunction((x) => localStorage.getItem('pacer.online.who') === x, ann)
  ok('the old app is the one that answers from the browser\'s own store', await until(() => page.evaluate(() => !!navigator.serviceWorker.controller), 60_000) && await shown() === first, [await shown(), first])
  const files = films('films')
  await go('#/analyse'); await page.locator('input[type=file]').first().setInputFiles(files)
  await page.getByRole('button', { name: 'Open analysis', exact: true }).click({ timeout: 90_000 }); await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).waitFor()
  // Until 2026-12-25 (batch 37) one store was everybody's in a browser; its first page of a newer version makes it hers.
  const own = existsSync(join(theirs, 'web/online/home.ts')), kept = async () => { const hers = await rows(`pacer@${ann}`, 'sessions'); return hers.length ? hers : rows('pacer', 'sessions') }
  // A mark on it, as one writes it down.
  const note = page.locator('.mark-dialog input[name=note]')
  await until(async () => { if (!await note.count()) await page.locator('body').press('b'); await note.fill('Late here', { timeout: 1500 }); await note.press('Enter'); return true })
  ok('with a mark on it', await until(async () => JSON.stringify((await kept())[0]?.marks ?? '').includes('Late here')))
  ok('a recording is kept in this browser', await until(async () => (await kept()).length === 1))
  const mine = await share('Hers', 'private'), film = [...mp4({ w: 640, h: 360, s: lapTimeS + 0.5 })], figures = { bytes: film.length, width: 640, height: 360, durationS: lapTimeS + 0.5, fps: 30, t: trace.t }
  const thread = await ask('community/messages/startThread', [`ben_${salt}`])
  await ask('community/messages/send', thread.id, { text: 'sent in the old one', key: crypto.randomUUID() })
  await go('#/me?privacy'); await page.getByRole('radio', { name: 'Light', exact: true }).click(); await wait(500)
  await go(`#/lap/${his.id}`); await word().fill('half a comment, of the old one')
  await go(`#/messages/${thread.id}`); await box().fill('half a message, of the old one'); await until(() => page.evaluate((id) => sessionStorage.getItem(`pacer.typed.${id}`)?.includes('of the old one'), thread.id))
  const looks = () => page.evaluate(() => ({ theme: localStorage.getItem('pacer.theme') })), was = await looks(), told = async () => JSON.stringify((await kept()).map((x) => [x.id, x.lapCount, x.fastestS, x.marks])), id0 = await told()

  // ---- stopped, with things under way
  await stop()
  await page.evaluate(async ([id, who, bytes, figures]) => {
    const to = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })).getFileHandle(`${id}.mp4`, { create: true })).createWritable()
    await to.write(new Uint8Array(bytes)); await to.close()
    const d = await new Promise((yes, no) => { const q = indexedDB.open('pacer-online', 1); q.onupgradeneeded = () => { for (const s of ['sends', 'answers']) q.result.createObjectStore(s, { keyPath: 'id' }) }; q.onsuccess = () => yes(q.result); q.onerror = () => no(q.error) })
    await new Promise((yes, no) => { const t = d.transaction('sends', 'readwrite'); t.objectStore('sends').put({ id, who, is: 'up', file: id, figures }); t.oncomplete = yes; t.onerror = () => no(t.error) }); d.close()
    // As online/due.ts writes down what was sent and not answered.
    localStorage.setItem(`pacer.online.due.${crypto.randomUUID()}`, JSON.stringify({ who, path: 'social/comment', body: JSON.stringify({ 0: '', 1: 'said while it was off' }), at: Date.now() }))
  }, [mine.id, ann, film, figures])
  await page.evaluate((h) => { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.due.')) { const d = JSON.parse(localStorage.getItem(k)); d.body = JSON.stringify({ 0: h, 1: 'said while it was off' }); localStorage.setItem(k, JSON.stringify(d)) } }, his.id)
  pull()
  ok('`npm run update` brings it up to date', npm() === 0)
  await start()
  const second = built(); for (const f of files_()) was_.delete(f)   // what is left is the older version's alone
  ok('another page is built', second !== first)

  // ---- the tab that was open all the while
  ok('the open tab is still the old app', await shown() === first)
  await box().press('Enter')
  const said = async () => (await ask('community/messages/messages', thread.id)).items.map((m) => m.text)
  ok('in it the half message can be sent', await until(async () => (await said()).includes('half a message, of the old one')))
  for (const [h, what] of [['#/', 'its first page'], ['#/activity', 'what is new'], ['#/tracks', 'the tracks'], ['#/clubs', 'the clubs'], ['#/library', 'the library'], [`#/lap/${mine.id}`, 'a lap']]) {
    await go(h)
    let text = ''
    const opens = await until(async () => { text = await page.getByRole('main').innerText(); return text.trim().length > 60 })
    await wait(1500)   // nothing is to come: no word that it did not work
    text = await page.getByRole('main').innerText()
    ok(`in it ${what} opens`, opens && !/no such question|went wrong|could not/i.test(text), text.slice(0, 300))
  }
  await go(`#/lap/${his.id}`)
  ok('in it the half comment is there', await until(async () => await word().inputValue() === 'half a comment, of the old one'))

  // ---- loaded anew
  /** Loaded anew once, and again as soon as the browser has put the other version in: how long that is. */
  const anew = async (to, name) => {
    await page.reload(); await page.getByRole('main').waitFor()
    const t = Date.now(), were = await shown(), here = await page.evaluate(() => new Promise((yes) => { navigator.serviceWorker.addEventListener('controllerchange', () => yes(true), { once: true }); setTimeout(yes, 90_000, false) }))   // asked nothing meanwhile: that alone holds it up (sw.js `quiet`)
    const s = ((Date.now() - t) / 1000).toFixed(0)
    await page.reload(); await page.getByRole('main').waitFor(); await until(async () => !!await shown())
    ok(`loaded anew once it is still the other one; ${s} s later, loaded anew again, it is the ${name}`, here && were !== to && await shown() === to, [were, await shown(), to])
  }
  const holds = async (when, was_ = false) => {
    ok(`${when}: the recording kept here is as it was`, await told() === id0, await told())
    await go('#/library'); const dots = () => page.locator('.lib-dots').count()
    if (was_ && !own) ok(`${when}: that version does not show it, and the way back said so`, await until(() => page.getByRole('button', { name: 'Add your video' }).isVisible()) && !await dots() && /do not show in the library of that version/.test(npm.said))
    else ok(`${when}: and stands in the library`, await until(async () => await dots() > 0))
    ok(`${when}: her choices are hers`, JSON.stringify(await looks()) === JSON.stringify(was), await looks())
    ok(`${when}: she is signed in`, (await ask('social/me'))?.id === ann)
  }
  await anew(second, 'new app')
  await holds('in the new one')
  ok('what was not answered is said, once', await until(async () => (await ask('social/comments', his.id)).filter((c) => c.text === 'said while it was off').length === 1), await ask('social/comments', his.id).catch(String))
  ok('the film that was half way up is there', await until(async () => { const m = (await ask('social/post', mine.id)).media; return m?.state === 'ready' && m.video?.bytes === film.length }, 60_000), (await ask('social/post', mine.id)).media ?? 'none')
  ok('and nothing of it is left to send', await until(async () => !(await rows('pacer-online', 'sends')).length))
  ok('the message is there once', (await said()).filter((t) => t === 'half a message, of the old one').length === 1)
  await go('#/library'); await page.locator('.lib-dots').first().waitFor()
  await go(`#/messages/${thread.id}`); await box().fill('half a message, of the new one'); await wait(1000)
  // An app from before SRV-102 has half a comment only for as long as the page is open: that one goes. This one keeps it.
  await go(`#/lap/${his.id}?talk`); await word().fill('half a comment, of the new one'); await page.reload()
  const half = () => until(async () => await word().inputValue() === 'half a comment, of the new one')
  ok('half a comment is there after the page is loaded anew', await half())

  // ---- and back
  await stop()
  ok('`npm run update -- back` takes it back', npm('back') === 0)
  ok('the checkout is where it was', git(theirs, 'rev-parse', 'HEAD') === git(theirs, 'rev-parse', commit))
  await start()
  await go('#/'); await wait(1500)
  console.log(`     the tab of the newer app says: ${(await page.getByRole('main').innerText()).replace(/\s+/g, ' ').slice(0, 160)}`)
  await anew(first, 'old app')
  await holds('back in the old one', true)
  ok('what was said before is there, and what was said since is gone', await until(async () => JSON.stringify(await said()) === JSON.stringify(['sent in the old one'])), await said())
  await go(`#/messages/${thread.id}`); ok('half a message of the newer one is still in the tab', await until(async () => await box().inputValue() === 'half a message, of the new one'))

  // ---- and once more to the newer one: the way back is not the end
  await stop()
  git(theirs, 'switch', '-q', 'mine')
  ok('and `npm run update` does it again', npm() === 0)
  await start(); await anew(second, 'new app'); await holds('again in the new one'); await go(`#/lap/${his.id}`); ok('and half a comment came through all of it', await half())
  // Before SRV-102 a page asked for news by itself, and nobody caught it where the server stopped at that moment: the older app may still do so, and can't be mended any more. That one error, out of a file that only it has, is named and not counted.
  const theirs_ = (e) => /The server doesn't answer/.test(e) && was_.has(/\/assets\/([\w.-]+\.js)/.exec(e)?.[1]), mine_ = errors.filter((e) => !theirs_(e))
  if (errors.length > mine_.length) console.log(`     the older app, with its server stopped, did not catch that nobody answers: ${errors.length - mine_.length} times`)
  ok('no error in any page, no file that was not there', !mine_.length, mine_.slice(0, 8).join('\n     '))
} catch (e) { bad++; console.log(`FAIL ${e.stack}\n${log().slice(-1500)}`) } finally {
  await browser?.close().catch(() => {}); await end()
}
console.log(bad ? `\n${bad} not as it should be` : '\nall as it should be')
process.exit(bad ? 1 : 0)
