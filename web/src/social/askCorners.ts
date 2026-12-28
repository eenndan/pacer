// The corners' analysis, off the page's thread (WEB-107). Two laps through the corners are compare/ask.ts's answer, put as
// the pages' table has it (WEB-205): every page that sets one pair side by side prints the same figures. The rest has a worker
// that goes with its answer: a track's parts (WEB-112) and the walk through a lap (WEB-120).

import { askCompare } from '../compare/ask'
import type { Aligned } from '../compare/types'
import type { LapTelemetry, Track } from './contracts'
import type { AskParts, AskWalk, Parts } from './cornerAsk'
import { type Compared, type Corner, comparedOf } from './learn'
import type { Walk } from './lessonWork'

export interface Ask { a: LapTelemetry; b: LapTelemetry | null; /** The track's, for its numbers. */ outline: Track['outline'] }
/** `b`: the other lap, laid on this one place by place. */
export interface Answer { corners: Corner[]; compared: Compared | null; b: Aligned | null }

export function askCorners(q: Ask): Promise<Answer>
export function askCorners(q: AskParts): Promise<Parts>
export function askCorners(q: AskWalk): Promise<Walk>
export function askCorners(q: Ask | AskParts | AskWalk): Promise<Answer | Parts | Walk> {
  if ('a' in q) {
    return askCompare({ laps: q.b ? [q.a, q.b] : [q.a], ref: 0, outline: q.outline }).then((w) => {
      const { corners, compared } = comparedOf(w, q.b ? 1 : 0)
      return { corners, compared: q.b ? compared : null, b: q.b ? w.laps[1]! : null }
    })
  }
  // One that did not even start is asked for again, a little later, like a chunk that did not come (chunk-plugin.mjs).
  return run(q).catch((e) => (e instanceof NotStarted ? new Promise((ok) => setTimeout(ok, 500)).then(() => run(q)) : Promise.reject(e)))
}

class NotStarted extends Error { code = 'unavailable' }   // its file did not come: to be asked again, as what has no answer

function run(q: AskParts | AskWalk): Promise<Parts | Walk> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../compare/compare.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Parts | Walk>) => { ok(e.data); w.terminate() }
    w.onerror = (e) => { no(e.message ? new Error(e.message) : new NotStarted('the corners worker did not start')); w.terminate() }
    w.postMessage(q)
  })
}
