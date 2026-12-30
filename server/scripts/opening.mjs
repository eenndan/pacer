// `node scripts/opening.mjs [--no-build] [--keep] [--shots <folder>]`: the day the owner opens, played from the first command of docs/DEPLOY.md to the first stranger's lap, with nothing real (SRV-102). The commands are taken out of the guide
// and typed as they stand there; `npx wrangler` and `rclone` are a stand-in (cloudflare.mjs); the sheet is filled in by its form, in Chrome; the page is opened at its own address, which only this browser knows. Three minutes.
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { wordOf } from './sheet.mjs'

const here = fileURLToPath(new URL('..', import.meta.url)), root = join(here, '..'), dir = mkdtempSync(join(tmpdir(), 'pacer-opening-')), home = join(dir, 'home'), has = (k) => process.argv.includes(k), shots = has('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null
const NAME = 'opening-play', HOST = 'pacer.exercise.org', DOMAIN = 'exercise.org', release = join(here, '.release'), DAY = new Date().toISOString().slice(0, 10)
if (spawnSync('git', ['-C', root, 'status', '--porcelain'], { encoding: 'utf8' }).stdout) { console.error('Files here are changed and in no commit: `release -- check` refuses that, and so does this. Commit first.'); process.exit(1) }
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`); if (!is && more) console.log(String(more).trimEnd().split('\n').slice(-30).join('\n').replace(/^/gm, '     ')); return is }
const port = await new Promise((yes) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => yes(p)) }) })
mkdirSync(join(dir, 'bin'), { recursive: true }); mkdirSync(home)
const node = `"${process.execPath}" --disable-warning=ExperimentalWarning`, stand = join(here, 'scripts/cloudflare.mjs')
writeFileSync(join(dir, 'bin/npx'), `#!/bin/sh\nexec ${node} "${stand}" "$@"\n`); writeFileSync(join(dir, 'bin/rclone'), `#!/bin/sh\nexec ${node} "${stand}" rclone "$@"\n`)
for (const f of ['npx', 'rclone']) chmodSync(join(dir, 'bin', f), 0o755)
const env = { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, HOME: home, PACER_STANDIN: dir, PACER_STANDIN_PORT: String(port), NODE_NO_WARNINGS: '1', PACER_BUILT: join(dir, 'built.json') }
const type = (line, input = '') => { const r = spawnSync('sh', ['-c', line], { cwd: here, env, input, encoding: 'utf8', maxBuffer: 2 ** 28 }); return { code: r.status, said: r.stdout + r.stderr } }
/** The blocks of commands in the guide, each by a word that is in it; `pacer` there is the name of this play. */
const guide = readFileSync(join(root, 'docs/DEPLOY.md'), 'utf8'), blocks = [...guide.matchAll(/^```\n([\s\S]*?)^```$/gm)].map((m) => m[1].trim().split('\n'))
const block = (...words) => { const all = blocks.filter((b) => words.every((w) => (w[0] === '!' ? !b.join('\n').includes(w.slice(1)) : b.join('\n').includes(w)))); if (all.length !== 1) throw new Error(`${all.length} blocks of docs/DEPLOY.md have ${words.join(' and ')}`); return all[0].map(as) }
const as = (l) => l.replace(/\bpacer-media\b/g, `${NAME}-media`).replace(/(d1 (?:create|execute|export|migrations apply)) pacer\b/g, `$1 ${NAME}`).replace(/\.release\/pacer\./g, `.release/${NAME}.`).replace(/~\/pacer-copies\/pacer\//g, `~/pacer-copies/${NAME}/`).replace(/your\.domain/g, DOMAIN).replace(/your\.address/g, HOST)
const typed = (what, lines, says) => { for (const [i, l] of lines.entries()) { const r = type(l, l.includes('secret put') ? type('openssl rand -hex 32').said : 'y\n'); if (!ok(`${what}: ${l.length > 92 ? `${l.slice(0, 90)}…` : l}`, r.code === 0 && (!says?.[i] || says[i].test(r.said)), r.said)) throw new Error('It goes no further.'); lines[i] = r.said } return lines }
const clean = () => { for (const f of existsSync(release) ? readdirSync(release) : []) if (f.startsWith(`${NAME}.`)) rmSync(join(release, f), { recursive: true, force: true }) }
let browser = null, form = null
/** Also where it is stopped in the middle: the server of the stand-in goes on by itself. */
const tidy = async () => {
  if (form) try { process.kill(-form.pid, 'SIGTERM') } catch { /* gone */ }
  await browser?.close().catch(() => {})
  if (existsSync(join(release, `${NAME}.wrangler.json`)) && existsSync(join(dir, 'account.json'))) type(`npx wrangler delete --config .release/${NAME}.wrangler.json`)
  clean(); if (has('--keep')) console.log(`     kept: ${dir}`); else rmSync(dir, { recursive: true, force: true })
}
for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => void tidy().then(() => process.exit(130)))
try {
  clean()
  const { chromium } = createRequire(join(root, 'web/package.json'))('playwright')
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1:${port} , MAP * ~NOTFOUND , EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server'] })
  const errors = [], person = async (more = {}) => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB', ignoreHTTPSErrors: true, ...more })).newPage(); p.setDefaultTimeout(30_000); p.on('pageerror', (e) => errors.push(e.stack.split('\n').slice(0, 2).join(' '))); await p.addInitScript(() => { for (const x of ['showOpenFilePicker', 'showDirectoryPicker']) delete window[x] }); return p }
  let n = 0; const shot = async (p, what, more = {}) => { if (shots) { mkdirSync(shots, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: join(shots, `${String(++n).padStart(2, '0')}-${what}.png`), ...more }) } }
  const until = async (f, s = 30) => { for (let i = 0; i < s * 4; i++) { if (await Promise.resolve(f()).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 250)) } return false }

  // ---- step 6, begun: what he knows already
  ok('an empty sheet', type(`npm run -s release -- new ${NAME}`).code === 0)
  const none = type(`npm run -s release -- ready ${NAME}`); ok('and of an empty one it says: not ready, and for what', none.code === 1 && /FOR PEOPLE YOU KNOW: NOT READY, for:/.test(none.said) && /The address people will open/.test(none.said) && /FOR ANYBODY: NOT READY/.test(none.said), none.said)
  const desk = await person()
  /** The form, opened as he would, filled in and closed again. */
  const fill = async (what, to) => {
    let said = ''; form = spawn('npm', ['run', '-s', 'release', '--', 'form', NAME], { cwd: here, env, detached: true }); form.stdout.on('data', (b) => (said += b))
    if (!await until(() => /http:\/\/127\.0\.0\.1:\d+\/\w+/.test(said))) throw new Error(`no form: ${said}`)
    await desk.goto(/http:\/\/127\.0\.0\.1:\d+\/\w+/.exec(said)[0]); await desk.waitForFunction(() => document.querySelector('#sum p').textContent !== '…')
    for (const [label, v] of Object.entries(to)) { const f = desk.getByLabel(label); if (await f.evaluate((e) => e.tagName) === 'SELECT') await f.selectOption({ label: v }); else await f.fill(v) }
    const last = Object.values(to).at(-1), kept = await until(() => Object.values(JSON.parse(readFileSync(join(release, `${NAME}.json`), 'utf8'))).map(String).includes(last)), sum = await desk.locator('#sum p').innerText()
    ok(`${what}: kept as it is typed`, kept, sum); await shot(desk, 'form', { fullPage: true }); process.kill(-form.pid, 'SIGINT'); await new Promise((r) => form.once('exit', r)); form = null
    return sum
  }
  await fill('the form, as far as he knows it', { 'The address people will open': `https://${HOST}/`, 'Where the data lies': 'in the European Union', 'Whom the codes come from': `pacer@${DOMAIN}`, 'An address strangers can write to': `hello@${DOMAIN}`, 'How old somebody must be at the least': '16', 'From which day the two texts hold': DAY, 'Who answers for the data': 'Alex Example', 'Where they can be reached by post': '1 Kart Road, Example Town', 'The country they are in': 'Austria', 'The authority for data protection there': 'the authority of the exercise', 'How long Cloudflare keeps its log': '7 days', 'How long before the end you tell people': 'two months', 'Who reads the reports': 'two people, the owner and a friend', 'How soon somebody looks at a report': '24 hours' })
  { // What a hand does that slips: day and month the wrong way round, and the window shut in the middle of a word.
    const said = await fill('and a day written the wrong way round', { 'From which day the two texts hold': `${DAY.slice(0, 4)}-31-01` }), is = type(`npm run -s release -- ready ${NAME}`)
    ok('is refused, with the reason, and the form lives', /to answer/.test(said) && /31-01" will not do: a day, written as/.test(is.said), is.said); await fill('put right', { 'From which day the two texts hold': DAY })
  }
  const early = type(`npm run -s release -- check ${NAME} --no-build`); ok('tried without the database it says that this is missing, and makes nothing', early.code === 1 && /open databaseId/.test(early.said) && !existsSync(join(release, `${NAME}.wrangler.json`)), early.said)

  // ---- steps 3 and 5: the account
  typed('step 3', ['npx wrangler login', 'npx wrangler whoami'])
  const made = typed('step 5', block('d1 create', 'bucket create')), id = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(made[0])?.[0]
  await fill('the id it printed goes into the form', { 'The id of the database': id })

  // ---- step 6: tried here
  if (has('--no-build')) writeFileSync(env.PACER_BUILT, JSON.stringify({ commit: spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), page: wordOf(join(root, 'web/dist-online')) }))   // whoever leaves the building out says that it was done
  const check = type(`npm run -s release -- check ${NAME}${has('--no-build') ? ' --no-build' : ''}`), fails = check.said.match(/^FAIL .*/gm) ?? []
  ok('step 6: all of it is good on this machine', !fails.length && /ok   its tables are made/.test(check.said) && /ok   the rules can be read at \/terms/.test(check.said) && /ok   the privacy text can be read at \/privacy/.test(check.said), check.said)
  const now = type(`npm run -s release -- ready ${NAME}`); ok('and `ready` misses no trial any more', !/was not tried|--no-build|is not the one that was tried/.test(now.said) && /NEXT: steps 7 to 9/.test(now.said), now.said)
  const out = block('wrangler deploy', 'secret put CODE_KEY', 'migrations apply', '!rclone'), prints = check.said.split('\n').map((l) => l.trim().replace(/ {3,}.*$/, '')).filter((l) => l.startsWith('npx wrangler'))
  ok('and it prints the commands of step 7 as the guide has them', JSON.stringify(prints) === JSON.stringify(out), `${prints.join('\n')}\n--\n${out.join('\n')}`)

  // ---- step 7: out
  const eve = await person(), page = `https://${HOST}/`
  typed('step 7', out.slice(0, 2)); await eve.goto(page); ok('until the secret is there everybody reads that it is not open yet', /not open yet/.test(await eve.locator('body').innerText()))
  typed('step 7', out.slice(2))
  const look = type(`npm run -s release -- look https://${HOST}`); ok('step 8: looked at from outside, every line is ok', look.code === 0 && !/^FAIL/m.test(look.said) && /can be read at \/terms/.test(look.said), look.said)

  // ---- step 8: his own account, and staff
  const log = () => readFileSync(join(dir, `${NAME}.log`), 'utf8'), mails = (to) => [...log().matchAll(/^To: (.+)\nSubject: (.+)$/gm)].filter((m) => m[1] === to).map((m) => m[2])
  const enter = async (p, mail, name) => {
    await p.goto(`${page}#/me`); await p.getByLabel('E-mail').fill(mail); await p.keyboard.press('Enter')
    if (!await until(() => mails(mail).length)) throw new Error('no mail came')
    await p.locator('.si input').first().fill(/\d{6}/.exec(mails(mail).at(-1))[0]); await p.keyboard.press('Enter').catch(() => {})
    const tick = p.getByRole('checkbox'); await tick.waitFor(); const says = await p.locator('.si-tick').innerText(); await tick.check(); await p.getByRole('button', { name: 'Continue', exact: true }).click()
    await p.getByLabel('Name', { exact: true }).fill(name); await p.getByRole('button', { name: 'Continue', exact: true }).click(); await p.waitForFunction(() => !document.querySelector('.si'))
    return says
  }
  const boss = await person(); await boss.goto(`${page}#/me`); await boss.getByRole('link', { name: 'Rules', exact: true }).waitFor(); await shot(boss, 'sign-in')
  const [rules] = await Promise.all([boss.context().waitForEvent('page'), boss.getByRole('link', { name: 'Rules', exact: true }).click()]); await rules.waitForLoadState()
  const read = await rules.locator('main').innerText()
  ok('before anybody gives an address the rules can be read, with his name, the hours and the age in them', rules.url() === `https://${HOST}/terms` && ['Alex Example', '24 hours', 'at least 16', new Date(`${DAY}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })].every((w) => read.includes(w)) && !/\[\[|◇|\(Draft/.test(read), read.slice(0, 600)); await shot(rules, 'rules'); await rules.close()
  ok('he signs in by a code that came by mail, and accepts what he wrote', /at least 16/.test(await enter(boss, `alex@${DOMAIN}`, 'Alex Example')))
  const handle = await boss.evaluate(async () => (await (await fetch('/api/social/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).value.handle)
  typed('step 8, staff', block('SET staff = 1').map((l) => l.replace('yourusername', handle)))
  await boss.goto(`${page}#/me?privacy`); await boss.reload(); ok('and Settings has "Reports"', await boss.getByRole('link', { name: /Reports/ }).or(boss.getByRole('button', { name: /Reports/ })).first().waitFor().then(() => true, () => false)); await shot(boss, 'settings')

  // ---- step 9: the first backup
  type(`mkdir -p ~/pacer-copies/${NAME}/files`); type(as('rclone config create r2 s3 provider=Cloudflare access_key_id=x secret_access_key=y endpoint=https://x'))
  typed('step 9', block('d1 export', 'rclone sync', 'npm run away'), [, , /It is good/])
  const half = type(`npm run -s release -- ready ${NAME}`); ok('ready? Not yet: the alerts and who makes the backup', half.code === 1 && /The alerts on what is spent/.test(half.said) && /Who makes the backup/.test(half.said) && !/The address people will open/.test(half.said), half.said)
  await fill('those two', { 'The alerts on what is spent': '30 and 100 dollars; at the second I look whose films they are', 'Who makes the backup every day': 'I, in the evening, on the encrypted disk, and what is older than 30 days I delete' })
  const ready = type(`npm run -s release -- ready ${NAME}`)
  ok('ready for people he knows, and not for anybody: what is missing stands there', ready.code === 0 && /FOR PEOPLE YOU KNOW: READY,/.test(ready.said) && /FOR ANYBODY: NOT READY/.test(ready.said) && /Turnstile/.test(ready.said) && /knows the law/.test(ready.said), ready.said)

  // ---- the first stranger
  await eve.goto(page); await eve.getByRole('navigation').first().waitFor(); await shot(eve, 'a-stranger-comes'); const empty = await eve.getByRole('main').innerText()
  ok('a stranger finds an empty Pacer, and no invented drivers in it', !/Apex Otter|Kerb/.test(empty), empty.slice(0, 300))
  ok('and is asked for the same tick', /at least 16/.test(await enter(eve, 'eve@stranger.example.com', 'Eve Stranger')))
  const chosen = new Promise((yes) => eve.on('filechooser', (c) => yes(c.setFiles(['GX019001.MP4', 'GX029001.MP4'].map((f) => join(root, 'web/src/demux/fixtures', f))))))
  await eve.goto(page); await eve.locator('#nav .create').click(); await eve.locator('.crt-tile').first().click(); await chosen
  const first = eve.locator('dialog.debrief[open]'); await first.waitFor({ timeout: 90_000 }); await shot(eve, 'her-recording'); await first.getByRole('button', { name: 'Post this lap' }).click()
  await eve.getByRole('combobox', { name: 'Caption' }).fill('My first lap here'); await shot(eve, 'posting'); await eve.getByRole('dialog').getByRole('button', { name: /^(Next|Post)$/ }).click()
  const track = eve.getByRole('textbox', { name: "Track's name" }); if (await track.waitFor({ timeout: 5000 }).then(() => true, () => false)) { await track.fill('Example Ring'); await track.press('Enter') }
  ok('she posts her first lap', await eve.getByRole('article').filter({ hasText: 'My first lap here' }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false)); await shot(eve, 'posted')
  await boss.goto(page); await boss.reload(); ok('and he sees it on his page', await boss.getByText('My first lap here').first().waitFor().then(() => true, () => false)); await shot(boss, 'he-sees-it')
  ok('no error in any page', !errors.length, errors.join('\n'))
} catch (e) { bad++; console.log(`FAIL ${e.stack}`); if (existsSync(join(dir, `${NAME}.log`))) console.log(readFileSync(join(dir, `${NAME}.log`), 'utf8').slice(-1500)) } finally { await tidy() }
console.log(bad ? `\n${bad} not as it should be` : '\nall as it should be')
process.exit(bad ? 1 : 0)
