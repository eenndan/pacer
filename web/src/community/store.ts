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
let opening: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  if (opening) return opening
  opening = new Promise<IDBDatabase>((ok, no) => {
    if (typeof indexedDB === 'undefined') return no(new Error('no IndexedDB'))
    const q = indexedDB.open(NAME, 1)
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: ['c', 'id'] })
    q.onsuccess = () => {
      const db = q.result
      db.onversionchange = () => { db.close(); opening = null }
      db.onclose = () => (opening = null)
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
async function write(f: (s: IDBObjectStore) => void): Promise<void> {
  try {
    const tx = (await open()).transaction(STORE, 'readwrite')
    await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error); f(tx.objectStore(STORE)) })
  } catch (e) {
    console.error(e)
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
export function collection<T extends Kept>(name: string): Collection<T> {
  return {
    name,
    get: (id) => read<Row | undefined>((s) => s.get([name, id]), undefined).then((r) => r?.v as T | undefined),
    list: () => read<Row[]>((s) => s.getAll(of(name)), []).then((all) => all.map((r) => r.v as T)),
    async put(...them) { await write((s) => { for (const v of them) s.put({ c: name, id: v.id, v } satisfies Row) }); wrote(name) },
    async change(id, f) {
      let is: T | undefined, why: unknown
      await write((s) => {
        const q = s.get([name, id])
        q.onsuccess = () => {
          try { is = f((q.result as Row | undefined)?.v as T | undefined) } catch (e) { why = e; return s.transaction.abort() }
          if (is) s.put({ c: name, id, v: is } satisfies Row)
          else s.delete([name, id])
        }
      }).catch((e: unknown) => { throw why ?? e })
      wrote(name)
      return is
    },
    async remove(...ids) { await write((s) => { for (const id of ids) s.delete([name, id]) }); wrote(name) },
  }
}

/** A new id: `an-3f…`. A `key` (KEY_RE) makes a repeated request the same record. */
export const newId = (prefix: string, key?: string): string => `${prefix}-${key ?? crypto.randomUUID()}`

// ---- all of it at once: the backup, and "Delete everything I shared" ----------------------------------------

export type Dump = { c: string; v: Kept }[]
/** Collections whose name begins with `~` are this browser's own notes (what was seen, what was worked out): in no backup. */
export const dump = async (): Promise<Dump> => (await read<Row[]>((s) => s.getAll(), [])).filter((r) => !r.c.startsWith('~')).map(({ c, v }) => ({ c, v }))
/** A record out of a backup, or null: a stranger may have written the file. Its text is only ever shown as text; what it names is looked up. */
export function fromFile(r: unknown, by: string): Dump[number] | null {
  const { c, v } = (r ?? {}) as { c?: unknown; v?: Record<string, unknown> }
  return typeof c === 'string' && /^[a-z][a-z-]{1,30}$/.test(c) && v && typeof v === 'object' && typeof v.id === 'string' && /^[\w|:.-]{1,200}$/.test(v.id) && v.by === by && JSON.stringify(v).length < 20_000 ? { c, v: v as unknown as Kept } : null
}
/** Adds what is not there; what is stays. Answers with how many were added. */
export async function restore(all: Dump): Promise<number> {
  const there = new Set((await read<Row[]>((s) => s.getAll(), [])).map((r) => `${r.c} ${r.id}`)), fresh = all.filter((r) => !there.has(`${r.c} ${r.v.id}`))
  if (fresh.length) { await write((s) => { for (const { c, v } of fresh) s.put({ c, id: v.id, v } satisfies Row) }); wrote(...new Set(fresh.map((r) => r.c))) }
  return fresh.length
}
/** What one person did, all of it: `by` in a record. The browser's own notes go too. */
export async function wipe(by: string): Promise<void> {
  const mine = (await read<Row[]>((s) => s.getAll(), [])).filter((r) => (r.v as { by?: string }).by === by)
  if (mine.length) { await write((s) => { for (const r of mine) s.delete([r.c, r.id]) }); wrote(...new Set(mine.map((r) => r.c))) }
}
