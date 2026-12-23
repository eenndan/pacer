// The corners' analysis, off the page's thread (WEB-107); the worker goes with its answer. Four pages ask it: a lap's, a
// track's and the head-to-head (WEB-112), and the walk through a lap (WEB-120).

import type { Answer, Ask, AskParts, AskWalk, Parts } from './corners.worker'
import type { Walk } from './lessonWork'

export function askCorners(q: Ask): Promise<Answer>
export function askCorners(q: AskParts): Promise<Parts>
export function askCorners(q: AskWalk): Promise<Walk>
export function askCorners(q: Ask | AskParts | AskWalk): Promise<Answer | Parts | Walk> {
  // One that did not even start is asked for again, a little later, like a chunk that did not come (chunk-plugin.mjs).
  return run(q).catch((e) => (e instanceof NotStarted ? new Promise((ok) => setTimeout(ok, 500)).then(() => run(q)) : Promise.reject(e)))
}

class NotStarted extends Error {}

function run(q: Ask | AskParts | AskWalk): Promise<Answer | Parts | Walk> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./corners.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Answer | Parts | Walk>) => { ok(e.data); w.terminate() }
    w.onerror = (e) => { no(e.message ? new Error(e.message) : new NotStarted('the corners worker did not start')); w.terminate() }
    w.postMessage(q)
  })
}
