// What a page does not need for its first picture (WEB-348): a sheet, a menu, a tool. It is asked for once the page has settled, one after another
// in idle time; all of it at once as soon as a finger or a key goes down anywhere; and a single one when the mouse or the focus comes to its button
// (`near`). So a press does not wait, and the first picture did not either. Which part goes where: web/README.md.

export interface Soon<M> { (): Promise<M>; /** For the button it is behind. */ near: { onPointerEnter: () => void; onFocus: () => void } }

const waiting = new Set<() => Promise<unknown>>()
let timer: ReturnType<typeof setTimeout> | undefined, tries = 0
const idle: (f: () => void) => unknown = 'requestIdleCallback' in globalThis ? (f) => requestIdleCallback(f, { timeout: 2000 }) : (f) => setTimeout(f, 50)
const quiet = (load: () => Promise<unknown>): Promise<unknown> => { waiting.delete(load); return load().catch(() => {}) }   // a press asks again, and says so if it fails

function next(): void {
  timer = undefined
  // Something of the page still comes in: that first, for ten seconds at the most.
  if (tries++ < 20 && (document.readyState !== 'complete' || document.querySelector('[aria-busy=true]'))) return wait(500)
  const [one] = waiting
  if (one) idle(() => void quiet(one).then(() => { if (waiting.size) next() }))
}
const wait = (ms: number): void => { timer ??= setTimeout(next, ms) }
const all = (): void => { for (const load of [...waiting]) void quiet(load) }
if (typeof document !== 'undefined') for (const e of ['pointerdown', 'keydown']) addEventListener(e, all, { capture: true, passive: true })

/** `const sheet = soon(() => import('./Sheet'))`, once, where the module begins; then `sheet().then(…)` at the press. */
export function soon<M>(load: () => Promise<M>): Soon<M> {
  let had: Promise<M> | null = null
  const get = (): Promise<M> => { if (!had) { waiting.delete(get); had = load(); had.catch(() => (had = null)) } return had }
  waiting.add(get)
  if (typeof document !== 'undefined') { tries = 0; wait(1200) }
  const near = (): void => void get().catch(() => {})
  return Object.assign(get, { near: { onPointerEnter: near, onFocus: near } })
}
