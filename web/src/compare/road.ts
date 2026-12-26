// SRV-90: the laps of the open recording laid on each other by the bumps they all went over (motion.ts), in the background. The scan worker reads what the camera's sensor felt from
// the recording's own files, and each lap's place on that road is kept in this browser (ask.ts), so that it is worked out once. Only where GPS wandered, and only
// where the films say the same is it used (onRoad.ts); nothing of it is sent.
import { store as app } from '../app/store'
import { coreUrl } from '../app/boot'
import { interp } from '../analysis/lag'
import type { Lap, Session } from '../contracts'
import type { LapTelemetry } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import { type KeptRoad, plainAnswer, roadId, roadsOf, wandered } from './ask'
import { type OnRoad, roadSteps } from './motion'
import type { Slot } from './store'
import type { CompareAsk } from './types'

const LAPS = 16, MOST = 400   // laps to find the road by; laps kept, some 5 KB each
/** The laps on the table, and others of the recording, evenly from all of it. */
function lapsOf(s: Session, on: readonly number[]): Lap[] {
  const all = s.laps.filter((l) => l.valid && l.clean), step = Math.max(1, all.length / LAPS), some = new Set([...on, ...Array.from({ length: Math.min(LAPS, all.length) }, (_, k) => all[Math.floor(k * step)]!.n)])
  return s.laps.filter((l) => some.has(l.n))
}
const heard = (ask: ScanRequest, off: AbortSignal): Promise<(OnRoad | null)[] | null> => new Promise((ok, no) => {
  const w = new Worker(scanWorkerUrl, { type: 'module', name: 'road' }), end = (f: () => void) => { w.terminate(); f() }
  w.onmessage = ({ data }: MessageEvent<ScanWorkerMessage>) => { if (data.type === 'road') end(() => ok(data.laps)) }
  w.onerror = (e) => end(() => no(new Error(e.message)))
  off.addEventListener('abort', () => end(() => ok(null)), { once: true })
  w.postMessage(ask)
})
/** Works out what is not known yet. True: there is more to be said of these laps now, by asking anew. */
export async function byRoad(slots: readonly Slot[], q: CompareAsk, off: AbortSignal): Promise<boolean> {
  const { session: s, files, demo } = app.get()
  if (!q.one || !s || demo || !files.length || s.raw.logger || await roadsOf(q.laps, true)) return false
  const plain = await plainAnswer(q), laps = lapsOf(s, slots.map((x) => Number(x.key.slice(5)))), teles = laps.map((l) => telemetryOfLap(s, l)), mid = laps.length >> 1, ref = teles[mid]
  if (!ref || !q.laps.some((_, i) => wandered(q, plain, i))) return false
  const metres = (l: LapTelemetry): number[] => l.t.map((_, k) => (k / (l.t.length - 1)) * l.lengthM), refM = metres(ref), steps = roadSteps(refM), on: (Float64Array | null)[] = laps.map((_, i) => (i === mid ? steps : null)), rest = laps.map((_, i) => i).filter((i) => i !== mid && teles[i])
  for (let k = 0; k < rest.length && !off.aborted; k += 3) {
    const three = rest.slice(k, k + 3), a = await plainAnswer({ laps: [ref, ...three.map((i) => teles[i]!)], ref: 0, outline: q.outline, one: true })
    three.forEach((i, j) => { const l = a.laps[j + 1]!; if (l.real) on[i] = interp(steps, refM, l.warp.map((w) => w * teles[i]!.lengthM)) })
  }
  if (off.aborted) return false
  const got = await heard({ files: files.map(({ file, name, dir }) => ({ file, name, ...(dir ? { dir } : {}) })), coreUrl: coreUrl(), road: { ref: mid, on,
    laps: laps.map((l, i) => { const t = teles[i] ?? ref; return { m: metres(t), at: interp(t.t.map((x) => l.startT + x), s.t, s.mediaT) } }) } }, off)
  if (!got || off.aborted) return false
  const { getAll, write } = await import('../store/db'), at = Date.now(), of = `${at} ${roadId(ref)}`, none: OnRoad = { cm: new Int32Array(0), sd: new Uint16Array(0), told: new Int16Array(0) }
  await write(teles.flatMap((l, i) => (l ? [{ store: 'social' as const, put: { id: roadId(l), at, of, ...(got[i] ?? none) } satisfies KeptRoad }] : [])))
  const kept = await getAll<KeptRoad>('social', IDBKeyRange.bound('~road:', '~road;', false, true))
  if (kept.length > MOST) await write(kept.sort((a, b) => b.at - a.at).slice(MOST).map((x) => ({ store: 'social', del: x.id })))
  return !!(await roadsOf(q.laps))
}
