// Laps compared, off the page's thread (WEB-205). Every page asks here, so one pair has one set of figures. The same question
// is answered once: the key is what the laps hold, not which object holds it, as each page reads its own.

import type { LapTelemetry, Track } from '../social/contracts'
import type { Asked, Said } from './compare.worker'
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
  const key = `${q.ref}${q.one ? ' one' : ''} ${lineKey(q.outline)} ${q.laps.map(lapKey).join(' ')}`, had = answers.get(key)
  answers.delete(key)
  const p = had ?? run(q)
  answers.set(key, p)   // the last asked is the last to go
  if (!had) p.catch(() => { if (answers.get(key) === p) answers.delete(key) })
  if (answers.size > KEPT) answers.delete(answers.keys().next().value!)
  return p
}
/** `lap` laid on `on`, place by place: what a page draws beside its own lap, and warps the other's clip by. */
export const askAligned = (on: LapTelemetry, lap: LapTelemetry, outline: Track['outline']): Promise<Aligned> => askCompare({ laps: [on, lap], ref: 0, outline }).then((a) => a.laps[1]!)

class NotStarted extends Error {}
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
