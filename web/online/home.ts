// Each person's own recordings, bests, saved tracks and marks on this device (SRV-18): src/store/db.ts keeps them in a database of theirs, `pacer@<id>`; the one
// called `pacer` is nobody's. What was opened there before anybody signed in goes to the first who does; laps from before there was a server wait there for whoever
// brings one first (bringing.ts).
// None of it is ever sent: it says where somebody drove, and what their files are called.
import type { Write } from '../src/store/db'
import type { PbRecord } from '../src/store/pbs'
import type { SessionRecord } from '../src/store/sessions'
import { owner } from './seen'

const NOBODY = 'pacer', of = (id: string): string => (id ? `${NOBODY}@${id}` : NOBODY)
export const home = (): string => of(owner())

const done = <T>(q: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
/** One that is there already; null: there is none, and none is made. */
const there = (name: string): Promise<IDBDatabase | null> => new Promise((ok) => {
  const q = indexedDB.open(name)
  q.onupgradeneeded = () => q.transaction!.abort()
  q.onerror = () => ok(null)
  q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); ok(q.result) }
})

/** The same recording, opened by nobody and by them: theirs, with what was added. */
function oneOf(is: SessionRecord, more: SessionRecord): SessionRecord {
  const marks = [...new Map([...(more.marks ?? []), ...(is.marks ?? [])].map((m) => [m.id, m])).values()], newer = more.savedAt > is.savedAt
  return { ...more, ...is, ...(newer ? { chapters: more.chapters, dir: more.dir, savedAt: more.savedAt } : {}), ...(marks.length ? { marks } : {}), cached: is.cached || more.cached }
}
function bestOf(is: PbRecord, more: PbRecord): PbRecord {
  const rows = [...(is.rows ?? []), ...(more.rows ?? []).filter((r) => !(is.rows ?? []).some((x) => x.key === r.key && x.startMs === r.startMs))], q = more.timeS < is.timeS ? more : is
  return { ...q, ...(rows.length ? { rows } : {}) }
}
const STORES = ['sessions', 'pbs', 'social', 'cache'] as const satisfies readonly NonNullable<Write['store']>[]
/** Of the social store, what is about recordings and not a lap that was shared. */
const OWN = /^(circuit|focus|from):/
/** Moves what is nobody's into `db`, a record at a time: there first, and only then away from here, so that a page closed between the two loses nothing. */
export async function settle(db: IDBDatabase, laps = false): Promise<void> {
  if (!db.name.includes('@')) return
  const go = async (): Promise<void> => {
    const from = await there(NOBODY)
    if (!from) return
    try {
      for (const s of STORES) {
        if (!from.objectStoreNames.contains(s)) continue
        for (const key of await done(from.transaction(s).objectStore(s).getAllKeys())) {
          if (s === 'social' && !laps && !OWN.test(String(key))) continue
          const v = await done<unknown>(from.transaction(s).objectStore(s).get(key))
          if (v === undefined) continue
          const tx = db.transaction(s, 'readwrite'), to = tx.objectStore(s), q = to.get(key), end = new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error) })
          q.onsuccess = () => {
            const was = q.result as unknown
            if (was === undefined) to.put(v)
            else if (s === 'sessions') to.put(oneOf(was as SessionRecord, v as SessionRecord))
            else if (s === 'pbs') to.put(bestOf(was as PbRecord, v as PbRecord))
          }
          await end
          await done(from.transaction(s, 'readwrite').objectStore(s).delete(key))
        }
      }
    } finally { from.close() }
  }
  // It is tried again when the page is next opened: what did not come is still there.
  await (navigator.locks ? navigator.locks.request('pacer-home', go) : go()).catch((e: unknown) => console.warn('[home]', e))
}

/** The laps from before a server, all of them, with who drove and what was said: this person has begun to bring them. */
export async function claim(): Promise<void> { const db = await there(home()); if (db) { await settle(db, true); db.close() } }
/** Of those that are nobody's yet: under this key, or in this range. */
export async function unclaimed<T>(q: string | IDBKeyRange): Promise<T[]> {
  const db = owner() ? await there(NOBODY) : null
  try { return db?.objectStoreNames.contains('social') ? await done<T[]>(db.transaction('social').objectStore('social').getAll(q)) : [] } finally { db?.close() }
}

/** The laps of everybody else in this browser, whose videos no clean-up may take for nobody's; null: this browser does not say who there is. */
export async function elsewhere(): Promise<Set<string> | null> {
  const all = await indexedDB.databases?.().catch(() => null), out = new Set<string>()
  if (!all) return null
  for (const { name = '' } of all) {
    if (!/^pacer(@|$)/.test(name) || name === home()) continue
    const db = await there(name)
    if (db?.objectStoreNames.contains('social')) for (const k of await done(db.transaction('social').objectStore('social').getAllKeys(IDBKeyRange.bound('post:', 'post;')))) out.add(String(k).slice(5))
    db?.close()
  }
  return out
}

/** Their account is closed: what was theirs on this device goes too. They were told, and asked to save a backup first (leave.tsx). */
export async function forget(id: string): Promise<void> {
  if (!id) return
  for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('pacer.') && k.endsWith(`:${id}`)) s.removeItem(k)   // whatever is kept by whose it is: named one by one, what they compared was left out
  beside(id)
  await new Promise<void>((ok) => { const q = indexedDB.deleteDatabase(of(id)); q.onsuccess = q.onerror = q.onblocked = () => ok() })
  await records([[`${id}|`], [`${id}|\uffff`]], [[`~${id}|`], [`~${id}|\uffff`]])
}
/** And what lies beside those records for the moment (store.ts atOnce). */
function beside(id: string): void { try { for (const k of Object.keys(localStorage)) if (k.startsWith(`pacer.at-once.${id}|`) || k.startsWith(`pacer.at-once.~${id}|`)) localStorage.removeItem(k) } catch { /* storage off: nothing lies there */ } }
/** Out of what the pages keep of a person (store.ts), from one key to another. */
async function records(...of: [string[], string[]][]): Promise<void> {
  const db = await there('pacer-community')
  if (!db) return
  const tx = db.transaction('records', 'readwrite')
  for (const [from, to] of of) tx.objectStore('records').delete(IDBKeyRange.bound(from, to))
  await new Promise<void>((ok) => { tx.oncomplete = tx.onabort = () => ok() })
  db.close()
}
/** They sign out: half a message goes from this browser (SRV-102.30), and half a review, and what was said over two laps and not sent (SRV-98.42). What the server has of it comes again with them, for all is read anew then; and that it is gone here is not said there. */
export const noDrafts = (id = owner()): Promise<void> => (beside(id), records(...['my-drafts', 'my-reviews'].flatMap((c): [string[], string[]][] => [[[`${id}|${c}`], [`${id}|${c}\uffff`]], [[`~${id}|%due`, `${c}|`], [`~${id}|%due`, `${c}|\uffff`]]]), [[`~${id}|talk-drafts`], [`~${id}|talk-drafts\uffff`]], [[`~${id}|%read`], [`~${id}|%read\uffff`]], /* what somebody else advised them, in their words */ [[`~${id}|last-came`], [`~${id}|last-came\uffff`]]))
/** The recordings of everybody else in this browser, whose films no clean-up may take for nobody's; null: this browser does not say who there is. */
export async function otherRecordings(): Promise<SessionRecord[] | null> {
  const all = await indexedDB.databases?.().catch(() => null), out: SessionRecord[] = []
  if (!all) return null
  for (const { name = '' } of all) {
    if (!/^pacer(@|$)/.test(name) || name === home()) continue
    const db = await there(name)
    if (!db) return null   // it is there, and does not open: whose films those are is not known
    if (db.objectStoreNames.contains('sessions')) out.push(...await done<SessionRecord[]>(db.transaction('sessions').objectStore('sessions').getAll()))
    db.close()
  }
  return out
}
