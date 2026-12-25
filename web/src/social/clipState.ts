// Which clips this page is making (WEB-100), and how far each is: read by the cards, the lap page and the
// local api; written by clips.ts, the chunk that does the work.

export interface Making {
  /** 0..1; null while it waits its turn. */
  fraction: number | null
  /** Set by release(): the post was deleted, or the work is over. */
  over: boolean
  cancel?: () => void
}
const making = new Map<string, Making>()
const heard = new Set<(id: string) => void>()

/** Held (Web Locks) by the page that makes a clip, so another tab, or this one after a reload, can tell
 *  "being made" from "the page making it was closed". */
export const LOCK = 'pacer-clip:'
/** Runs `f` holding the lock of this lap's clip. What fails goes round the lock: Firefox logs a failure inside one as nobody's, though it is handled. */
export const holding = async <T>(id: string, f: () => Promise<T>): Promise<T> => {
  if (!navigator.locks) return f()
  const r = await navigator.locks.request(LOCK + id, () => f().then((v) => ({ v }), (e: unknown) => ({ e })))
  if ('e' in r) throw r.e
  return r.v
}

export const isMaking = (id: string): boolean => making.has(id)
/** Of any lap: the page is not to be opened anew meanwhile (installed.ts). */
export const anyMaking = (): boolean => making.size > 0
export const fractionOf = (id: string): number | null => making.get(id)?.fraction ?? null

export function claim(id: string): Making {
  let m = making.get(id)
  if (!m) making.set(id, (m = { fraction: null, over: false }))
  return m
}
export function release(id: string): void {
  const m = making.get(id)
  if (!m) return
  making.delete(id)
  m.over = true
  m.cancel?.()
}

/** Told when a clip moves on: its progress, its poster, its end. */
export function onClip(f: (id: string) => void): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}
export const tell = (id: string): void => { for (const f of [...heard]) f(id) }
