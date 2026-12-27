// SRV-51: the laps on the table laid on each other by their films, in the background: a worker of its own reads them small and matches them (filmPlace.worker.ts),
// and what comes of a pair is kept in this browser, so that it is worked out once. Only where the GPS wandered, and only what both laps have a film for.
import { api } from '../social/api'
import type { ClipVideo, LapMedia, LapTelemetry } from '../social/contracts'
import type { PlaceAsk, PlaceSaid, Shot } from './filmPlace.worker'
import type { KeptPlace } from './ask'
import { askCompare, forget, placeId, plainAnswer, wandered } from './ask'
import { filmOf, isOf, toKeep } from './filmPlace'
import type { Slot } from './store'
import { fileAt, ofOne, postedOne } from './storeLaps'
import type { CompareAsk } from './types'

/** What the reader of films says of a file that is there no more, or no more for this reader. */
const isGone = (error: string): boolean => /: (403|404|410)\b/.test(error)
const MOST = 200       // pairs kept, some 6 KB each
/** No film is fetched a second time where that is paid for. */
const thrift = (): boolean => { const c = (navigator as { connection?: { saveData?: boolean; type?: string } }).connection; return !!c?.saveData || c?.type === 'cellular' }

/** The file's own mark: the server's name for it, or its size, for of a file that was only opened no more is known everywhere. */
export const fileOf = (v: ClipVideo): string => /^(?:https?:\/\/[^/]+)?\/media\/([\w/-]+)$/.exec(v.url.split('#')[0]!)?.[1] ?? [v.bytes, ...(v.next ? [fileAt(v.next.url)?.size ?? 0] : [])].join('+')
async function shotOf(x: Slot, tele: LapTelemetry): Promise<Shot & { file: string; own: boolean } | null> {
  const media: LapMedia | undefined = x.post.media?.video || x.local || !x.post.media ? x.post.media : (await api.post(x.key)).media, v = media?.video
  // The film's times are those of the lap's trace, which has fewer samples than its telemetry.
  const lap = [x.post.trace, tele].find((l) => l.t.length === v?.t.length)?.t
  if (!v || !lap) return null
  const at = (url: string): File | string => fileAt(url) ?? new URL(url.split('#')[0]!, location.href).href
  return { source: at(v.small?.url ?? v.url), ...(v.next ? { next: { source: at(v.next.url), at: v.next.at } } : {}), clip: v.t, lap, file: fileOf(v), own: !!fileAt(v.url) }
}
const rowsOf = (q: CompareAsk, i: number) => import('../store/db').then(({ get }) => Promise.all([get<KeptPlace>('social', placeId(q.laps[q.ref]!, q.laps[i]!)), get<KeptPlace>('social', placeId(q.laps[i]!, q.laps[q.ref]!))]))
/** SRV-62: what is kept here of the films lap `i` and the reference have now. `turned`: with the reference on it. */
export async function knownOf(slots: readonly Slot[], q: CompareAsk, i: number): Promise<{ row: KeptPlace; turned: boolean } | null> {
  const [[is, back], one, two] = await Promise.all([rowsOf(q, i), shotOf(slots[q.ref]!, q.laps[q.ref]!), shotOf(slots[i]!, q.laps[i]!)]), of: [string, string] | null = one && two && [filmOf(one), filmOf(two)]
  return of && is && isOf(of, is, undefined) ? { row: is, turned: false } : of && back && isOf(of, undefined, back) ? { row: back, turned: true } : null
}

/** Works out what is not known yet of these laps, the one in focus first. True: there is more to be said now, by asking anew. `off` ends it; `begins`: there are films to read; `lost`: whose is not there any more, as it was taken away or closed while the page had it open. */
export async function filmed(slots: readonly Slot[], q: CompareAsk, focus: number, playing: () => boolean, off: AbortSignal, begins?: () => void, lost?: (x: Slot) => void): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined') return false
  const [base, now] = await Promise.all([plainAnswer(q), askCompare(q)]), { write } = await import('../store/db'), todo: { i: number; was: (KeptPlace | undefined)[] }[] = [], on = q.laps[q.ref]!
  for (const i of [...new Set([focus, ...slots.keys()])]) if (wandered(q, base, i) && base.laps[i]!.real && slots[i]!.post.media && !now.laps[i]!.lent) todo.push({ i, was: await rowsOf(q, i) })
  const one = todo.length && slots[q.ref]!.post.media ? await shotOf(slots[q.ref]!, q.laps[q.ref]!) : null
  if (!one || (!one.own && thrift()) || off.aborted) return false
  type Its = NonNullable<Awaited<ReturnType<typeof shotOf>>>
  const films = (two: Its): [string, string] => [filmOf(one), filmOf(two)], shots = new Map<number, Its>()
  for (const { i, was: [is, back] } of todo) { const two = await shotOf(slots[i]!, q.laps[i]!); if (two && (two.own || !thrift()) && !isOf(films(two), is, back)) shots.set(i, two) }
  if (!shots.size || off.aborted) return false
  const worker = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'place' }), tell = (m: PlaceAsk) => worker.postMessage(m)
  let was = playing(), more = false
  begins?.()
  tell({ playing: was })
  const watch = setInterval(() => { const now = playing(); if (now !== was) tell({ playing: (was = now) }) }, 100)
  try {
    for (const [i, two] of shots) {
      const ref = base.laps[q.ref]!.lap, { lap } = base.laps[i]!
      if (off.aborted) break
      const said = await new Promise<PlaceSaid | null>((ok) => {
        worker.onmessage = ({ data }: MessageEvent<PlaceSaid>) => ok(data)
        worker.onerror = (e) => ok({ error: e.message })
        off.addEventListener('abort', () => ok(null), { once: true })
        tell({ one, two, guess: { a: ref.t, b: lap.t, v: lap.speed }, apart: ![ofOne, postedOne].some((f) => f([slots[q.ref]!, slots[i]!])) })
      })
      if (!said) break
      if ('error' in said) {
        console.warn('[films]', said.error)
        const both: [Its, Slot][] = isGone(said.error) ? [[one, slots[q.ref]!], [two, slots[i]!]] : [], x = both.find(([s]) => [s.source, s.next?.source].some((u) => typeof u === 'string' && said.error.includes(u)))
        if (x) lost?.(x[1])
        if (x?.[0] === one) break   // every other lap is laid on that one's film
        continue
      }
      const id = placeId(on, q.laps[i]!), keep = toKeep(said.place, ref.t, base.laps[i]!.warp, q.laps[i]!.lengthM)
      await write([{ store: 'social', put: { id, at: Date.now(), of: films(two), ...keep } satisfies KeptPlace }, { store: 'social', del: placeId(q.laps[i]!, on) }])
      more ||= keep.cm.length > 0 || todo.some((x) => x.i === i && x.was.some(Boolean))
    }
  } finally { clearInterval(watch); worker.terminate() }
  if (more) { forget(); void prune().catch(() => {}) }
  return more
}
/** The oldest go. */
async function prune(): Promise<void> {
  const { getAll, write } = await import('../store/db'), all = await getAll<KeptPlace>('social', IDBKeyRange.bound('~place:', '~place;', false, true))
  await write(all.sort((a, b) => b.at - a.at).slice(MOST).map((x) => ({ store: 'social', del: x.id })))
}
