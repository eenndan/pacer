// SRV-51: the laps on the table laid on each other by their films, in the background: a worker of its own reads them small and matches them (filmPlace.worker.ts),
// and what comes of a pair is kept in this browser, so that it is worked out once. Only where the GPS wandered, and only what both laps have a film for.
import { interp } from '../analysis/lag'
import { api } from '../social/api'
import type { LapMedia, LapTelemetry } from '../social/contracts'
import type { PlaceAsk, PlaceSaid, Shot } from './filmPlace.worker'
import type { KeptPlace } from './ask'
import { forget, placeId, plainAnswer, wandered } from './ask'
import { TUNE } from './filmPlace'
import type { Slot } from './store'
import { fileAt } from './storeLaps'
import type { CompareAsk } from './types'

const MOST = 200       // pairs kept, some 6 KB each
/** No film is fetched a second time where that is paid for. */
const thrift = (): boolean => { const c = (navigator as { connection?: { saveData?: boolean; type?: string } }).connection; return !!c?.saveData || c?.type === 'cellular' }

async function shotOf(x: Slot, tele: LapTelemetry): Promise<Shot | null> {
  const media: LapMedia | undefined = x.post.media?.video || x.local || !x.post.media ? x.post.media : (await api.post(x.key)).media, v = media?.video
  // The film's times are those of the lap's trace, which has fewer samples than its telemetry.
  const lap = [x.post.trace, tele].find((l) => l.t.length === v?.t.length)?.t
  if (!v || !lap) return null
  const at = (url: string): File | string => fileAt(url) ?? new URL(url.split('#')[0]!, location.href).href, own = !!fileAt(v.url)
  if (!own && thrift()) return null
  return { source: at(v.small?.url ?? v.url), ...(v.next ? { next: { source: at(v.next.url), at: v.next.at } } : {}), clip: v.t, lap }
}

/** Which film it is, and at which seconds of it the lap lies: another film, or the same one put right against its laps, is matched anew. */
const filmOf = ({ clip }: Shot): string => `${clip.length} ${clip[0]!.toFixed(2)} ${clip[clip.length - 1]!.toFixed(2)}`

/** Works out what is not known yet of these laps, the one in focus first. True: there is more to be said now, by asking anew. `off` ends it. */
export async function filmed(slots: readonly Slot[], q: CompareAsk, focus: number, playing: () => boolean, off: AbortSignal): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined' || !q.laps.some((_, i) => wandered(q, i))) return false
  const base = await plainAnswer(q), { get, write } = await import('../store/db'), todo: { i: number; was: (KeptPlace | undefined)[] }[] = [], on = q.laps[q.ref]!
  for (const i of [...new Set([focus, ...slots.keys()])]) if (wandered(q, i) && base.laps[i]!.real && slots[i]!.post.media) todo.push({ i, was: await Promise.all([get<KeptPlace>('social', placeId(on, q.laps[i]!)), get<KeptPlace>('social', placeId(q.laps[i]!, on))]) })
  const one = todo.length && slots[q.ref]!.post.media ? await shotOf(slots[q.ref]!, q.laps[q.ref]!) : null
  if (!one || off.aborted) return false
  const films = (two: Shot): [string, string] => [filmOf(one), filmOf(two)], shots = new Map<number, Shot>()
  for (const { i, was: [is, back] } of todo) { const two = await shotOf(slots[i]!, q.laps[i]!); if (two && is?.of.join() !== films(two).join() && back?.of.join() !== films(two).reverse().join()) shots.set(i, two) }
  if (!shots.size || off.aborted) return false
  const worker = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'place' }), tell = (m: PlaceAsk) => worker.postMessage(m)
  let was = playing(), more = false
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
        tell({ one, two, guess: { a: ref.t, b: lap.t, v: lap.speed } })
      })
      if (!said) break
      if ('error' in said) { console.warn('[films]', said.error); continue }
      const id = placeId(on, q.laps[i]!), { a, off: by, sd } = said.place, cms = (v: Float64Array) => Array.from(interp(ref.t, a, v), (m) => Math.round(m * 100)), known = sd.filter((m) => m < TUNE.lost).length > sd.length / 2
      await write([{ store: 'social', put: { id, at: Date.now(), of: films(two), cm: known ? cms(by).map((cm, k) => cm + Math.round(base.laps[i]!.warp[k]! * q.laps[i]!.lengthM * 100)) : [], sd: known ? cms(sd) : [] } satisfies KeptPlace }, { store: 'social', del: placeId(q.laps[i]!, on) }])
      more ||= known || todo.some((x) => x.i === i && x.was.some(Boolean))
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
