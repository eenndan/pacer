// The corners' analysis, off the page's thread (WEB-107); the worker goes with its answer. Four pages ask it: a lap's, a
// track's and the head-to-head (WEB-112), and the walk through a lap (WEB-120).

import type { Answer, Ask, AskParts, AskWalk, Parts } from './corners.worker'
import type { Walk } from './lessonWork'

export function askCorners(q: Ask): Promise<Answer>
export function askCorners(q: AskParts): Promise<Parts>
export function askCorners(q: AskWalk): Promise<Walk>
export function askCorners(q: Ask | AskParts | AskWalk): Promise<Answer | Parts | Walk> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./corners.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Answer | Parts | Walk>) => { ok(e.data); w.terminate() }
    w.onerror = (e) => { no(new Error(e.message || 'the corners worker did not start')); w.terminate() }
    w.postMessage(q)
  })
}
