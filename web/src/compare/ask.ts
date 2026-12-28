// Laps compared, off the page's thread (WEB-205). Every page asks here, so one pair has one set of figures. The same question
// is answered once: the key is what the laps hold, not which object holds it, as each page reads its own.

import { interp } from '../analysis/lag'
import type { LapTelemetry, Track } from '../social/contracts'
import type { Asked, Said } from './compare.worker'
import { laid } from './laid'
import { type Laid, type Placed, isOne, unpack } from './lay'
import type { OnRoad } from './motion'
import { posted, sureIn } from './onRoad'
import type { Aligned, CompareAnswer, CompareAsk } from './types'

const KEPT = 16, IDLE_MS = 20_000
const answers = new Map<string, Promise<CompareAnswer>>()

/** FNV-1a over the figures' bits. */
function hash(...cols: readonly (readonly number[])[]): string {
  let a = 0x811c9dc5, b = 0x1234567
  for (const c of cols) {
    const bits = new Uint32Array(Float64Array.from(c).buffer)
    for (let i = 0; i < bits.length; i++) { a = Math.imul(a ^ bits[i]!, 0x01000193); b = Math.imul(b ^ (a >>> 13) ^ bits[i]!, 0x5bd1e995) }
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}
const names = new WeakMap<object, string>()
const named = (o: object, of: () => string): string => { let k = names.get(o); if (!k) names.set(o, (k = of())); return k }
const lapKey = (l: LapTelemetry) => named(l, () => hash([l.lengthM, l.t.length, l.openMs ?? 0], l.drift ?? [], l.t, l.speed, l.x, l.y, l.g?.across ?? [], l.g?.along ?? []))
const lineKey = (o: Track['outline']) => named(o, () => hash(o.flat()))

export function askCompare(q: CompareAsk): Promise<CompareAnswer> {
  const key = `${q.ref}${q.one ? ' one' : ''} ${lineKey(q.outline)} ${q.laps.map(lapKey).join(' ')}${q.lent ? ` ${Object.values(q.lent).join(' ')}` : ''}`, had = answers.get(key)
  answers.delete(key)
  const p = had ?? run(q).then((a) => byFilm(q, a))
  answers.set(key, p)   // the last asked is the last to go
  if (!had) p.catch(() => { if (answers.get(key) === p) answers.delete(key) })
  if (answers.size > KEPT) answers.delete(answers.keys().next().value!)
  return p
}
/** `lap` laid on `on`, place by place: what a page draws beside its own lap, and warps the other's clip by. */
export const askAligned = (on: LapTelemetry, lap: LapTelemetry, outline: Track['outline']): Promise<Aligned> => askCompare({ laps: [on, lap], ref: 0, outline }).then((a) => a.laps[1]!)

// ---- SRV-51: where the films of two laps have shown that they are at the same place (filmed.ts): every page has it so from then on
/** By what the two laps hold, whoever asks and however GPS laid them. `5`: the way it is worked out (filmPlace.ts). */
export const placeId = (on: LapTelemetry, lap: LapTelemetry): string => `~place:6 ${lapKey(on)} ${lapKey(lap)}`
/** Only where the GPS wandered (SRV-40), or the two laps show that it did (SRV-59): what the films are better than was measured there. */
export const wandered = (q: CompareAsk, a: CompareAnswer, i: number): boolean => i !== q.ref && !!(q.laps[i]!.drift ?? q.laps[q.ref]!.drift ?? a.laps[i]!.roamM)
export interface KeptPlace { id: string; at: number; /** Which films these were (filmed.ts): the first lap's, the other's. */ of: [string, string]
  /** At each of the first lap's samples, cm along the other; none: the films told nothing of most of the lap, and GPS stands. */ cm: number[]; /** And how well that is known, cm, 1 sigma. */ sd: number[]; /** SRV-62: the same, as it goes with a post (lay.ts). */ small?: string }
const kept = async (on: LapTelemetry, lap: LapTelemetry): Promise<KeptPlace | null> => { const x = await import('../store/db').then(({ get }) => get<KeptPlace>('social', placeId(on, lap))).catch(() => undefined); return x?.cm.length ? x : null }
/** What the films add to this laying of the lap, at each of the reference's samples. One pair has one answer, whichever of the two a page puts first (SRV-57). */
export async function filmOn(on: LapTelemetry, lap: LapTelemetry, warp: readonly number[], find: (on: LapTelemetry, lap: LapTelemetry) => Promise<Placed | null> = kept): Promise<{ cm: number[]; sd: number[] } | null> {
  const n = warp.length, put = (at: ArrayLike<number>, sd: readonly number[]) => ({ cm: Array.from(at, (cm, k) => Math.round(cm - warp[k]! * lap.lengthM * 100)), sd: [...sd] }), is = await find(on, lap)
  if (is?.cm.length === n) return put(is.cm, is.sd)
  const back = await find(lap, on)
  if (!back) return null
  let most = -Infinity
  const last = back.cm.length - 1, there = back.cm.map((cm) => (most = Math.max(most + 0.01, cm))), at = interp(Array.from({ length: n }, (_, k) => (k / (n - 1)) * on.lengthM * 100), there, back.cm.map((_, j) => j))
  return put(Array.from(at, (j) => (j / last) * lap.lengthM * 100), Array.from(at, (j) => back.sd[Math.round(j)]!))
}
/** cm: further than this from where GPS has it the films are not even searched (filmPlace.ts): a placement out of another browser that says so is none. */
const FAR = 950
/** SRV-62: as whoever posted the two had them, where that is said and can be. Swapped, the same. */
export async function lentOn({ laps, ref, lent }: CompareAsk, i: number, warp: readonly number[], corners: CompareAnswer['corners'] = []): Promise<Placed | null> {
  if (!lent || ![lent.on, lent.lap].includes(ref) || ![lent.on, lent.lap].includes(i)) return null
  const on = laps[lent.on]!, lap = laps[lent.lap]!, is = unpack(lent.at, on.t.length, lap.lengthM), by = is && await filmOn(laps[ref]!, laps[i]!, warp, async (x) => (x === on ? is : null))
  if (!by?.cm.every((cm) => Math.abs(cm) <= FAR)) return null
  return { ...by, ...(is?.sure ? { sure: sureIn(is.sure, is.sure.map((_, k) => (lent.on === ref ? k / (is.sure!.length - 1) : is.cm[k]! / 100 / lap.lengthM)), corners, warp.length) } : {}) }
}
/** The question with what a post says of its two laps. `ids`: whose telemetry `q.laps` is. */
export function lentTo(q: CompareAsk, ids: readonly string[], l: Laid | null | undefined): CompareAsk {
  const on = l ? ids.indexOf(l.on) : -1, lap = l ? ids.indexOf(l.lap) : -1
  return on < 0 || lap < 0 || on === lap ? q : { ...q, ...(q.laps.length === 2 && isOne(l!.at) ? { one: true } : {}), lent: { on, lap, at: l!.at, ...(l!.by ? { by: l!.by } : {}) } }
}
/** Two laps as a post has them (`of`: its id): by the films as its author saw them, and at once. Asked for only where GPS wandered. */
export async function askAs(of: string | undefined, q: CompareAsk, ids: readonly string[]): Promise<CompareAnswer> {
  const a = await askCompare(q)
  if (!of || !q.laps.some((_, i) => a.laps[i]!.filmed || wandered(q, a, i))) return a
  const l = await laid(of).catch(() => null), as = lentTo(q, ids, l)
  return as === q ? a : askCompare(as)
}
// ---- SRV-90: and where on the road each lap of one recording was, by what its camera felt (road.ts)
/** `of`: which working out of it; two of another say nothing of each other. Of a lap that was not found on the road, no places. */
export interface KeptRoad extends OnRoad { id: string; at: number; of: string }
/** By where the lap was and when: the g-meter and the drift may come to it later. A place of -0 is 0 once the lap was posted, and the same lap (SRV-95). */
export const roadId = (l: LapTelemetry): string => { const at = (v: readonly number[]) => v.map((x) => x + 0); return `~road:1 ${hash([l.lengthM], l.t, at(l.x), at(l.y))}` }
/** Of all of these laps, on one road. `any`: or known not to be. */
export async function roadsOf(laps: readonly LapTelemetry[], any = false): Promise<KeptRoad[] | null> {
  const all = await import('../store/db').then(({ gets }) => gets<KeptRoad>('social', laps.map(roadId))).catch(() => [])
  return all.length === laps.length && all.every((x) => x && x.of === all[0]!.of && (any || x.cm.length > 1)) ? (all as KeptRoad[]) : null
}
/** Two posts of mine out of one recording, as their readers have them once the films have laid them: known to be so. As long as GPS alone does, they are two laps like any. */
export async function asOne(q: CompareAsk): Promise<CompareAsk> {
  const a = await plainAnswer(q), [x, y] = q.laps as [LapTelemetry, LapTelemetry]
  return a.laps[1]!.real && wandered(q, a, 1) && (await kept(x, y) ?? await kept(y, x)) ? { ...q, one: true } : q
}
/** What goes with a post of these two laps, the first against the second: null where the road adds nothing to what the films said of them. */
export async function withRoad(q: CompareAsk): Promise<string | null> {
  const a = await plainAnswer(q), road = q.one ? await roadsOf(q.laps) : null, x = road && a.laps[1]!.real ? await filmOn(q.laps[0]!, q.laps[1]!, a.laps[1]!.warp) : null
  return x && posted(road![0]!, road![1]!, q.laps[0]!, q.laps[1]!, a.laps[1]!.warp, x, a.corners)?.small || null
}
async function byFilm(q: CompareAsk, a: CompareAnswer): Promise<CompareAnswer> {
  if (q.film) return a
  // Not asked whether it wandered: two short laps may show that the one way round and just not the other, and what is kept holds for both.
  const own = q.laps.map((_, i) => i !== q.ref && a.laps[i]!.real), lent = await Promise.all(q.laps.map((_, i) => (own[i] ? lentOn(q, i, a.laps[i]!.warp, a.corners) : null)))
  const by = await Promise.all(q.laps.map((l, i) => lent[i] ?? (own[i] ? filmOn(q.laps[q.ref]!, l, a.laps[i]!.warp) : null)))
  if (!by.some(Boolean)) return a
  const road = q.one && !lent.some(Boolean) ? await roadsOf(q.laps) : null, on = by.map((x, i): Placed | null => (x && road ? posted(road[q.ref]!, road[i]!, q.laps[q.ref]!, q.laps[i]!, a.laps[i]!.warp, x, a.corners) ?? x : x))
  const w = await run({ ...q, film: on.map((x) => x?.cm ?? null), unsure: on.map((x) => x?.sd ?? null), ...(on.some((x) => x?.sure) ? { sure: on.map((x) => x?.sure ?? null) } : {}) })
  return { ...w, laps: w.laps.map((l, i) => (lent[i] ? { ...l, lent: q.lent!.by ? { by: q.lent!.by } : {} } : l)) }
}
/** The laps as they are laid without films. */
export const plainAnswer = (q: CompareAsk): Promise<CompareAnswer> => run(q)
/** One more pair is known by its films: what was answered without it is asked for again. */
export const forget = (): void => answers.clear()

class NotStarted extends Error { code = 'unavailable' }   // its file did not come: to be asked again, as what has no answer
let worker: Worker | null = null, last = 0, idle: ReturnType<typeof setTimeout> | undefined
const waiting = new Map<number, { ok: (a: CompareAnswer) => void; no: (e: Error) => void }>()

function drop(e: Error): void {
  worker?.terminate()
  worker = null
  for (const w of waiting.values()) w.no(e)
  waiting.clear()
}
function started(): Worker {
  const w = new Worker(new URL('./compare.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = ({ data: { id, answer, error } }: MessageEvent<Said>) => {
    const one = waiting.get(id)
    waiting.delete(id)
    if (answer) one?.ok(answer)
    else one?.no(new Error(error))
    clearTimeout(idle)
    if (!waiting.size) idle = setTimeout(() => { if (!waiting.size) { worker?.terminate(); worker = null } }, IDLE_MS)
  }
  w.onerror = (e) => { if (worker === w) drop(e.message ? new Error(e.message) : new NotStarted('the comparison worker did not start')) }
  return w
}
const once = (q: CompareAsk) => new Promise<CompareAnswer>((ok, no) => {
  const id = ++last
  worker ??= started()
  waiting.set(id, { ok, no })
  worker.postMessage({ id, q } satisfies Asked)
})
/** One that did not even start is asked for again, a little later, like a chunk that did not come (chunk-plugin.mjs). */
const run = (q: CompareAsk) => once(q).catch((e) => (e instanceof NotStarted ? new Promise((ok) => setTimeout(ok, 500)).then(() => once(q)) : Promise.reject(e)))
