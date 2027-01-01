// Small records of the community's features (WEB-204), in an IndexedDB database of their own, `pacer-community`: a feature names a collection
// and needs no shared file, no version raised and no list of kinds. What laps, people and comments are stays in social/localApi.ts.
//
// Keep ids, never copies of laps or people: they are looked up when read (reader.ts), so that what was deleted, closed or blocked is gone here too.
// Keep `by`, the reader's id, in what a person did: `?social-as=` reads the same store as somebody else.
import { SocialError } from '../social/contracts'

/** What a record needs. */
export interface Kept { id: string }
interface Row { c: string; id: string; v: Kept }

const NAME = 'pacer-community', STORE = 'records'
let opening: Promise<IDBDatabase> | null = null, here: IDBDatabase | null = null
function open(): Promise<IDBDatabase> {
  if (opening) return opening
  opening = new Promise<IDBDatabase>((ok, no) => {
    if (typeof indexedDB === 'undefined') return no(new Error('no IndexedDB'))
    const q = indexedDB.open(NAME, 1)
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: ['c', 'id'] })
    q.onsuccess = () => {
      const db = q.result
      db.onversionchange = () => { db.close(); opening = here = null }
      db.onclose = () => (opening = here = null)
      here = db
      ok(db)
    }
    q.onerror = () => no(q.error)
  })
  opening.catch(() => (opening = null))
  return opening
}
const of = (c: string): IDBKeyRange => IDBKeyRange.bound([c], [c, []])
const done = <T>(q: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
/** Storage off (a private window, say): there is nothing to read, and only a write says so. */
const read = async <T>(f: (s: IDBObjectStore) => IDBRequest<T>, none: T): Promise<T> => open().then((db) => done(f(db.transaction(STORE).objectStore(STORE))), () => none)
/** `whole`: all of it is asked for by `f` itself, and nothing by an answer. Then it is begun in this very moment and ended with it: a transaction that waits for its answers is dropped with the page, and a note that was added as the page was loaded
 *  anew, or its tab closed, was gone (12 of 12 in the same moment, 9 of 12 with the tab: SRV-97.35). */
async function write(f: (s: IDBObjectStore) => void, whole = false): Promise<void> {
  try {
    const tx = (here ?? await open()).transaction(STORE, 'readwrite')
    await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error); f(tx.objectStore(STORE)); if (whole) tx.commit?.() })
  } catch (e) {
    // A full disk is told of where it was written, and is no fault of the page; and without an error it was undone by whoever changes it (`change`), who says why.
    if (e && (e as Error).name !== 'QuotaExceededError') console.error(e)
    throw new SocialError('unavailable', "This browser didn't keep that. Its storage may be off or full.")
  }
}

// ---- who listens ----------------------------------------------------------------------------------------

type Heard = (names: readonly string[]) => void
const heard = new Set<Heard>()
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pacer.community')
const say = (names: readonly string[]): void => { for (const f of [...heard]) f(names) }
tabs?.addEventListener('message', (e: MessageEvent<string[]>) => say(e.data))
/** `f` hears which collections changed, here or in another tab. Answers with how to stop. */
export function onKept(f: Heard): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}
/** Says that a collection changed: this tab alone, unless something was written. */
export const touch = (...names: string[]): void => say(names)
const wrote = (...names: string[]): void => { say(names); tabs?.postMessage(names) }

// ---- a collection ---------------------------------------------------------------------------------------

export interface Collection<T extends Kept> {
  readonly name: string
  get(id: string): Promise<T | undefined>
  /** All of it, by id. */
  list(): Promise<T[]>
  put(...them: T[]): Promise<void>
  /** Reads and writes in one transaction, so nothing another tab does comes between. `f` gets what is there and answers with what is to be:
   *  undefined takes it away. What `f` throws undoes it. */
  change(id: string, f: (was: T | undefined) => T | undefined): Promise<T | undefined>
  /** One that is not there is no error. */
  remove(...ids: string[]): Promise<void>
}
/** What is written along with these records, in the one transaction: both are kept, or neither (online/store.ts). `was`: what the one that is changed was before; undefined: nobody looked. */
export type Beside = (c: string, ids: readonly string[], was?: Kept | null) => Dump
/** A note of what is still to go up says what the record was before the first change that did not (`was`): a second one does not say it anew. */
const along = (s: IDBObjectStore, all: Dump = []): void => { for (const { c, v } of all) {
  if (!('was' in v)) { s.put({ c, id: v.id, v } satisfies Row); continue }
  const q = s.get([c, v.id])
  q.onsuccess = () => { const had = (q.result as Row | undefined)?.v as { was?: unknown; sent?: unknown } | undefined, { was, ...more } = v as Kept & { was?: unknown }; s.put({ c, id: v.id, v: had ? { ...more, ...(had.was === undefined ? {} : { was: had.was }), ...(had.sent === undefined ? {} : { sent: had.sent }) } : { ...more, was } } as Row) }
} }
export function collection<T extends Kept>(name: string, beside?: Beside): Collection<T> {
  return {
    name,
    get: (id) => read<Row | undefined>((s) => s.get([name, id]), undefined).then((r) => r?.v as T | undefined),
    list: () => read<Row[]>((s) => s.getAll(of(name)), []).then((all) => all.map((r) => r.v as T)),
    async put(...them) { await write((s) => { for (const v of them) s.put({ c: name, id: v.id, v } satisfies Row); along(s, beside?.(name, them.map((v) => v.id))) }, true); wrote(name) },
    async change(id, f) {
      let is: T | undefined, why: unknown
      await write((s) => {
        const q = s.get([name, id])
        q.onsuccess = () => {
          try { is = f((q.result as Row | undefined)?.v as T | undefined) } catch (e) { why = e; return s.transaction.abort() }
          if (is) s.put({ c: name, id, v: is } satisfies Row)
          else s.delete([name, id])
          along(s, beside?.(name, [id], (q.result as Row | undefined)?.v ?? null))
        }
      }).catch((e: unknown) => { throw why ?? e })
      wrote(name)
      return is
    },
    // Nothing to take away is no write, and where no such store can be (the reference server, in Node) there is nothing (WEB-279).
    async remove(...ids) { if (!ids.length || typeof indexedDB === 'undefined') return; await write((s) => { for (const id of ids) s.delete([name, id]); along(s, beside?.(name, ids)) }, true); wrote(name) },
  }
}

// ---- written before the page can go -----------------------------------------------------------------------

/** Words that nobody else has yet, beside their record: in localStorage, which is written in the very moment. A page that is loaded anew or closed takes what the store above has not finished with it (SRV-97.35). `drop`ped once that has it, so it is
 *  there for some milliseconds, and what is found there is always newer. */
export interface AtOnce<T extends Kept> { get(id: string): T | undefined; put(v: T): void; drop(id: string): void }
const AT_ONCE = 'pacer.at-once.'
export function atOnce<T extends Kept>(name: string): AtOnce<T> {
  const key = (id: string): string => `${AT_ONCE}${name} ${id}`
  return {
    get: (id) => { try { return (JSON.parse(localStorage.getItem(key(id)) ?? 'null') as T | null) ?? undefined } catch { return undefined } },
    put: (v) => { try { localStorage.setItem(key(v.id), JSON.stringify(v)) } catch { /* storage off or full: the store above has it in a moment */ } },
    drop: (id) => { try { localStorage.removeItem(key(id)) } catch { /* it was never there */ } },
  }
}

/** A new id: `an-3f…`. A `key` (KEY_RE) makes a repeated request the same record. */
export const newId = (prefix: string, key?: string): string => `${prefix}-${key ?? crypto.randomUUID()}`

// ---- all of it at once: the backup, and "Delete everything I shared" ----------------------------------------

export type Dump = { c: string; v: Kept }[]
/** Collections whose name begins with `~` are this browser's own notes (what was seen, what was worked out): in no backup.
 *  What comes back out of one goes through shape.ts. */
export const dump = async (): Promise<Dump> => (await read<Row[]>((s) => s.getAll(), [])).filter((r) => !r.c.startsWith('~')).map(({ c, v }) => ({ c, v }))
/** Adds what is not there; what is stays, also what another tab writes meanwhile (WEB-261): each is asked for in the transaction that adds it.
 *  Answers with those that were added. */
export async function restore(all: Dump, beside?: Beside): Promise<Dump> {
  const fresh: Dump = []
  if (all.length) await write((s) => { for (const r of all) { const q = s.getKey([r.c, r.v.id]); q.onsuccess = () => { if (q.result === undefined) { s.put({ c: r.c, id: r.v.id, v: r.v } satisfies Row); along(s, beside?.(r.c, [r.v.id])); fresh.push(r) } } } })
  if (fresh.length) wrote(...new Set(fresh.map((r) => r.c)))
  return fresh
}
/** Takes away what `restore` added: the rest of the backup could not be kept. */
export async function takeBack(all: Dump): Promise<void> {
  if (all.length) { await write((s) => { for (const { c, v } of all) s.delete([c, v.id]) }); wrote(...new Set(all.map((r) => r.c))) }
}
/** What one person did, all of it but for the collections `but`: `by` in a record. The browser's own notes go too. */
export async function wipe(by: string, but: readonly string[] = []): Promise<void> {
  const mine = (await read<Row[]>((s) => s.getAll(), [])).filter((r) => (r.v as { by?: string }).by === by && !but.includes(r.c))
  if (mine.length) { await write((s) => { for (const r of mine) s.delete([r.c, r.id]) }); wrote(...new Set(mine.map((r) => r.c))) }
}
