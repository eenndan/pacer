// Stands in for src/social/whose.ts in the online build: whose a backup is (SRV-18). It goes into the file, and is asked about when somebody else opens it (src/social/backup.ts).
import { api } from '../src/social/api'
import type { Whose } from '../src/social/whose'
import { unclaimed } from './home'
import { who } from './seen'

/** `brought` in it: which of its laps are on the server already; they are not offered there again. */
export type { Whose }
export const ONLINE = true
const KEY = (id: string): string => `pacer.online.brought:${id}`
const had = (id: string): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY(id)) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }

export async function mine(): Promise<Whose | null> {
  const id = who(), me = id ? await api.me().catch(() => null) : null
  return id ? { id, handle: me?.id === id ? me.handle : '', brought: had(id) } : null
}
/** Out of a file: a stranger's. */
export function whoseIn(v: unknown): Whose | null {
  const { id, handle, brought } = (v ?? {}) as Partial<Record<keyof Whose, unknown>>
  if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) return null
  return { id, handle: typeof handle === 'string' && /^\w{1,30}$/.test(handle) ? handle : 'somebody else', brought: Array.isArray(brought) ? brought.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)).slice(0, 10_000) : [] }
}
/** The handle, when it is not of whoever reads now. */
export const another = (w: Whose | undefined): string | null => (w && w.id !== who() ? w.handle : null)
export function brought(w: Whose): void {
  if (w.id === who() && w.brought.length) try { localStorage.setItem(KEY(w.id), JSON.stringify([...new Set([...had(w.id), ...w.brought])])) } catch { /* the server knows them by their key */ }
}
/** Laps in this browser that are nobody's yet. */
export const notInIt = async (): Promise<number> => (await unclaimed(IDBKeyRange.bound('post:', 'post;'))).length
