// One quiet line while the server cannot be reached (SRV-11), and the look whether it can again.
import { useEffect, useRef } from 'preact/hooks'
import './offline.css'

let out = false, bar: HTMLElement | null = null, timer = 0, wait = 0
const heard = new Set<() => void>()
/** What stands on the page not loaded: asked at every return until it is, for the line may be gone again before it answers (SRV-42). */
const missing = new Set<() => void>()
/** Runs `f` once the server answers again. */
export function whenBack(f: () => void): void { if (out) heard.add(f); else setTimeout(f, 0) }
/** What did not load for want of a line is asked for again by itself (instead.mjs: Failed, Empty). A refusal by the server is not. */
export function useBack(f: (() => void) | undefined): void {
  const now = useRef(f)
  now.current = f
  useEffect(() => { if (!out || !f) return; const again = () => now.current?.(); missing.add(again); return () => void missing.delete(again) }, [!f])
}
export const isOut = (): boolean => out

/** Something on the page came out of this browser. */
let old = false, slow = 0
export const fromHere = (): void => { if (old) return; old = true; if (bar?.isConnected) bar.textContent = words() }
const words = (): string => (!out ? 'The server is slow. Still waiting' : `${navigator.onLine ? "The server doesn't answer" : "You're offline"}${old ? '. What you see may be old' : ''}`)
/** From a question's start to the answer's: how long is too long to say nothing. */
export function waiting(): () => void {
  let on = false
  const t = setTimeout(() => { on = true; if (++slow === 1) draw() }, 7000)
  return () => { clearTimeout(t); if (on && !--slow) draw() }
}
function draw(): void {
  if (!out && !slow) return void bar?.remove()
  bar ??= Object.assign(document.createElement('button'), { type: 'button', className: 'off-line', title: 'Hide this line' })
  bar.setAttribute('role', 'status')
  bar.textContent = words()
  bar.onclick = () => bar?.remove()
  document.body.append(bar)
}
/** Told by every question (wire.ts): it was answered, or not. */
export function reached(yes: boolean): void {
  if (yes === !out) return
  out = !yes
  // SRV-59: a list that came out of this browser is not kept for the way back to Home: a lap posted just before the line went was not in it until the page was loaded anew.
  if (yes) { if (old) void import('../src/social/kept').then((m) => m.refreshFeed()); old = false; pictures() }
  draw()
  if (yes) { clearTimeout(timer); const run = [...heard, ...missing]; heard.clear(); for (const f of run) f() } else { wait = 4000; look() }
}
function look(): void {
  clearTimeout(timer)
  timer = window.setTimeout(() => void probe(), wait)
  wait = Math.min(wait * 1.6, 6e4)
}
async function probe(): Promise<void> {
  if (!out) return
  const there = navigator.onLine && await fetch('/api/more/account/state', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }).then((r) => r.headers.get('content-type')?.startsWith('application/json') ?? false, () => false)
  if (there) reached(true)
  else { if (bar?.isConnected) bar.textContent = words(); look() }
}
addEventListener('online', () => { if (out) { wait = 1000; void probe() } })
addEventListener('offline', () => reached(false))

// A picture that did not come leaves no torn sign, and comes with the line.
const torn = new Set<HTMLImageElement>()
addEventListener('error', (e) => { const i = e.target; if (i instanceof HTMLImageElement && i.src.startsWith(`${location.origin}/media/`)) { i.style.visibility = 'hidden'; torn.add(i) } }, true)
function pictures(): void {
  for (const i of torn) if (i.isConnected) { i.onload = () => { i.style.visibility = '' }; i.src = i.src }
  torn.clear()
}
