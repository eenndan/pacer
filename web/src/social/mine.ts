// What this browser remembers of its own recordings and the laps shared from them (WEB-100): which track a
// recording was shared to, and which lap a post was. It stays beside the posts, never in one, and names a
// recording by a hash: no file name, no place.

import type { Lap, Session } from '../contracts'
import { change, get, getAll, gets } from '../store/db'

/** One recording: its key and size, hashed (FNV-1a, 32 bit). */
export function tokenOf(s: Pick<Session, 'key' | 'bytes'>): string {
  let h = 0x811c9dc5
  for (const c of `${s.key}|${s.bytes}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(16)
}

export interface From { id: string; from: string; lapN: number }
interface At { id: string; at: string }
const heard = new Set<() => void>()
export const onShared = (f: () => void): void => void heard.add(f)
/** What was shared changed: the open recording's way to its track is looked up again. */
export const told = (): void => { for (const f of heard) f() }

export async function remember(s: Session, lapN: number, postId: string, trackId: string): Promise<void> {
  const from = tokenOf(s)
  // Nothing of a lap that another tab deleted meanwhile (WEB-134): its records went, and these would stay for good.
  await change(['social'], [['social', `post:${postId}`]], (post?: unknown) => (post ? [{ store: 'social', put: { id: `from:${postId}`, from, lapN } satisfies From },
    { store: 'social', put: { id: `at:${from}`, at: trackId } satisfies At }] : [])).catch((e) => console.warn('[social] not kept:', e))
  told()
}

/** The track the user shared this recording to last, or null. */
export const trackOf = (s: Session): Promise<string | null> =>
  get<At>('social', `at:${tokenOf(s)}`).then((r) => r?.at ?? null, () => null)

/** Which recording each of these posts was made from (WEB-131), by its token; one from elsewhere is not in it. */
export const sourcesOf = (ids: readonly string[]): Promise<Map<string, string>> =>
  gets<From>('social', ids.map((id) => `from:${id}`)).catch(() => []).then((all) => new Map(all.flatMap((r, i) => (r ? [[ids[i]!, r.from] as const] : []))))

/** SRV-100: the posts there are of a recording, by whichever of its laps. */
export const postsFrom = (s: Session): Promise<string[]> => { const from = tokenOf(s); return getAll<From>('social', IDBKeyRange.bound('from:', 'from;', false, true)).then((all) => all.filter((r) => r.from === from).map((r) => r.id.slice(5)), () => []) }
/** SRV-100: the posts there are of a recording's lap `n`, the ids alone: a post that was deleted took its record along. */
export const postsOf = (s: Session, n: number): Promise<string[]> => { const from = tokenOf(s); return getAll<From>('social', IDBKeyRange.bound('from:', 'from;', false, true)).then((all) => all.filter((r) => r.from === from && r.lapN === n).map((r) => r.id.slice(5)), () => []) }

const ms = (s: number): number => Math.round(s * 1000)
/** The lap a post was made from, when its recording is `s`. By its time too: a start line moved since cuts other laps under the same
 *  numbers (WEB-162). */
export async function lapOf(s: Session, post: { id: string; lapTimeS: number }): Promise<Lap | null> {
  const r = await get<From>('social', `from:${post.id}`).catch(() => undefined)
  return (r?.from === tokenOf(s) && s.laps.find((l) => l.n === r.lapN && ms(l.timeS) === ms(post.lapTimeS))) || null
}
