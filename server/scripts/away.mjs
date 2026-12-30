// `npm run away -- <export.sql> [--files <folder>] --state <new folder>`: a backup that was taken off Cloudflare (docs/DEPLOY.md, section 7), read back on this machine and looked at, before anybody needs it (SRV-102).
// <export.sql> is what `wrangler d1 export --remote --output` wrote, --files the folder the bucket was copied to. The new folder is a state as every other here: `npm run dev -- --no-seed --port 8791 --state <new folder>` shows it.
// It holds everybody's address and messages: keep both as you keep those, and delete them when you have looked. Nothing leaves this machine.
import { spawnSync } from 'node:child_process'
import { chmodSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { tables } from './state.mjs'

const args = process.argv.slice(2), of = (a) => (args.includes(a) ? args[args.indexOf(a) + 1] : undefined), file = args.find((a, i) => !a.startsWith('--') && !['--state', '--files'].includes(args[i - 1])), state = of('--state') && resolve(of('--state')), from = of('--files') && resolve(of('--files')), here = fileURLToPath(new URL('..', import.meta.url))
const stop = (why) => { console.error(why); process.exit(1) }
for (const [x, what] of [[file, 'export'], [from, 'folder of files']]) if (x && !existsSync(x)) stop(`There is no ${what} at ${x}.`)
if (!file || !state) stop('npm run away -- <export.sql> [--files <folder>] --state <new folder>')
if (`${state}/`.normalize('NFC').toLowerCase().startsWith(`${join(homedir(), 'Desktop')}/`.normalize('NFC').toLowerCase())) stop('Not under ~/Desktop: that is not for this.')
if (existsSync(state) && readdirSync(state).length) stop(`${state} is not empty. Name a new folder.`)
let bad = 0
const ok = (line, is, why = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${line}${!is && why ? `\n       ${why}` : ''}`) }

mkdirSync(state, { recursive: true, mode: 0o700 }); chmodSync(state, 0o700)
/** What D1 takes in one statement, in bytes: one that is longer is exported and cannot be brought in again. */
const MOST = 100_000
/** The statements of a file, one after another: it may be larger than what fits in the memory. In quotes and comments a semicolon ends nothing, and within a trigger only its END does. */
const whole = (q) => { if (!/\bEND\s*;$/i.test(q)) return false; try { db.prepare(q); return true } catch (e) { return !/incomplete input/.test(e.message) } }   // a CASE in it ends so too
async function* statements(path) {
  let s = '', at = 0, quote = '', begun = 0
  for await (const part of createReadStream(path, { encoding: 'utf8', highWaterMark: 1 << 20 })) {
    s += part
    for (;;) {
      if (quote) { const i = s.indexOf(quote, at); if (i < 0) { at = s.length; break } at = i + quote.length; quote = ''; continue }
      const m = /'|"|--|\/\*|;/g; m.lastIndex = at
      const x = m.exec(s)
      // The last sign may be half of one of two.
      if (!x || x.index >= s.length - 1) { at = Math.max(at, x ? x.index : s.length - 1); break }
      at = x.index + x[0].length
      if (x[0] !== ';') { quote = { "'": "'", '"': '"', '--': '\n', '/*': '*/' }[x[0]]; continue }
      const one = s.slice(begun, at)
      if (/^\s*CREATE\s+TRIGGER\b/i.test(one) && !whole(one)) continue
      yield one
      s = s.slice(at); at = 0; begun = 0
    }
  }
  if (s.trim()) yield s
}
const wrangler = join(here, 'node_modules/.bin/wrangler')
const made = spawnSync(wrangler, ['d1', 'execute', 'pacer', '--local', '--persist-to', state, '--command', 'CREATE TABLE beginning (n)'], { cwd: here, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_HIDE_BANNER: 'true' } })
if (made.status) stop(made.stderr)
const home = join(state, 'v3/d1/miniflare-D1DatabaseObject'), at = readdirSync(home).filter((f) => f.endsWith('.sqlite')).map((f) => join(home, f)).find((f) => tables(f).includes('beginning')), db = new DatabaseSync(at)
db.exec('PRAGMA foreign_keys = OFF; PRAGMA cache_size = -500000; DROP TABLE beginning; BEGIN')
let n = 0, long = []
try { for await (const q of statements(file)) { if (/^\s*PRAGMA\b/i.test(q) || !q.trim()) continue; const b = Buffer.byteLength(q); if (b > MOST) long.push(`${/"(\w+)"/.exec(q)?.[1] ?? q.slice(0, 40)}: ${b} bytes`); db.exec(q); n++ } db.exec('COMMIT') } catch (e) { stop(`FAIL the export cannot be read, after ${n} statements: ${e.message}. It may have broken off on its way: take it once more.`) }
const one = (q, ...a) => db.prepare(q).get(...a), names = tables(at)
ok(`read: ${n} statements`, names.includes('users') && names.includes('laps'), 'it has no drivers and no laps: is it this database?')
if (bad) process.exit(1)
ok('whole, by SQLite\'s own look, and every row has what it hangs on', one('PRAGMA integrity_check').integrity_check === 'ok' && !db.prepare('PRAGMA foreign_key_check').all().length)
ok('each row of it could be brought into D1 again', !long.length, `D1 takes no statement of more than ${MOST} bytes: ${long.slice(0, 5).join('; ')}. The export says each row in one. Keep Time Travel for these, or cut them by hand`)
const mine = readdirSync(join(here, 'migrations')).filter((f) => f.endsWith('.sql')), had = db.prepare('SELECT name FROM d1_migrations').all().map((r) => r.name), newer = had.filter((x) => !mine.includes(x)), older = mine.filter((x) => !had.includes(x))
ok(`its tables are of the version here${older.length ? `, but for ${older.length} migrations, which are brought in as it starts` : ''}`, !newer.length, `it is newer than this checkout: ${newer.join(', ')}. Take the version it was made with`)
const count = (t, w = '1') => (names.includes(t) ? one(`SELECT COUNT(*) AS n FROM "${t}" WHERE ${w}`).n : 0), leaves = db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'leaves_at')
console.log(`     ${count('users')} drivers${leaves ? ` (${count('users', 'leaves_at IS NOT NULL')} of them closed, and nobody sees them)` : ''}, ${count('laps')} laps, ${count('comments')} comments, ${count('messages')} messages, ${count('clubs')} clubs, ${count('days')} race days`)
const files = db.prepare('SELECT key, size, type FROM blobs WHERE used_by IS NOT NULL ORDER BY key').all()
if (!from) console.log(`     ${files.length} files belong to it, ${(files.reduce((s, f) => s + f.size, 0) / 1e6).toFixed(1)} MB; without --files none was looked for`)
else {
  const less = files.filter((f) => !existsSync(join(from, f.key))), other = files.filter((f) => !less.includes(f) && statSync(join(from, f.key)).size !== f.size)
  ok(`${files.length - less.length} of ${files.length} files are there, each as long as it was`, !less.length && !other.length, [...less.map((f) => `missing: ${f.key}`), ...other.map((f) => `of another length: ${f.key}`)].slice(0, 6).join('\n       '))
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'   // it tells nobody that it runs (SRV-102.31)
  const p = await getPlatformProxy({ configPath: join(here, 'wrangler.jsonc'), persist: { path: join(state, 'v3') }, remoteBindings: false })
  try {
    for (const f of files) if (!less.includes(f)) await p.env.MEDIA.put(f.key, readFileSync(join(from, f.key)))
    // Who has closed the account since the copy was made is noted beside the files (src/domains/account/leave.ts).
    if (existsSync(join(from, 'left'))) for (const f of readdirSync(join(from, 'left'), { recursive: true, withFileTypes: true })) if (f.isFile()) await p.env.MEDIA.put(`left/${join(f.parentPath, f.name).slice(join(from, 'left').length + 1)}`, '')
  } finally { await p.dispose() }
}
// So that who has closed it since is looked for at the first clean-up, and the files are held against their rows.
if (names.includes('upkeep')) db.exec(`INSERT INTO upkeep (k, v, at) VALUES ('restored', '${JSON.stringify({ of: Math.round(statSync(file).mtimeMs) })}', ${Date.now()}) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at; DELETE FROM upkeep WHERE k IN ('sweep', 'cron')`)
db.close()
console.log(bad ? `\n${bad} not as it should be.` : `\nIt is good. To see it: npm run dev -- --no-seed --port 8791 --state ${state}\nThen delete that folder.`)
process.exit(bad ? 1 : 0)
