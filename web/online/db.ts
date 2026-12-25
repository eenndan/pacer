// What the online app keeps in this browser beside the pages' own stores (SRV-11): videos on their way up, and the last answers, for when there is no line.
export interface Row { id: string }
export type Shelf = 'sends' | 'answers'
let opening: Promise<IDBDatabase> | null = null
const open = (): Promise<IDBDatabase> => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  if (typeof indexedDB === 'undefined') return no(new Error('no IndexedDB'))
  const q = indexedDB.open('pacer-online', 1)
  q.onupgradeneeded = () => { for (const s of ['sends', 'answers']) q.result.createObjectStore(s, { keyPath: 'id' }) }
  q.onsuccess = () => {
    q.result.onversionchange = () => { q.result.close(); opening = null }
    q.result.onclose = () => (opening = null)
    ok(q.result)
  }
  q.onerror = () => no(q.error)
}).catch((e) => { opening = null; throw e }))
export async function shelf<T>(name: Shelf, f: (s: IDBObjectStore) => IDBRequest<T> | void, write = false): Promise<T> {
  const tx = (await open()).transaction(name, write ? 'readwrite' : 'readonly')
  return new Promise<T>((ok, no) => {
    const q = f(tx.objectStore(name))
    tx.oncomplete = () => ok(q?.result as T)
    tx.onabort = tx.onerror = () => no(tx.error)
  })
}
