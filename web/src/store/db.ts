// A tiny promise wrapper over IndexedDB (WEB-20): no dependency, four object stores.
// Everything stays in this browser profile — nothing here is ever sent anywhere.
//
//   sessions  the Recent list's compact records (with the files' handles), key `id`
//   cache     the computed Session of each record (its typed arrays), key `id` — read only on
//             reopen, so listing the Recent sessions never loads the heavy arrays
//   pbs       per named track, the best clean lap ever, key `track`
//   social    WEB-98, version 2: this browser's own profile, shared laps, new tracks, likes, comments
//             and follows (social/localApi.ts), key `id` with the kind before its colon

export type StoreName = 'sessions' | 'cache' | 'pbs' | 'social'

const NAME = 'pacer'
const VERSION = 2
let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (opening) return opening
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no IndexedDB'))
    const req = indexedDB.open(NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('pbs')) db.createObjectStore('pbs', { keyPath: 'track' })
      if (!db.objectStoreNames.contains('social')) db.createObjectStore('social', { keyPath: 'id' })
    }
    req.onsuccess = () => {
      const db = req.result
      // Another tab upgrading the schema: step aside rather than block it.
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      // Closed by the browser (its data for the site was cleared): opened anew by the next call.
      db.onclose = () => (opening = null)
      resolve(db)
    }
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB blocked'))
  })
  opening.catch(() => (opening = null))
  return opening
}

const done = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

/** One change of the store. `edit` puts back what it makes of the record under its key, if there is one; an `add` whose key is
 *  taken undoes the whole transaction. */
export interface Write { store: StoreName; put?: unknown; add?: unknown; del?: IDBValidKey; edit?: [IDBValidKey, (was: never) => unknown] }

export async function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>
}

export async function getAll<T>(store: StoreName, range?: IDBKeyRange): Promise<T[]> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).getAll(range)) as Promise<T[]>
}

/** WEB-134: reads, decides and writes in ONE transaction over `stores`, so nothing another tab does comes between the three.
 *  `decide` gets what `reads` found (a range: all of it), and answers at once: a transaction ends while it waits for anything
 *  else. All of it is kept or none; what `decide` throws undoes it, and is what the caller gets. */
export async function change(stores: StoreName[], reads: [StoreName, IDBValidKey | IDBKeyRange | null, 'count'?][], decide: (...found: any[]) => Write[]): Promise<void> {
  const tx = (await open()).transaction(stores, 'readwrite')
  // Of a request that failed, the transaction knows the reason only once it is undone: not `onerror`.
  const end = new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error ?? why ?? new Error('aborted')) })
  let why: unknown
  const asked = reads.map(([store, k, count]) => { const s = tx.objectStore(store); return count ? s.count(k!) : k === null || k instanceof IDBKeyRange ? s.getAll(k) : s.get(k) })
  const act = () => {
    try {
      for (const o of decide(...asked.map((r) => r.result))) {
        const s = tx.objectStore(o.store)
        if (o.put !== undefined) s.put(o.put)
        if (o.add !== undefined) s.add(o.add)
        if (o.del !== undefined) s.delete(o.del)
        if (o.edit) {
          const [key, f] = o.edit, r = s.get(key)
          r.onsuccess = () => r.result && s.put(f(r.result as never))
        }
      }
    } catch (e) {
      why = e
      try { tx.abort() } catch { /* it is undone already */ }
    }
  }
  // Requests are answered in the order they were made.
  if (asked.length) asked[asked.length - 1]!.onsuccess = act
  else act()
  return end
}

/** Changes that need nothing read first. */
export const write = async (ops: Write[]): Promise<void> => { if (ops.length) await change([...new Set(ops.map((o) => o.store))], [], () => ops) }
