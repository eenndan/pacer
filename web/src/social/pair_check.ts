// The steering of two videos side by side (pairSync.ts), held without a browser (WEB-141): two <video>s of 30 frames a
// second on a screen of 60 Hz, in a time of this file's own. Each clock runs exactly at its rate; what is told of it is what
// requestVideoFrameCallback tells, the frame shown and the refresh it came with, so up to a refresh late.
//   npm run check:pair
// What loses frames in Chrome is a rate that shakes, not one that is set often (numbers: docs/WEB-REPORT.md), so that is held:
// how far the rate set is from the one the two laps ask for, and that the two stay together.

import { PairSync } from './pairSync'

const FPS = 30, HZ = 60
let now = 0
const frames = new Set<(t: number) => void>()
class Video extends EventTarget {
  paused = true
  ended = false
  readyState = 4
  duration = 100
  private rate = 1
  private s = 0
  private sought = false
  private told = -1
  private next: ((n: number, m: { mediaTime: number; expectedDisplayTime: number }) => void) | null = null
  /** Every rate it was given, and when. */
  rates: [number, number][] = []
  get seeking() { return this.sought }
  get currentTime() { return this.s }
  set currentTime(t: number) { this.s = t; this.sought = true }
  get playbackRate() { return this.rate }
  set playbackRate(r: number) { this.rate = r; this.rates.push([now, r]) }
  requestVideoFrameCallback(f: typeof this.next) { this.next = f; return 1 }
  play() { this.paused = false; return Promise.resolve() }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')) }
  /** The screen's next refresh, `dt` s on. */
  refresh(dt: number) {
    if (this.sought) { this.sought = false; this.told = -1; this.dispatchEvent(new Event('seeked')) }
    else if (!this.paused) this.s += dt * this.rate
    const k = Math.floor(this.s * FPS + 1e-6), f = this.next
    if (k === this.told || !f) return
    this.told = k
    this.next = null
    f(now, { mediaTime: k / FPS, expectedDisplayTime: now })
  }
}
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true })
globalThis.requestAnimationFrame = (f) => { frames.add(f); return 1 }
globalThis.cancelAnimationFrame = () => {}

/** B's rate at each second of A's lap. → how far from it the one set was (root mean square, %), and how far apart the two (frames: median, p99). */
async function drive(rate: (s: number) => number, speed: number) {
  const N = 201, T = 40, ta: number[] = [], tb: number[] = []
  for (let i = 0, b = 0; i < N; i++) { ta.push((i * T) / (N - 1)); tb.push(b); b += (T / (N - 1)) * rate(((i + 0.5) * T) / (N - 1)) }
  now = 0
  frames.clear()
  const a = new Video(), b = new Video(), p = new PairSync(a as unknown as HTMLVideoElement, b as unknown as HTMLVideoElement, ta, tb, FPS)
  p.rate = speed
  p.seek(0.0127)   // inside a frame, as it is after any pause
  p.toggle()
  let from = 0
  const off: number[] = [], apart: number[] = []
  while (a.currentTime < (speed < 1 ? 8 : T - 1)) {
    now += 1000 / HZ
    a.refresh(1 / HZ)
    b.refresh(1 / HZ)
    for (const f of [...frames]) { frames.delete(f); f(now) }
    await new Promise((ok) => setTimeout(ok, a.paused ? 9 : 0))   // the start is waited for by timers
    if (now > 200000) throw new Error('it does not play')
    if (a.paused) continue
    from ||= now
    if (now - from < 400) continue
    const x = (a.currentTime / T) * (N - 1), i = Math.floor(x)
    off.push(b.playbackRate / speed / rate(a.currentTime) - 1)
    apart.push(Math.abs(b.currentTime - (tb[i]! + (tb[i + 1]! - tb[i]!) * (x - i))) * FPS)
  }
  p.close()
  apart.sort((x, y) => x - y)
  return { shake: 100 * Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length), median: apart[apart.length >> 1]!, p99: apart[Math.floor(0.99 * apart.length)]!, sets: b.rates.length }
}

let bad = 0
for (const [name, rate, speed, shake, median, p99] of [
  ['two laps alike', (s: number) => 1 + 0.12 * Math.sin(s * 0.9) + 0.06 * Math.sin(s * 2.3), 1, 1.2, 0.25, 1],
  ['0.3 to 3.3 times', (s: number) => 0.95 * Math.exp(0.75 * Math.sin(s * 0.8) + 0.5 * Math.sin(s * 2.1)), 1, 2.5, 0.25, 1.2],
  ['in slow motion', (s: number) => 1 + 0.12 * Math.sin(s * 0.9) + 0.06 * Math.sin(s * 2.3), 0.25, 5, 0.25, 0.5],
] as const) {
  const r = await drive(rate, speed), ok = r.shake < shake && r.median < median && r.p99 < p99
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}: the rate ${r.shake.toFixed(2)} % off what the laps ask for (limit ${shake}), set ${r.sets} times; apart ${r.median.toFixed(2)} frames at the median, ${r.p99.toFixed(2)} at p99 (limits ${median}, ${p99})`)
}
process.exit(bad ? 1 : 0)
