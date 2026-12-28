// The steering of two videos side by side (pairSync.ts), held without a browser (WEB-141): two <video>s of 30 frames a
// second on a screen of 60 Hz, in a time of this file's own. Each clock runs exactly at its rate; what is told of it is what
// requestVideoFrameCallback tells, the frame shown and the refresh it came with, so up to a refresh late.
//   npm run check:pair
// What loses frames in Chrome is a rate that shakes, not one that is set often (numbers: docs/WEB-REPORT.md), so that is held:
// how far the rate set is from the one the two laps ask for, and that the two stay together.

import { SeamFilm } from '../video/seam'
import './lineWait'
import { PairSync } from './pairSync'

const FPS = 30, HZ = 60
let now = 0
const frames = new Set<(t: number) => void>()
class Video extends EventTarget {
  paused = true
  ended = false
  readyState = 4
  loop = false
  error = null
  readonly classList = { toggle: () => {} }
  /** `late`: this long after it is told to play it moves, s. `line`: seconds of film that come in a second, from the start on. */
  constructor(readonly duration = 100, private readonly late = 0, private readonly line = Infinity) { super(); if (line < Infinity) this.readyState = 1 }
  /** Come so far, s. */
  private got = 0
  get networkState() { return this.got < this.duration && this.line < Infinity ? 2 : 1 }
  get buffered() { return { length: 1, start: () => 0, end: () => (this.line < Infinity ? this.got : this.duration) } }
  /** How often it was sent elsewhere. */
  seeks = 0
  private wait = 0
  private rate = 1
  private s = 0
  private sought = false
  private told = -1
  private next: ((n: number, m: { mediaTime: number; expectedDisplayTime: number }) => void) | null = null
  /** Every rate it was given, and when. */
  rates: [number, number][] = []
  get seeking() { return this.sought }
  get currentTime() { return this.s }
  set currentTime(t: number) { this.seeks++; this.s = t; this.sought = true; this.ended = false }
  get playbackRate() { return this.rate }
  set playbackRate(r: number) { this.rate = r; this.rates.push([now, r]) }
  requestVideoFrameCallback(f: typeof this.next) { this.next = f; return 1 }
  play() { if (this.paused) this.wait = this.late; this.paused = false; return Promise.resolve() }
  pause() { if (this.paused) return; this.paused = true; this.dispatchEvent(new Event('pause')) }
  /** The screen's next refresh, `dt` s on. */
  refresh(dt: number) {
    if (this.line < Infinity) {
      this.got = Math.min(this.duration, this.got + this.line * dt)
      const was = this.readyState
      this.readyState = this.got >= this.duration || this.got > this.s + 0.1 ? 3 : this.got > this.s ? was : 1
      if (was >= 3 && this.readyState < 3 && !this.paused) this.dispatchEvent(new Event('waiting'))
      if (this.readyState < 3) return
    }
    if (this.sought) { this.sought = false; this.told = -1; this.dispatchEvent(new Event('seeked')) }
    else if (!this.paused && this.wait > 0) this.wait -= dt
    else if (!this.paused) this.s += dt * this.rate
    if (this.s >= this.duration && !this.paused) { this.s = this.duration; this.ended = true; this.pause(); this.dispatchEvent(new Event('ended')) }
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
// What they put off is put off in this file's time too.
const truly = globalThis.setTimeout, put = new Map<number, [at: number, f: () => void]>()
let timers = 0
globalThis.setTimeout = ((f: () => void, ms = 0) => { put.set(++timers, [now + ms, f]); return timers }) as unknown as typeof setTimeout
globalThis.clearTimeout = ((id: number) => { put.delete(id) }) as typeof clearTimeout
const due = () => { for (const [id, [at, f]] of [...put]) if (at <= now && put.delete(id)) f() }

/** B's rate at each second of A's lap. → how far from it the one set was (root mean square, %), and how far apart the two (frames: median, p99). */
async function drive(rate: (s: number) => number, speed: number, even = false) {
  const N = 201, T = 40, ta: number[] = [], tb: number[] = []
  for (let i = 0, b = 0; i < N; i++) { ta.push((i * T) / (N - 1)); tb.push(b); b += (T / (N - 1)) * rate(((i + 0.5) * T) / (N - 1)) }
  now = 0
  frames.clear()
  const a = new Video(), b = new Video(), p = new PairSync(a as unknown as HTMLVideoElement, b as unknown as HTMLVideoElement, ta, tb, FPS)
  p.rate = speed
  p.even = even
  p.seek(0.0127)   // inside a frame, as it is after any pause
  p.toggle()
  let from = 0, most = 0
  const off: number[] = [], apart: number[] = []
  while (a.currentTime < (speed < 1 ? 8 : T - 1)) {
    now += 1000 / HZ
    a.refresh(1 / HZ)
    b.refresh(1 / HZ)
    for (const f of [...frames]) { frames.delete(f); f(now) }
    due()
    await new Promise((ok) => truly(ok, 0))
    if (now > 200000) throw new Error('it does not play')
    if (a.paused) continue
    from ||= now
    if (now - from < 400) continue
    const x = (a.currentTime / T) * (N - 1), i = Math.floor(x)
    off.push(b.playbackRate / (even ? a.playbackRate : speed) / rate(a.currentTime) - 1)
    most = Math.max(most, b.playbackRate)
    apart.push(Math.abs(b.currentTime - (tb[i]! + (tb[i + 1]! - tb[i]!) * (x - i))) * FPS)
  }
  p.close()
  apart.sort((x, y) => x - y)
  return { shake: 100 * Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length), median: apart[apart.length >> 1]!, p99: apart[Math.floor(0.99 * apart.length)]!, sets: b.rates.length, most }
}

/** Lap A runs over into the next file at 5 s, which is `late` in moving (WEB-242). → A's frames over the seam, and how far apart the two at the most, frames. */
async function over(late: number) {
  const N = 201, T = 10, SEAM = 5, t = Array.from({ length: N }, (_, i) => (i * T) / (N - 1))
  now = 0
  frames.clear()
  put.clear()
  const one = new Video(SEAM), two = new Video(20, late), a = new SeamFilm([one, two] as unknown as [HTMLVideoElement, HTMLVideoElement], SEAM), b = new Video(), p = new PairSync(a, b as unknown as HTMLVideoElement, t, t, FPS)
  const seen: number[] = []
  let apart = 0, stood = 0, was = 0
  p.seek(0.35)
  p.toggle()
  while (a.currentTime < 7.5) {
    now += 1000 / HZ
    for (const v of [one, two, b]) v.refresh(1 / HZ)
    for (const f of [...frames]) { frames.delete(f); f(now) }
    due()
    await new Promise((ok) => truly(ok, 0))
    if (now > 60000) throw new Error('it stays at the seam')
    if (a.paused || now < 700) continue
    const k = Math.min(Math.floor(a.currentTime * FPS + 1e-6), a.currentTime < SEAM + 1e-9 && !two.currentTime ? SEAM * FPS - 1 : Infinity)
    if (seen[seen.length - 1] !== k) { stood = Math.max(stood, seen.length ? now - was : 0); was = now; seen.push(k) }
    apart = Math.max(apart, Math.abs(a.currentTime - b.currentTime) * FPS)
  }
  // Back over it while it plays, and stopped there.
  p.seek(0.45)
  for (let i = 0; i < 20; i++) { now += 1000 / HZ; for (const v of [one, two, b]) v.refresh(1 / HZ); due(); await new Promise((ok) => truly(ok, 0)) }
  const back = !one.paused && two.paused && two.currentTime === 0 && Math.abs(a.currentTime - b.currentTime) * FPS < 1.5
  p.toggle()
  due()
  const rest = one.paused && b.paused
  p.close()
  a.close()
  return { lost: seen.slice(1).filter((x, i) => x > seen[i]! + 1).length, stood, apart, back, rest }
}

/** SRV-92: the line brings each film slower than it plays, and the second slower than the first. → how far apart what is shown, frames; how often the second was sent
 *  after the first; how often the two stood, and how long in all, s. */
async function dry(): Promise<{ p95: number; seeks: number; stands: number; stood: number; end: number }> {
  const N = 201, T = 20, t = Array.from({ length: N }, (_, i) => (i * T) / (N - 1))
  now = 0
  frames.clear()
  put.clear()
  const a = new Video(T + 1, 0, 0.8), b = new Video(T + 1, 0, 0.65), p = new PairSync(a as unknown as HTMLVideoElement, b as unknown as HTMLVideoElement, t, t, FPS), apart: number[] = []
  let stands = 0, stood = 0, was = 0, still = false
  p.toggle()
  while (a.currentTime < T - 0.5 && now < 90_000) {
    now += 1000 / HZ
    for (const v of [a, b]) v.refresh(1 / HZ)
    for (const f of [...frames]) { frames.delete(f); f(now) }
    due()
    await new Promise((ok) => truly(ok, 0))
    if (a.paused) continue
    apart.push(Math.abs(a.currentTime - b.currentTime) * FPS)
    const stop = a.currentTime === was
    if (stop) { stood += 1 / HZ; if (!still) stands++ }
    still = stop
    was = a.currentTime
  }
  p.close()
  apart.sort((x, y) => x - y)
  return { p95: apart[Math.floor(0.95 * apart.length)]!, seeks: b.seeks, stands, stood, end: a.currentTime }
}

/** SRV-102: on a line only just quick enough both play, and are sent to another place, at half speed, where the line will be in a moment. → how long they stand there, s. */
async function sent(line = 1.1, again = false): Promise<number> {
  const N = 201, T = 60, t = Array.from({ length: N }, (_, i) => (i * T) / (N - 1))
  now = 0
  frames.clear()
  put.clear()
  const a = new Video(T + 1, 0, line), b = new Video(T + 1, 0, line), p = new PairSync(a as unknown as HTMLVideoElement, b as unknown as HTMLVideoElement, t, t, FPS)
  const run = async (until: () => boolean) => { while (!until() && now < 90_000) { now += 1000 / HZ; for (const v of [a, b]) v.refresh(1 / HZ); for (const f of [...frames]) { frames.delete(f); f(now) } due(); await new Promise((ok) => truly(ok, 0)) } }
  p.toggle()
  await run(() => a.currentTime > 5)
  p.rate = 0.5
  // `again`: they stand already, for the line did not keep up.
  if (again) { const stands = () => a.playbackRate === 0; p.rate = 1; await run(stands); p.rate = 0.5 }
  const at = a.buffered.end() + 0.2, from = now
  p.seek(at / T)
  // As a browser tells it: it waits while it is on its way there.
  for (const v of [a, b]) v.dispatchEvent(new Event('waiting'))
  await run(() => a.currentTime > at + 0.05)
  p.close()
  return (now - from) / 1000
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
{
  // Even pace (WEB-255): the second never runs at much over twice the speed, and the two stay together all the same.
  const r = await drive((s) => 0.95 * Math.exp(0.75 * Math.sin(s * 0.8) + 0.5 * Math.sin(s * 2.1)), 1, true), ok = r.most < 2.35 && r.median < 0.3 && r.p99 < 1.5
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} at an even pace: the second at ${r.most.toFixed(2)}× at the most (limit 2.35); apart ${r.median.toFixed(2)} frames at the median, ${r.p99.toFixed(2)} at p99 (limits 0.3, 1.5)`)
}
for (const [name, late, stood, apart] of [['a lap over two files', 0.035, 70, 2.5], ['the next file 0.7 s late', 0.7, 900, 5]] as const) {
  const r = await over(late), ok = !r.lost && r.stood < stood && r.apart < apart && r.back && r.rest
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}: ${r.lost} jumps, a frame stood ${r.stood.toFixed(0)} ms at the most (limit ${stood}), the two apart ${r.apart.toFixed(1)} frames (limit ${apart})${r.back ? '' : '; not played on after a seek back'}${r.rest ? '' : '; one plays on when stopped'}`)
}
{
  const r = await dry(), ok = r.p95 < 5 && r.seeks <= 8 && r.stands <= 8 && r.end > 19
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} on a line too slow for both: ${r.p95.toFixed(1)} frames apart at the 95th of 100 (limit 5), the second sent after the first ${r.seeks} times (limit 8); they stood ${r.stands} times (limit 8), ${r.stood.toFixed(1)} s in all${r.end > 19 ? '' : '; they did not come to the end'}`)
}
{
  const r = await sent(0.8, true), ok = r < 3
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} sent to a corner while they stand: ${r.toFixed(2)} s there (limit 3)`)
}
{
  const r = await sent(), ok = r < 1.6
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'FAIL '} sent to a corner while they load: they stand ${r.toFixed(2)} s there (limit 1.6)`)
}
process.exit(bad ? 1 : 0)
