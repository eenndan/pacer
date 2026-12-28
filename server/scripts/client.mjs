// Asks a running server as somebody, for trying things: `const a = await as('amy_test'); await a.ask('social/feed', null, { trackId })`.
// `a.fails('invalid', 'social/share', {})` answers whether it was refused so. `a.put(bytes)` sends a file ahead: give its answer as an argument.
import { readFileSync } from 'node:fs'

export const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787'
/** An address of its own for every run, as Cloudflare would name it: limits by address then do not add up over runs. */
const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`
/** `had`: a cookie from before, as a browser has it that was not told of anything. `at`: another address on the net than this run's. */
export async function as(handle, had = '', at = from) {
  let cookie = had
  const beside = new Map()   // what it keeps besides the session: that it was here before (src/session.ts `know`)
  const go = async (path, init) => {
    const r = await fetch(BASE + path, { ...init, headers: { Origin: BASE, 'CF-Connecting-IP': at, ...(cookie || beside.size ? { Cookie: [cookie, ...beside.values()].filter(Boolean).join('; ') } : {}), ...init?.headers } })
    for (const c of r.headers.getSetCookie()) { const pair = c.split(';')[0]; if (/pacer_session=/.test(pair)) cookie = pair; else beside.set(pair.split('=')[0], pair) }
    return r
  }
  const once = async (path, ...args) => (await go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) })).json()
  // Everybody signed out here has one address, and its questions a minute are counted (src/index.ts): told so, the next minute is waited for, once.
  const raw = async (path, ...args) => { const a = await once(path, ...args); if (a.error?.code !== 'unavailable' || !a.error.message.startsWith('That was a lot at once')) return a; await new Promise((r) => setTimeout(r, 6e4 - (Date.now() % 6e4) + 500)); return once(path, ...args) }
  const ask = async (path, ...args) => { const a = await raw(path, ...args); if (a.error) throw Object.assign(new Error(`${path}: ${a.error.code}: ${a.error.message} (asked by ${handle ?? 'nobody'}: ${JSON.stringify(args).slice(0, 200)})`), { code: a.error.code }); return a.value }
  const me = { ask, raw, once, go, cookie: () => cookie, fails: async (code, path, ...args) => { const is = (await raw(path, ...args)).error; if (is?.code !== code) console.log(`     ${path} was to be ${code}: ${is ? `${is.code}, ${is.message}` : 'answered'}`); return is?.code === code },
    put: async (bytes) => { const a = await (await go('/api/blob', { method: 'PUT', body: bytes })).json(); if (a.error) throw new Error(a.error.message); return { $blob: a.value.key } } }
  if (handle) await ask('more/account/local', handle)
  return me
}
/** A lap of the sample's (scripts/seed.ts), for what is said and counted on one: the newest in the feed is another part's, who may take it away meanwhile. */
export const sampleLap = async (n) => (await as()).ask('social/post', `s${n}`)
/** A lap of the sample's with a drive in it that another can be shared from. The newest in the feed is not that: while all parts run it may be one another part laid into the
 *  store by itself, with a time that is not its drive's, on a track of its own, whose tables then have a lap nobody there knows of (SRV-77). */
export const sampleDrive = async () => { for (let n = 1; ; n++) { const l = await sampleLap(n); if (!l.trace.logger) return l } }
/** Two of the sample's laps, the slower first, by two drivers at one track in one class. Who asks for another `n` has other drivers: one part's block one another for a while, and
 *  to a part with the same two that looked like a fault (SRV-77). So it was with `social/telemetry: not-found` on a lap just shared (SRV-84): study.mjs took laps_bob and laps_dan for its two out of the feed, and one blocked the other while laps.mjs asked. Asked for by number: in the feed of a store that was checked often they are far down. */
export async function samplePair(n = 0) {
  const all = (await Promise.all(Array.from({ length: 60 }, (_, i) => sampleLap(i + 1).catch(() => null)))).filter((l) => l?.track), used = new Set()
  for (const a of all) {
    const b = !used.has(a.author.id) && all.find((x) => x.track.id === a.track.id && x.vehicleClass === a.vehicleClass && x.author.id !== a.author.id && !used.has(x.author.id) && x.lapTimeS < a.lapTimeS)
    if (b && n-- === 0) return [a, b]
    if (b) used.add(a.author.id).add(b.author.id)
  }
  throw new Error('The sample has no such two laps.')
}
/** What somebody shut out, or who refused the texts, may still ask. */
const NARROW = new Set(['takeOut', 'object', 'close', 'comeBack', 'sendCode', 'enterCode', 'enterPasskey', 'passkeyChallenge', 'accept', 'refuse', 'local', 'outbox', 'state'].map((m) => `more/account/${m}`).concat('social/signOut'))
/** Every other question there is (src/methods.ts), asked with `arg` by `who` and by somebody signed out: `odd` are those answered differently. */
export async function asNobody(who, arg) {
  const src = readFileSync(new URL('../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
  new Function('out', src)(out)
  const all = [...Object.keys(out.SOCIAL).map((m) => `social/${m}`), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.keys(t).map((m) => `${k}/${a}/${m}`)))].filter((p) => !NARROW.has(p)), nobody = await as(), odd = []
  // Others write meanwhile, so an answer may move between the two that ask: one that is really another stays so, however often it is asked for.
  const alike = async (p) => { for (let n = 0; n < 4; n++) { const [x, y] = await Promise.all([who.raw(p, arg), nobody.raw(p, arg)]); if (JSON.stringify(x) === JSON.stringify(y)) return true } return false }
  for (const p of all) if (!(await alike(p))) odd.push(p)
  if (odd.length) console.log(`     ${odd.join(' ')}`)
  return { odd, of: all.length }
}
/** What somebody may do so often in a minute, an hour or a day is counted by the clock and begins anew at each full one (src/limit.ts): a check that counts across it is red without a fault
 *  (`told` at 18:00 on GitHub). Where the one it is has fewer than `s` seconds left, the next is waited for. As many as what is counted may take on a busy machine. */
export const unbroken = async (ms, s) => { const left = ms - (Date.now() % ms); if (left < s * 1000) { console.log(`     ${Math.ceil(left / 1000)} s to the next full ${ms === 864e5 ? 'day' : ms === 36e5 ? 'hour' : 'minute'}: waited for`); await new Promise((r) => setTimeout(r, left + 200)) } }
/** The clean-up (src/cron.ts), and its end, however busy the machine is: it says so last of all. */
export async function cron() {
  const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, from = Date.now()
  await fetch(`${BASE}/__scheduled?cron=*`)
  const ended = async () => (await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: `SELECT 1 FROM upkeep WHERE k = 'cron' AND at >= ${from}` }) })).json()).result[0].results.rows.length > 0
  for (let i = 0; i < 300 && !(await ended()); i++) await new Promise((r) => setTimeout(r, 200))
}
/** These accounts are a month old: those of the first days may do less (src/limit.ts). Straight into this machine's own store. */
export async function monthOld(...who) {
  const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, ids = await Promise.all(who.map(async (w) => (await w.ask('social/me')).id))
  const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: `UPDATE users SET created_at = ${Date.now() - 30 * 864e5} WHERE id IN (${ids.map((x) => `'${x}'`).join()})` }) })).json()
  if (!a.success) throw new Error(a.errors[0].message)
}
let bad = 0
export const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
export const done = () => process.exit(bad ? 1 : 0)
/** All that was reported, open or settled, page by page: the open ones begin with those that wait the longest. */
export async function reportsOf(staff, done) { const all = []; for (let at = null, n = 0; n < 200; n++) { const p = await staff.ask('more/staff/reports', at, done); all.push(...p.items); if (!(at = p.next)) break } return all }
