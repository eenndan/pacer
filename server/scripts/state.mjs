// The state of a local server on disk, for the scripts beside it: which folder, whether a server is on it, and its database, without the network.
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const server = fileURLToPath(new URL('..', import.meta.url)), spot = (port) => join(server, `.wrangler/state-at-${port}`)
export const STATE = join(server, '.state')
/** What a Mac lays into a folder that somebody looked at, or on a disk that is not its own: it is nobody's. */
export const BESIDE = /^(\.DS_Store|\._.*)$/
/** dev.mjs says where it is: in the state itself, and by its port, so that `npm run try` finds the state of the server it asks. */
export function serving(state, port) {
  mkdirSync(join(server, '.wrangler'), { recursive: true })
  mkdirSync(state, { recursive: true })
  writeFileSync(spot(port), resolve(state))
  writeFileSync(join(state, 'serving.json'), JSON.stringify({ pid: process.pid, port, commit: spawnSync('git', ['-C', server, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || undefined }))   // the version: for update.mjs
}
/** The state of the server at `base`: PACER_STATE, or what dev.mjs said, or the usual one. */
export function stateOf(base) {
  const at = spot(new URL(base).port || '80')
  return process.env.PACER_STATE ?? (existsSync(at) ? readFileSync(at, 'utf8') : STATE)
}
/** The server that is on this state now, if one is. */
export function servedBy(state) {
  try { const s = JSON.parse(readFileSync(join(state, 'serving.json'), 'utf8')); process.kill(s.pid, 0); return s } catch { return null }
}
/** The version that was on it last, where it said so (since SRV-102). */
export const lastOn = (state) => { try { return JSON.parse(readFileSync(join(state, 'serving.json'), 'utf8')).commit ?? null } catch { return null } }
/** The file of the one database in `state`: the folder also has the simulator's own. */
export function databaseAt(state) {
  const dir = join(state, 'v3/d1/miniflare-D1DatabaseObject')
  return (existsSync(dir) ? readdirSync(dir) : []).filter((f) => f.endsWith('.sqlite') && !BESIDE.test(f)).map((f) => join(dir, f)).find((f) => tables(f).includes('users')) ?? null
}
export function open(file, readOnly = false) {
  const db = new DatabaseSync(file, { readOnly })
  db.exec('PRAGMA busy_timeout = 10000')
  return db
}
export function tables(file) {
  const db = open(file)
  try { return db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name) } finally { db.close() }
}
