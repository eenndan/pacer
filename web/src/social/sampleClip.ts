// The videos of the sample laps (WEB-105), drawn by this browser (world/clip.worker.ts, brought in by poster.worker.ts) and played while they are (video/reels.ts, WEB-226);
// then kept where a shared lap's clip is kept. Asked for by the local api when such a lap is read; a server would simply have the file.

import { Reel, canStream, reelUrl, reels } from '../video/reels'
import { sampleRow } from '../watch/beginSample'
import type { ClipAsk, ClipTold } from '../world/clip.worker'
import type { Lap } from '../world/film'
import { claim, tell } from './clipState'
import { SAMPLE_FPS, clipFile, clipNames, isSampleFile, removeClip, sampleFile, sampleFrames } from './clipStore'
import type { LapPost, LapTrace } from './contracts'
import { atFraction } from './maths'
import { middleOf } from './synthetic'

type Of = Pick<LapPost, 'id' | 'track' | 'author' | 'conditions'>
/** `?sample-strip`: each frame with its number in 16 cells along its foot, for a test that must know which one is on the screen. */
const strip = (): boolean => new URLSearchParams(location.search).has('sample-strip')
const lapOf = (p: Of, { t, x, y }: LapTrace): Lap => ({ t, x, y, trackId: p.track.id, trackName: p.track.name, conditions: p.conditions, seed: p.author.avatarSeed, middle: middleOf(p.track.id) ?? undefined })

/** Some 6 MB each: so many are kept, the newest. */
const KEEP = 48
async function prune(): Promise<string[]> {
  const mine = (await clipNames()).filter((n) => n.endsWith('.mp4') && isSampleFile(n.slice(0, -4))).map((n) => n.slice(0, -4))
  if (mine.length <= KEEP) return []
  const aged = await Promise.all(mine.map(async (n) => [n, (await (await clipFile(n, 'mp4')).getFile()).lastModified] as const)), old = aged.sort((a, b) => b[1] - a[1]).slice(KEEP).map(([n]) => n)
  for (const n of old) await removeClip(n)
  return old
}

// Two at work, for two laps side by side. Each holds what it was given; what nobody looks at waits here until one of them is idle.
interface Hand { w: Worker; at: Set<Making> }
interface Making { id: string; ask: Extract<ClipAsk, { ask: 'make' }>; reel: Reel; watched: boolean; hand: Hand | null; ok: (gone: string[]) => void; no: (e: Error) => void }
const HANDS = 2, AHEAD = 4   // so many are made before they are asked to be seen; an older wish than that is forgotten until it is watched
const hands: Hand[] = [], waiting: Making[] = []

function hire(): Hand {
  const h: Hand = { w: new Worker(new URL('../world/poster.worker.ts', import.meta.url), { type: 'module' }), at: new Set() }
  const all = (line: string) => { hands.splice(hands.indexOf(h), 1); h.w.terminate(); for (const m of h.at) { m.reel.end(false); m.no(new Error(line)) } }
  h.w.onerror = (e) => all(e.message || 'the worker stopped')
  h.w.onmessage = ({ data }: MessageEvent<ClipTold>) => {
    const m = [...h.at].find((x) => x.id === data.id)
    if (!m) return
    if (data.part) m.reel.add(data.part)
    if (data.fraction !== undefined) { claimed(m.id, data.fraction) }
    if (data.line !== undefined) { m.reel.end(false); m.no(new Error(data.line)) }
    if (data.done) m.reel.end(true, data.done)
    if (data.kept !== undefined) void prune().catch(() => []).then(m.ok)
    if (data.line !== undefined || data.kept !== undefined) { h.at.delete(m); next() }
  }
  hands.push(h)
  return h
}
const claimed = (id: string, f: number) => { if (canStream()) return; claim(id).fraction = f; tell(id) }
const load = (h: Hand) => [...h.at].filter((m) => m.watched).length * 100 + h.at.size
const freest = (): Hand => (hands.length < HANDS && hands.every((h) => h.at.size) ? hire() : [...hands].sort((a, b) => load(a) - load(b))[0]!)
function give(m: Making, h: Hand): void {
  const i = waiting.indexOf(m)
  if (i >= 0) waiting.splice(i, 1)
  m.hand = h
  h.at.add(m)
  h.w.postMessage({ ...m.ask, watched: m.watched } satisfies ClipAsk)
}
function next(): void {
  const h = freest()
  if (h.at.size) return
  const m = waiting.pop()   // the latest wish
  if (m) { give(m, h); next() }
}

/** The lap's video, begun if it was not. `made`: it is kept as a file; answers with the files that made room for it. */
export function makeSample(p: Of, trace: LapTrace): { url: string; made: Promise<string[]> | null } {
  const { id } = p, url = reelUrl(id), had = reels.get(id)
  if (had && !had.failed) return { url, made: null }
  let m: Making
  const made = new Promise<string[]>((ok, no) => {
    const reel = new Reel(sampleFrames(trace.t[trace.t.length - 1]!) / SAMPLE_FPS, {
      watched: (on) => { m.watched = on; if (m.hand) m.hand.w.postMessage({ ask: 'watched', id, on } satisfies ClipAsk); else if (on) give(m, freest()) },
      aim: (s, plays) => m.hand?.w.postMessage({ ask: 'aim', id, s, plays } satisfies ClipAsk),
    })
    m = { id, ask: { ask: 'make', id, lap: lapOf(p, trace), lengthM: trace.lengthM, file: sampleFile(id), strip: strip(), watched: false, from: atFraction(trace.t, sampleRow(id)?.f ?? 0) }, reel, watched: !canStream(), hand: null, ok, no }
    reels.set(id, reel)
  })
  waiting.push(m!)
  while (waiting.length > AHEAD) waiting.shift()
  if (m!.watched) give(m!, freest()); else next()
  return { url, made }
}

/** Both made ready, on a lap that is likely to be the first. */
export function warm(p: Of, trace: LapTrace): void {
  while (hands.length < HANDS) hire().w.postMessage({ ask: 'warm', lap: lapOf(p, trace) } satisfies ClipAsk)
}
