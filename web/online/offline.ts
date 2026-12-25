// One quiet line while the server cannot be reached (SRV-11), and the look whether it can again.
import './offline.css'

let out = false, bar: HTMLElement | null = null, timer = 0, wait = 0
const heard = new Set<() => void>()
/** Runs `f` once the server answers again. */
export function whenBack(f: () => void): void { if (out) heard.add(f); else setTimeout(f, 0) }
export const isOut = (): boolean => out

const words = (): string => (navigator.onLine ? "The server doesn't answer. You see what was here last" : "You're offline. You see what was here last")
function draw(): void {
  if (!out) return void bar?.remove()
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
  draw()
  if (yes) { clearTimeout(timer); const run = [...heard]; heard.clear(); for (const f of run) f() } else { wait = 4000; look() }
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
