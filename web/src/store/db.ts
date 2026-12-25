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

/** localStorage mirror of the Recent list's length: index.html reserves the list's rows before paint. Here, as the navigation asks for it and for nothing else of sessions.ts. */
export const COUNT_KEY = 'pacer.recent'

const NAME = 'pacer'
/** Raised whenever a tab of an earlier build must write no more (WEB-142): what a record says changed, say, not only for a new store.
 *  The browser itself then closes the store to every such tab, in the middle of nothing: a write under way ends first. */
// 3 (WEB-148): a shared lap's trace is in a record of its own (social/localApi.ts), where an older tab would not look for it. 4 (WEB-172): a
// recording's record has what the driver wrote down, which an older tab would drop on opening it again. Nothing is rewritten.
const VERSION = 4
let opening: Promise<IDBDatabase> | null = null

/** What a tab says once the store is a newer build's. It reads and writes nothing from then on; what is on the page, and typed there, stays. */
export const OLD = 'Pacer was updated in another tab. Copy what you have typed here, then reload: this page saves nothing more.'
let old = false
export const isOld = (): boolean => old
/** Once: `open` never gets so far again. */
function outdated(): void {
  old = true
  line('pacer-old', OLD)
}
function line(id: string, text: string): HTMLElement {
  const p = document.createElement('p'), b = document.createElement('button')
  p.id = id
  p.setAttribute('role', 'alert')
  // Of this file alone, script and looks: the server may have no other of this build any more. Above an open dialog too.
  p.popover = 'manual'
  p.style.cssText = 'position:fixed;inset:auto 0 16px;z-index:99;margin:0 auto;box-sizing:border-box;width:max-content;max-width:calc(100% - 32px);padding:10px 14px;border:1px solid var(--line-2);border-radius:8px;background:var(--panel);color:var(--fg)'
  b.textContent = 'Close'
  b.onclick = () => p.remove()
  p.append(text, ' ', b)
  document.body.append(p)
  p.showPopover?.()
  return p
}

/** A tab of an earlier build that hangs, say, does not let go of the store: every question waits for it, so that no
 *  page takes the store for an empty one, and goes on by itself (WEB-165). While a tab hangs the browser does not even say so. */
const HELD = 'Pacer is open in another tab that still runs an older version and holds what is kept in this browser. Close that tab: this page then goes on by itself.'
const HELD_MS = 2500
const older = async (): Promise<boolean> => ((await indexedDB.databases?.()) ?? []).some((d) => d.name === NAME && d.version! < VERSION)

function open(): Promise<IDBDatabase> {
  if (opening) return opening
  if (old) return Promise.reject(new Error(OLD))
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no IndexedDB'))
    const req = indexedDB.open(NAME, VERSION)
    let said: HTMLElement | undefined, over = false
    const tell = () => { if (!over) said ??= line('pacer-wait', HELD) }
    const late = setTimeout(() => void older().then((is) => is && tell(), () => {}), HELD_MS)
    const end = () => { over = true; clearTimeout(late); said?.remove() }
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('pbs')) db.createObjectStore('pbs', { keyPath: 'track' })
      if (!db.objectStoreNames.contains('social')) db.createObjectStore('social', { keyPath: 'id' })
    }
    req.onsuccess = () => {
      end()
      const db = req.result
      // Another tab upgrading the schema: step aside rather than block it.
      db.onversionchange = (e) => {
        db.close()
        opening = null
        // Null: the whole database is being deleted.
        if (e.newVersion) outdated()
      }
      // Closed by the browser (its data for the site was cleared): opened anew by the next call.
      db.onclose = () => (opening = null)
      resolve(db)
    }
    req.onerror = () => {
      end()
      if (req.error?.name === 'VersionError') outdated()
      reject(req.error)
    }
    req.onblocked = tell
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

/** WEB-148: what is there under each of `keys`, in one transaction; undefined where there is nothing. */
export async function gets<T>(store: StoreName, keys: readonly IDBValidKey[]): Promise<(T | undefined)[]> {
  if (!keys.length) return []
  const s = (await open()).transaction(store).objectStore(store)
  return Promise.all(keys.map((k) => done(s.get(k)) as Promise<T | undefined>))
}

/** WEB-148: all of `range`, `n` records to a task, so that a long list holds up no frame. Each part is a transaction of its own: whoever
 *  needs them of one moment looks afterwards whether anything changed meanwhile. */
export async function* inParts<T extends { id: string }>(store: StoreName, from: string, below: string, n: number): AsyncGenerator<T[]> {
  for (let range = IDBKeyRange.bound(from, below, false, true); ;) {
    const part = await (done((await open()).transaction(store).objectStore(store).getAll(range, n)) as Promise<T[]>)
    if (part.length) yield part
    if (part.length < n) return
    range = IDBKeyRange.bound(part[part.length - 1]!.id, below, true, true)
  }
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
