// Pictures for the sample's laps and tracks (WEB-207): `posterFor(post, ratio)` answers with the address of a still from the lap, drawn by
// this browser the first time (some 20 ms each, in a worker) and kept in its cache. Nothing is fetched. Null: this browser cannot draw it
// (no WebGL2), and the lap's line has to do.

import type { LapPost, Track } from '../social/contracts'
import { middleOf } from '../social/synthetic'
import type { Cam, Lap } from './film'
import { hash } from './livery'

export type Ratio = '4:5' | '3:4' | '16:9' | '9:16' | '1:1' | '3:1'
export const POSTER_SIZE: Record<Ratio, readonly [w: number, h: number]> = { '4:5': [1080, 1350], '3:4': [720, 960], '16:9': [1280, 720], '9:16': [900, 1600], '1:1': [720, 720], '3:1': [1440, 480] }
export interface PosterJob { key: string; lap: Lap; w: number; h: number; cam: Cam; corner: number; dice: number; /** So many seconds into the lap, not at a corner. */ s?: number }
export interface PosterDone { key: string; blob?: Blob; line?: string }
type Posted = Pick<LapPost, 'id' | 'track' | 'trace' | 'conditions'> & { author: Pick<LapPost['author'], 'avatarSeed'> }

/** Raised when the pictures change: the ones kept are drawn anew. */
const VERSION = 5, STORE = 'world-pictures', KEEP = 600
const urls = new Map<string, string>(), asked = new Map<string, Promise<string | null>>(), waiting = new Map<string, (b: Blob | null) => void>()
let worker: Worker | null = null, broken = false

/** Whether a lap is one of the sample's own, whose picture may be invented. */
export const isSample = (p: { id: string }): boolean => /^s\d+$/.test(p.id)

/** Under a roof there is nothing to see from the air. */
const ROOFED = new Set(['lantern-yard'])

/** Most laps are seen from beside the track, some from the kart or their driver's own head. */
function shotOf(p: Posted): Pick<PosterJob, 'cam' | 'corner' | 'dice'> {
  const dice = hash(p.id), k = (dice >>> 5) % 20
  // Under a roof the high camera stands on top of it: a black picture.
  if (k === 19 && ROOFED.has(p.track.id)) return { dice, corner: (dice >>> 11) % 5, cam: 'grid' }
  return { dice, corner: (dice >>> 11) % 5, cam: k < 8 ? 'track' : k < 11 ? 'nose' : k < 15 ? 'onboard' : k < 17 ? 'chase' : k < 19 ? 'grid' : 'high' }
}

function hire(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./poster.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<PosterDone>) => {
      if (data.line) { console.warn('[world]', data.line); broken = /WebGL2|world:/.test(data.line) }
      waiting.get(data.key)?.(data.blob ?? null)
      waiting.delete(data.key)
    }
    worker.onerror = (e) => { console.warn('[world]', e.message); broken = true; for (const f of waiting.values()) f(null); waiting.clear() }
  }
  return worker
}
function draw(job: PosterJob): Promise<Blob | null> {
  if (broken || typeof OffscreenCanvas === 'undefined') return Promise.resolve(null)
  return new Promise((ok) => { waiting.set(job.key, ok); hire().postMessage(job) })
}
/** On a first visit the painter is sent for before the first lap is known. */
const hireNow = (): void => void kept().then(async (c) => { if (typeof OffscreenCanvas !== 'undefined' && !(await c?.keys())?.length) hire() })

/** The pictures Home opened with the last time (WEB-267): out of the cache while the laps are still being read, so that a card has its own from its
 *  first frame. A key says all that a picture is of, so one that is not asked for is only not used. */
const FIRST = 'pacer.pictures', early = new Map<string, Promise<unknown>>()
let opening: string[] | null = null
/** Home opens: its painter, and its pictures. */
export function warmPosters(): void {
  hireNow()
  if (opening) return
  opening = []
  try {
    for (const key of (localStorage.getItem(FIRST) ?? '').split(' ').filter(Boolean).slice(0, 2)) early.set(key, caches.match(addressOf(key), { cacheName: STORE }).then(async (r) => { if (r) urls.set(key, URL.createObjectURL(await r.blob())) }).catch(() => {}))
  } catch { /* no storage: as on a first visit */ }
}
/** The newest sample lap, as soon as it is known: on a first visit its picture is drawn while the others are still being made (WEB-267). */
export const firstLap = (p: Posted): void => void kept().then(async (c) => { if (c && !(await c.keys()).length) void posterFor(p, '4:5') }).catch(() => {})
const addressOf = (key: string): string => new URL(`/world-poster/v${VERSION}/${key}`, location.origin).href

let store: Promise<Cache | null> | null = null
const kept = () => (store ??= (async () => {
  try {
    const c = await caches.open(STORE), keys = await c.keys(), old = keys.filter((k, i) => !k.url.includes(`/v${VERSION}/`) || i < keys.length - KEEP)
    void Promise.all(old.map((k) => c.delete(k)))
    return c
  } catch { return null }   // a private window: drawn again next time
})())

function picture(key: string, job: () => Omit<PosterJob, 'key'>): Promise<string | null> {
  let p = asked.get(key)
  if (!p) asked.set(key, (p = (async () => {
    await early.get(key)
    if (urls.has(key)) return urls.get(key)!
    const c = await kept(), at = addressOf(key), had = await c?.match(at).catch(() => undefined)
    const blob = had ? await had.blob() : await draw({ key, ...job() })
    if (!blob) return null
    if (!had) void c?.put(at, new Response(blob, { headers: { 'content-type': 'image/jpeg' } })).catch(() => {})
    const url = URL.createObjectURL(blob)
    urls.set(key, url)
    return url
  })()))
  return p
}
/** 'start': the first frame of the lap's video, which stands there until that plays; a number: the frame so many seconds on. */
export type As = 'start' | number | undefined
const keyOf = (p: Posted, ratio: Ratio, as?: As) => `${hash(`${p.id}|${p.track.id}|${p.author.avatarSeed}|${p.conditions}|${p.trace.t.at(-1)}`).toString(36)}-${ratio.replace(':', 'x')}${as === undefined ? '' : `-${typeof as === 'number' ? as.toFixed(1) : as}`}`

/** The still of this lap in this shape. */
export function posterFor(post: Posted, ratio: Ratio, as?: As): Promise<string | null> {
  const key = keyOf(post, ratio, as)
  if (opening && opening.length < 2 && ratio === '4:5' && as === undefined && !opening.includes(key)) {
    opening.push(key)
    try { localStorage.setItem(FIRST, opening.join(' ')) } catch { /* not kept: read when the card is there */ }
  }
  return picture(key, () => {
    const [w, h] = POSTER_SIZE[ratio], { t, x, y } = post.trace
    return { w, h, ...shotOf(post), ...(ratio === '3:1' ? { cam: 'track' as const } : {}), ...(as === undefined ? {} : { cam: 'onboard' as const, corner: -1, s: Number(as) || 0 }), lap: { t, x, y, trackId: post.track.id, trackName: post.track.name, conditions: post.conditions, seed: post.author.avatarSeed, middle: middleOf(post.track.id) ?? undefined } }
  })
}
/** The same if it is there already, for a first render that does not blink. */
export const posterNow = (post: Posted, ratio: Ratio, as?: As): string | null => urls.get(keyOf(post, ratio, as)) ?? null

/** A sample track from the air. */
export const trackPoster = (track: Pick<Track, 'id' | 'name' | 'lengthM'>, ratio: Ratio): Promise<string | null> => {
  const middle = middleOf(track.id)
  if (!middle || ROOFED.has(track.id)) return Promise.resolve(null)
  return picture(`t-${track.id}-${ratio.replace(':', 'x')}`, () => {
    const [w, h] = POSTER_SIZE[ratio], { x, y } = middle
    return { w, h, cam: 'air', corner: 0, dice: hash(track.id), lap: { t: x.map((_, i) => i / 8), x, y, trackId: track.id, trackName: track.name, conditions: 'Dry', seed: hash(track.id), middle } }
  })
}
