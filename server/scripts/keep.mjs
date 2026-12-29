// `node scripts/keep.mjs save <folder> | restore <folder> [--over] [--state <folder>]`: a copy of the local state, database and files, while the server is
// stopped. It has everybody's e-mail and messages in it: the folder is always named by hand, is its owner's alone to read, and is not under ~/Desktop.
import { createHash } from 'node:crypto'
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { BESIDE, databaseAt, open, servedBy, STATE, tables } from './state.mjs'

const args = process.argv.slice(2), i = args.indexOf('--state'), over = args.includes('--over'), named = args.filter((a, k) => !a.startsWith('--') && (i < 0 || k !== i + 1))
const stop = (why) => { console.error(why); process.exit(1) }
const [what, to] = named
if (!['save', 'restore'].includes(what) || !to || named.length > 2 || (i >= 0 && !args[i + 1]) || args.some((a) => a.startsWith('--') && !['--state', '--over'].includes(a))) stop('node scripts/keep.mjs save <folder> | restore <folder> [--over] [--state <folder>]')
/** The real place of a path, links followed as far as it exists. */
const real = (p) => { p = resolve(p); return existsSync(p) ? realpathSync(p) : join(real(dirname(p)), basename(p)) }
/** As a Mac's disk compares names: without case, and an accent is one however it is put together. */
const alike = (p) => p.normalize('NFC').toLowerCase() + sep, within = (a, b) => alike(a).startsWith(alike(b))
const kept = real(to), state = real(i < 0 ? STATE : args[i + 1]), LIST = 'kept.json'
for (const p of [kept, state]) if (within(p, real(join(homedir(), 'Desktop')))) stop('Not under ~/Desktop: that is not for this.')
if (within(kept, state) || within(state, kept)) stop('The copy and the state cannot be one inside the other.')
const s = servedBy(state)
if (s) stop(`A server is running on ${state} (port ${s.port}, process ${s.pid}). Stop it first.`)

const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !BESIDE.test(f.name)).map((f) => relative(dir, join(f.parentPath, f.name))).filter((f) => f !== LIST).sort()
/** A piece at a time: Node reads no file of 2 GB whole, and a database is that after some 400,000 laps (SRV-99). */
const hash = (f) => { const h = createHash('sha256'), fd = openSync(f, 'r'), part = Buffer.allocUnsafe(8 << 20); try { for (let n; (n = readSync(fd, part));) h.update(part.subarray(0, n)) } finally { closeSync(fd) } return h.digest('hex') }
const listOf = (dir, only = '') => Object.fromEntries(filesIn(dir).filter((f) => f.startsWith(only)).map((f) => [f, { bytes: statSync(join(dir, f)).size, sha256: hash(join(dir, f)) }]))
/** Every row counted, and SQLite's own look at the file, with room to look: with the 2 MB it takes by itself that was four minutes of a year's database, not one (SRV-99). `look`: once for a copy, at what will be restored. */
function counted(dir, look = true) {
  const file = databaseAt(dir)
  if (!file) stop(`There is no database in ${dir}.`)
  const names = tables(file).filter((t) => !/^(_cf_|sqlite_)/.test(t)), db = open(file)
  try {
    db.exec('PRAGMA cache_size = -500000; PRAGMA mmap_size = 30000000000')
    const { integrity_check: is } = look ? db.prepare('PRAGMA integrity_check').get() : { integrity_check: 'ok' }
    if (is !== 'ok') stop(`The database is damaged: ${is}\nSeen in ${dir}; where that is a copy just made, look at what it was made of.`)
    return Object.fromEntries(names.map((t) => [t, db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n]))
  } finally { db.close() }
}
/** What SQLite wrote beside its files goes into them, so that each is whole by itself. */
function settle(dir) {
  for (const f of filesIn(dir).filter((x) => x.endsWith('.sqlite'))) {
    const db = open(join(dir, f)), r = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()
    db.close()
    if (r.busy) stop(`${f} is in use. Is a server still running on it?`)
  }
}
const same = (a, b, line) => { if (JSON.stringify(a) !== JSON.stringify(b)) stop(`${line}\n${[...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).slice(0, 5).join('\n')}`) }
/** Said in the state itself, for #/staff?health (src/health.ts). One from before that has no place for it. */
const mark = (dir, k, v, at = Date.now()) => { const db = open(databaseAt(dir)); try { db.prepare('INSERT INTO upkeep (k, v, at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at').run(k, JSON.stringify(v), at) } catch (e) { if (!/no such table/.test(String(e))) throw e } finally { db.close() } }
const read = (dir) => { try { return JSON.parse(readFileSync(join(dir, LIST), 'utf8')) } catch { return stop(`${dir} is no copy made by this: it has no ${LIST} that can be read.`) } }
const said = (l) => `${Object.keys(l.files).length} files, ${(Object.values(l.files).reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1)} MB, ${l.rows.users} drivers, ${l.rows.laps} laps`
const empty = (dir) => !existsSync(dir) || !readdirSync(dir).some((f) => !BESIDE.test(f))

if (what === 'save') {
  if (!empty(kept)) stop(`${kept} is not empty. Name a new folder.`)
  if (!existsSync(join(state, 'v3'))) stop(`There is no state in ${state}.`)
  settle(state)
  const rows = counted(state, false)   // looked at below, in the copy: whatever befell it until then is seen there
  mkdirSync(kept, { recursive: true, mode: 0o700 })
  // One that is no good is not left lying about: everybody's messages are in it.
  process.once('exit', (code) => { if (code) rmSync(join(kept, 'v3'), { recursive: true, force: true }) })
  chmodSync(kept, 0o700)
  cpSync(join(state, 'v3'), join(kept, 'v3'), { recursive: true })
  same(counted(kept), rows, 'The copy has other rows than the state: it is no good.')
  settle(kept)
  const files = listOf(kept)
  same(files, listOf(state, 'v3'), 'The copy is not the same as the state: it is no good.')
  writeFileSync(join(kept, LIST), JSON.stringify({ at: new Date().toISOString(), rows, files }, null, 1))
  mark(state, 'backup', {})
  console.log(`Saved to ${kept}: ${said({ files, rows })}. Checked.`)
} else {
  const l = read(kept)
  same(listOf(kept), l.files, `${kept} is not as it was saved: a file is missing, changed or new.`)
  if (!empty(state) && !over) stop(`${state} is not empty. With --over what is there now is replaced, for good.`)
  // Beside it first, and looked at there: what is there now goes only when the new one is known to be whole.
  const next = `${state}.next`, last = `${state}.last`
  if (existsSync(next) || existsSync(last)) stop(`${next} or ${last} is left from a try that broke off. Look at them, and take them away.`)
  mkdirSync(next, { recursive: true, mode: 0o700 })
  cpSync(join(kept, 'v3'), join(next, 'v3'), { recursive: true })
  same(listOf(next), l.files, 'The files did not arrive as they were saved. Nothing was replaced.')
  same(counted(next), l.rows, 'The rows are not those that were saved. Nothing was replaced.')
  if (existsSync(state)) renameSync(state, last)
  renameSync(next, state)
  rmSync(last, { recursive: true, force: true })
  mark(state, 'restored', { of: Date.parse(l.at) })
  mark(state, 'backup', {}, Date.parse(l.at))
  console.log(`Restored to ${state}, as it was at ${l.at}: ${said(l)}. Checked.`)
}
