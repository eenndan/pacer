// The corners' analysis, off the page's thread (WEB-107); the worker goes with its answer. Three pages ask it: a lap's, a
// track's and the head-to-head (WEB-112).

import type { Answer, Ask, AskParts, Parts } from './corners.worker'

export function askCorners(q: Ask): Promise<Answer>
export function askCorners(q: AskParts): Promise<Parts>
export function askCorners(q: Ask | AskParts): Promise<Answer | Parts> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./corners.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Answer | Parts>) => { ok(e.data); w.terminate() }
    w.onerror = (e) => { no(new Error(e.message || 'the corners worker did not start')); w.terminate() }
    w.postMessage(q)
  })
}
