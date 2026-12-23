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

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('aborted'))
  })

export async function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>
}

export async function getAll<T>(store: StoreName, range?: IDBKeyRange): Promise<T[]> {
  const db = await open()
  return done(db.transaction(store).objectStore(store).getAll(range)) as Promise<T[]>
}

/** Puts and deletes across stores in one transaction: all or nothing. `edit` puts back what it makes of the record
 *  under its key, if there is one; an `add` whose key is taken undoes them all. */
export async function write(
  ops: { store: StoreName; put?: unknown; add?: unknown; del?: IDBValidKey; edit?: [IDBValidKey, (was: never) => unknown] }[],
): Promise<void> {
  if (!ops.length) return
  const db = await open()
  const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite')
  for (const o of ops) {
    const s = tx.objectStore(o.store)
    if (o.put !== undefined) s.put(o.put)
    if (o.add !== undefined) s.add(o.add)
    if (o.del !== undefined) s.delete(o.del)
    if (o.edit) {
      const [key, f] = o.edit, r = s.get(key)
      r.onsuccess = () => r.result && s.put(f(r.result as never))
    }
  }
  await finished(tx)
}
