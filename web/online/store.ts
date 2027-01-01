// Stands in for src/community/store.ts in the online build: the same records in the same IndexedDB, on a shelf of their own for each person who signs in here,
// and those that are the page's own (keeps.ts `isKept`: the card for the next session, club days, letters ...) also on the server, so that they are on every
// device. A page reads and writes here and waits for nobody: what was written goes up a moment later, or when there is a line again. The later of two wins.
import type { Collection, Dump, Kept } from '../src/community/store'
import * as own from '../src/community/store'
import { SocialError } from '../src/social/contracts'
import { BATCH, BATCH_BYTES, LISTS, RECORD_MOST, isKept, type KeptRecord } from '../../server/src/keeps'
import { fits } from '../../server/src/follows'
import { mine, missed, onWho, who } from './seen'
import { ask } from './wire'

export { newId } from '../src/community/store'
export type { Collection, Dump, Kept }

// ---- each person's own shelf -----------------------------------------------------------------------------------------

/** A review that is not sent yet follows its writer, though the page takes it for this browser's own (SRV-18). */
const REVIEWS = 'my-reviews', AS: Record<string, string> = { '~review-drafts': REVIEWS }
/** `~name` stays with the browser, whoever it is; so the sign stands first here too. */
const shelfOf = (name: string, id: string): string => (name.startsWith('~') ? `~${id}|${name.slice(1)}` : `${id}|${name}`)
/** The name as the pages know it; null: another person's, or this file's own. */
function nameOf(shelf: string, id = mine()): string | null {
  const m = /^(~?)([^|]*)\|(.+)$/.exec(shelf)
  return !m || m[2] !== id || m[3]!.startsWith('%') ? null : m[1]! + m[3]!
}
const names = new Set<string>()
export const onKept: typeof own.onKept = (f) => own.onKept((all) => {
  // Without a shelf: said by `touch`, here or by the server.
  const some = all.flatMap((n) => (n.includes('|') ? nameOf(n) ?? [] : n))
  if (some.length) f(some)
})
export const touch = own.touch

/** What is still to go up, and how far down was read: under names no page can have. `no`: when the server would not take it. */
interface Due { id: string; c: string; rid: string; at: number; no?: number; /** Of a record with a list (keeps.ts `LISTS`): as it was before it was changed here. */ was?: Kept | null; /** As it went up since, without an answer: it may be there so. */ sent?: (Kept | null)[] }
const dueOf = (id: string): Collection<Due> => own.collection<Due>(`~${id}|%due`), readOf = (id: string): Collection<{ id: string; from: string }> => own.collection(`~${id}|%read`)
/** That a record is due is written with the record itself: a tab that closed between the two left one that never went up (SRV-87). */
const dueWith = (id: string): own.Beside => (shelf, ids, was) => {
  const c = nameOf(shelf, id), at = Date.now()
  return !id || !c || !isKept(c) ? [] : ids.map((rid) => ({ c: `~${id}|%due`, v: { id: `${c}|${rid}`, c, rid, at, ...(LISTS[c] && was !== undefined ? { was } : {}) } satisfies Due }))
}

export function collection<T extends Kept>(called: string): Collection<T> {
  const name = AS[called] ?? called
  names.add(name)
  const on = (id = mine()): Collection<T> => own.collection<T>(shelfOf(name, id), dueWith(id)), go = () => { if (who() && isKept(name)) soon() }
  return {
    name: called,
    get: (id) => on().get(id), list: () => on().list(),
    // Signing out ends what is not sent: a page that still writes as it goes keeps it for nobody (SRV-102).
    async put(...them) { if (missed()) return; await on().put(...them); go() },
    async change(rid, f) { if (missed()) return; const is = await on().change(rid, f); go(); return is },
    async remove(...ids) { if (missed()) return; await on().remove(...ids); go() },
  }
}

/** On the shelf of whose page this is, by its name; after signing out nothing is written there any more (mine.ts). */
export function atOnce<T extends Kept>(called: string): own.AtOnce<T> {
  const on = (): own.AtOnce<T> => own.atOnce<T>(shelfOf(AS[called] ?? called, mine()))
  return { get: (id) => (missed() ? undefined : on().get(id)), put: (v) => { if (!missed()) on().put(v) }, drop: (id) => { if (!missed()) on().drop(id) } }
}

export const dump = async (): Promise<Dump> => (await own.dump()).flatMap(({ c, v }) => { const name = nameOf(c); return name === null ? [] : [{ c: name, v }] })
export async function restore(all: Dump): Promise<Dump> {
  const id = mine(), fresh = (await own.restore(all.map(({ c, v }) => ({ c: shelfOf(c, id), v })), dueWith(id))).map(({ c, v }) => ({ c: nameOf(c, id)!, v }))
  if (id && fresh.length) soon()
  return fresh
}
export async function takeBack(all: Dump): Promise<void> { for (const { c, v } of all) await collection(c).remove(v.id) }
export async function wipe(by: string, but: readonly string[] = []): Promise<void> { for (const { c, v } of await dump()) if ((v as { by?: string }).by === by && !but.includes(c)) await collection(c).remove(v.id) }

// ---- up and down -------------------------------------------------------------------------------------------------------

const WAIT_MS = 800, AGAIN_MS = 60_000, REFUSED_MS = 864e5
let timer = 0, busy = false, once = false
function soon(ms = WAIT_MS): void { clearTimeout(timer); timer = window.setTimeout(() => void sync(), ms) }
/** Whatever is new on the server is asked for now. */
export const look = (): void => soon(0)
/** One at a time in this page; two tabs at once say the same thing twice, which changes nothing. */
async function sync(): Promise<void> {
  const id = who()
  if (!id || !navigator.onLine) return
  if (busy) { once = true; return }
  busy = true
  try {
    // Where the day has room for no more, what others of one's devices wrote comes all the same.
    const full = await up(id).then(() => false, (e: unknown) => { if (e instanceof SocialError && e.code === 'forbidden') return true; throw e })
    await down(id)
    for (const f of allHere) f(id)
    if (full) soon(AGAIN_MS * 60)
  } catch (e) {
    // Signed out, or another person signed in, or no line: what is due stays due.
    if (!(e instanceof SocialError)) console.error(e)
    if (!(e instanceof SocialError && e.code === 'signed-out')) soon(AGAIN_MS)
  } finally { busy = false; if (once) { once = false; soon() } }
}
/** An answer by voice waits on the device it was recorded on. */
const bare = (c: string, v: Kept | null): Kept | null => { if (c !== REVIEWS || !v) return v; const { talk: _, ...more } = v as Kept & { talk?: true }; return more }
const allHere = new Set<(id: string) => void>()
/** `f` hears that all the server has of this person is here. */
export const onDown = (f: (id: string) => void): void => void allHere.add(f)
/** Up with them. One that the server does not take, or has no room for, holds up no other: they go by halves until it stands alone, and it is asked about again when it is written again, or a day later. */
async function send(id: string, due: Collection<Due>, some: readonly { d: Due; r: KeptRecord }[]): Promise<void> {
  if (who() !== id) return
  // Written down before it goes: taken off again before the answer, a corner that had got there came back as if another device had put it on.
  for (const { d, r } of some) if (d.was !== undefined) await due.change(d.id, (now) => (now && !now.sent?.some((x) => JSON.stringify(x) === JSON.stringify(r.v)) ? { ...now, sent: [...now.sent ?? [], r.v as Kept | null].slice(-4) } : now))
  try { await ask('more/kept/put', [some.map((x) => x.r), id]) } catch (e) {
    if (!(e instanceof SocialError) || e.code !== 'invalid') throw e
    const half = some.length >> 1
    if (half) { await send(id, due, some.slice(0, half)); return send(id, due, some.slice(half)) }
    const { d } = some[0]!
    console.warn(`[store] ${d.c}: not kept on the server: ${e.message}`)
    await due.change(d.id, (now) => (now && now.at === d.at ? { ...now, no: Date.now() } : now))
    return
  }
  await done(due, some.map((x) => x.d), new Map(some.map((x) => [x.d.id, x.r.v as Kept | null])))
}
async function up(id: string): Promise<void> {
  const due = dueOf(id), all = (await due.list()).filter((d) => !d.no || Math.abs(Date.now() - d.no) > REFUSED_MS).sort((a, b) => a.at - b.at)
  for (let i = 0; i < all.length && who() === id;) {
    const some: { d: Due; r: KeptRecord }[] = []
    let bytes = 0
    for (; i < all.length && some.length < BATCH; i++) {
      const d = all[i]!, v = bare(d.c, (await own.collection(shelfOf(d.c, id)).get(d.rid)) ?? null), n = v ? new TextEncoder().encode(JSON.stringify(v)).length : 0
      if (n > RECORD_MOST || (v && fits(d.c, v) === false)) { console.warn(`[store] ${d.c}: a record (${n} bytes) stays in this browser`); await done(due, [d]); continue }
      if (some.length && bytes + n > BATCH_BYTES) break
      bytes += n
      some.push({ d, r: { c: d.c, id: d.rid, v, at: d.at, ...(d.was === undefined ? {} : { was: d.was }), ...(d.sent ? { sent: d.sent } : {}) } })
    }
    if (!some.length || who() !== id) continue
    await send(id, due, some)
  }
}
/** What was written again meanwhile is still due. */
const done = async (due: Collection<Due>, all: readonly Due[], sent?: ReadonlyMap<string, Kept | null>): Promise<void> => { for (const d of all) await due.change(d.id, (now) => (now && now.at !== d.at ? { ...now, ...(now.was === undefined || !sent ? {} : { was: sent.get(d.id) ?? null, sent: undefined }) } : undefined)) }
async function down(id: string): Promise<void> {
  const read = readOf(id)
  let at: string | null = (await read.get('from'))?.from ?? null
  for (;;) {
    const got: { records: KeptRecord[]; next: string | null; from: string | null } = await ask('more/kept/since', [at, id])
    if (who() !== id) return
    const due = new Map((await dueOf(id).list()).map((d) => [d.id, d.at]))
    for (const r of got.records) {
      if (who() !== id || missed()) return
      if (!isKept(r.c) || (due.get(`${r.c}|${r.id}`) ?? -1) >= r.at) continue
      const on = own.collection(shelfOf(r.c, id)), was = await on.get(r.id)
      if (r.v === null ? !was : JSON.stringify(bare(r.c, was ?? null)) === JSON.stringify(r.v)) continue
      // Written on this page since it was looked at: that is the later one, and goes up.
      const as = JSON.stringify(was), is = r.v === null ? undefined : { ...r.v as Kept, ...(r.c === REVIEWS && (was as { talk?: true } | undefined)?.talk ? { talk: true } : {}) }
      if ((await dueOf(id).get(`${r.c}|${r.id}`))?.at === due.get(`${r.c}|${r.id}`)) await on.change(r.id, (now) => (JSON.stringify(now) === as ? is : now))
    }
    at = got.next ?? got.from
    if (at) await read.put({ id: 'from', from: at })
    if (!got.next) return
  }
}
own.onKept((all) => { if (all.includes('kept')) soon(200) })
onWho(() => { own.touch(...names, 'activity', 'people'); soon(0) })
addEventListener('online', () => soon(0))
document.addEventListener('visibilitychange', () => { if (!document.hidden) soon() })
soon(1500)
