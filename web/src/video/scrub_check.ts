// A drag over a recording whose decoder is slower than the hand (SRV-31): a made-up <video>, 60 frames a second, a key frame a second, that takes
// 25 ms at a key frame and 3 ms for each frame after it. Held: many pictures while it moves, each told to the marker, and at rest the very frame.
import type { ChapterFile, Session } from '../contracts'
import { madeTime } from './madeTime'

const F = 1001 / 60000, KEY = 60 * F, DUR = 1000
class Video extends EventTarget {
  paused = true; ended = false; muted = true; playsInline = true; preload = ''; seeking = false; readyState = 4; videoWidth = 1; videoHeight = 1; playbackRate = 1; defaultPlaybackRate = 1
  duration = DUR; loop = false; error = null; sent: number[] = []
  /** Where the film stood each time it was set going, and what a key frame takes, ms. */
  went: number[] = []; slow = 25
  /** From when to when each picture was on its way, ms; and the decoder it shares with other films, which serves one after another: free from then on. */
  way: [from: number, to: number][] = []; by = { free: 0 }
  private t = 0; private cb: ((now: number, m: object) => void) | null = null; private n = 0; private s = ''
  get src() { return this.s }
  set src(v: string) { this.s = v; this.t = 0; setTimeout(() => { this.dispatchEvent(new Event('loadedmetadata')); this.show(0) }, 5) }
  get currentTime() { return this.t }
  set currentTime(v: number) { this.t = v; this.seeking = true; this.sent.push(v); const k = Math.floor(v / F + 1e-6), now = performance.now(); this.by.free = Math.max(now, this.by.free) + this.slow + 3 * (k % 60); this.way.push([now, this.by.free]); setTimeout(() => { this.show(k * F); this.seeking = false; this.dispatchEvent(new Event('seeked')) }, this.by.free - now) }
  private show(mediaTime: number) { const f = this.cb; this.cb = null; f?.(performance.now(), { mediaTime, presentationTime: performance.now(), presentedFrames: ++this.n }) }
  requestVideoFrameCallback(f: (now: number, m: object) => void) { this.cb = f; return 1 }
  cancelVideoFrameCallback() {}
  pause() { this.paused = true }
  async play() { if (this.paused) this.went.push(this.t); this.paused = false }
  removeAttribute() {} load() {}
}
const g = globalThis as Record<string, unknown>
g.window = globalThis
g.location = new URL('http://localhost/')
const { VideoSync } = await import('./videoSync')
const wait = madeTime()
let bad = 0
const hold = (is: boolean, what: string) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }

const open = (v: Video, keyS: number | undefined) => new VideoSync(v as unknown as HTMLVideoElement, [0, 1].map(() => ({ file: new Blob(['x']) })) as unknown as ChapterFile[],
  { mediaT: Float64Array.from({ length: 200 }, (_, i) => i * 10), raw: { chapterMediaStartS: [0, DUR], chapterDurationS: [DUR, DUR], video: [{ keyS }, { keyS }] } } as unknown as Session)
async function drag(keyS: number | undefined, from: number, to: number) {
  const v = new Video(), s = open(v, keyS)
  s.seek(1500.3)
  await wait(400)
  const told: number[] = []
  s.onFrame((_, t) => told.push(t))
  for (let i = 0; i <= 60; i++) { s.seek(from + (to - from) * i / 60); await wait(16) }
  const moving = told.length
  await wait(500)
  const end = s.currentT, aim = s.aimT
  s.destroy()
  return { moving, end, aim, told }
}
const quick = await drag(KEY, 100, 400), blind = await drag(undefined, 100, 400), near = await drag(KEY, 100, 100.5)
hold(quick.moving >= 14, `into another file and on through it: ${quick.moving} pictures in a second, each told (${blind.moving} without the key frames)`)
hold(blind.moving >= 4, 'pictures behind the hand are told too, though the file is new')
for (const [r, to, name] of [[quick, 400, 'quick'], [blind, 400, 'blind'], [near, 100.5, 'near']] as const) hold(Math.abs(r.end - to) <= F + 2e-3 && r.aim === r.end, `${name}: at rest the frame asked for (${((r.end - to) * 1000).toFixed(0)} ms)`)
hold(near.told.every((t) => t > 99.9 && t < 100.6), 'within one second of film the frames themselves')

// Let go of with a seek still on its way, it plays from the place asked for, not from the key frame beside it (SRV-42).
{
  const v = new Video(), s = open(v, KEY)
  s.seek(100)
  await wait(400)
  s.seek(200.4)
  s.seek(300.4)
  s.play()
  await wait(400)
  hold(v.went.length === 1 && Math.abs(v.went[0]! - 300.4) < F && Math.abs(v.sent.at(-1)! - 300.4) < F && v.sent.length === 3, `played from the place asked for (${v.went.map((t) => (t - 300.4).toFixed(2))} s off, ${v.sent.length} seeks)`)
  s.destroy()
}

// Two laps of it side by side (social/pairSync.ts), along a lap of 50 s.
const { PairSync } = await import('../social/pairSync')
async function pair(keyS: number | undefined) {
  const v = [new Video(), new Video()], at = [100, 300].map((x) => Array.from({ length: 201 }, (_, i) => x + i / 4)), shown = [0, 0]
  const p = new PairSync(v[0] as unknown as HTMLVideoElement, v[1] as unknown as HTMLVideoElement, at[0]!, at[1]!, 1 / F, undefined, (i) => { shown[i]!++ }, 1 / F, [keyS, keyS])
  p.seek(0)
  await wait(400)
  shown.fill(0)
  for (let i = 0; i <= 60; i++) { p.seek(0.9 * i / 60); await wait(16) }
  const moving = Math.min(...shown)
  await wait(500)
  const off = Math.max(...v.map((x, i) => Math.abs(x.currentTime - at[i]![0]! - 45))), still = p.settled
  p.close()
  return { moving, off, still }
}
const both = await pair(KEY), slow = await pair(undefined)
hold(both.moving > 1.5 * slow.moving, `two laps: ${both.moving} pictures of each in a second (${slow.moving} without the key frames)`)
hold(both.off <= F && both.still && slow.off <= F, 'two laps: at rest the frames asked for')

// Three and four laps (compare/follow.ts), all of one decoder: while the bar is dragged the films beside the two in front take turns, which leaves the
// decoder to those in front (SRV-38). How much sooner their pictures come is Chrome's to say; held here is that the turns are kept and that nobody is left out.
{
  const { follow, turns } = await import('../compare/follow')
  /** `hangs`: a third of the way on the third film's decoder answers no more. */
  const laps = async (n: number, turn: ReturnType<typeof turns>, hangs = false) => {
    const by = { free: 0 }, v = Array.from({ length: n }, () => Object.assign(new Video(), { by })), at = v.map((_, i) => Array.from({ length: 201 }, (_, k) => 100 * (i + 1) + k / 4)), as = v as unknown as HTMLVideoElement[]
    const p = new PairSync(as[0]!, as[1]!, at[0]!, at[1]!, 1 / F, undefined, undefined, 1 / F, [KEY, KEY]), more = as.slice(2).map((x, i) => follow(x, at[i + 2]!, 1 / F, () => ({ playing: false, f: p.place, t: at[0]!, rate: 1 }), KEY, turn))
    p.seek(0)
    await wait(800)
    // The first step is a jump like any other, its own frame at once; the turns are of what follows it.
    for (let i = 0; i <= 150; i++) { if (i === 3) for (const x of v) x.way = []; if (hangs && i === 50) Object.assign(v[2]!, { by: { free: 0 }, slow: 1e9 }); p.seek(0.9 * (0.5 - 0.5 * Math.cos(i / 25))); await wait(16) }
    const others = v.slice(2).map((x) => x.way.length), ways = v.slice(2).flatMap((x) => x.way).sort((a, b) => a[0] - b[0]), next = ways.slice(1).map((w, i) => [w[0] - ways[i]![0], w[0] - ways[i]![1]] as const)
    await wait(1500)
    const still = v.every((x, i) => !x.seeking && Math.abs(x.currentTime - at[i]![0]! - 50 * p.place) <= F) && more.every((m) => m.ready())
    p.close()
    for (const m of more) m.stop()
    return { others, apart: Math.min(...next.map((x) => x[0])), alone: next.every((x) => x[1] >= 0), still }
  }
  for (const n of [3, 4]) {
    const r = await laps(n, turns())
    hold(r.alone && r.apart >= 100 && Math.min(...r.others) >= 5 && Math.max(...r.others) - Math.min(...r.others) <= 1, `${n} laps: the others ask one at a time, ${r.apart.toFixed(0)} ms apart at the least, ${r.others.join(' and ')} times`)
    hold(r.still, `${n} laps: at rest the frames asked for`)
  }
  const free = await laps(4, () => true), hung = await laps(4, turns(), true)
  hold(!free.alone && free.apart < 100, 'without the turns they do ask at once')
  hold(hung.others[1]! > hung.others[0]! + 3, `one that hangs does not hold up the other (${hung.others.join(' and ')} times)`)
}

// A decoder that takes longer than a rest, at the last frames of a film that ends just after a key frame would come (SRV-42).
{
  const { ClipSync } = await import('../social/clipSync'), v = new Video(), end = 40 * KEY + 0.03
  v.duration = end
  v.slow = 80
  const c = new ClipSync(v as unknown as HTMLVideoElement, [0, end], () => {}, () => {}, 1 / F, KEY)
  c.seek(0.2)
  c.seek(1)
  await wait(1500)
  hold(c.settled && Math.abs(v.currentTime - end) < F && v.sent.length <= 3, `the film's end is reached (${v.sent.length} seeks)`)
  c.close()
}
process.exit(bad ? 1 : 0)
