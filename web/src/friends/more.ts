// More of my laps to go in the file with one (WEB-284), so that a friend sees what I always do and what I did once: those of its recording, shared or
// not, where this browser has it, and those I shared at the track in the same class and conditions. No lap becomes a post by it.
import { evenly } from '../compare/habit'
import { sourceFor } from '../compare/mine'
import { fromPost } from '../compare/storeLaps'
import { api } from '../social/api'
import type { LapPost, LapSetup, SharedLap } from '../social/contracts'
import { telemetryOfLap, traceOfLap } from '../social/fromSession'
import { checkLap } from '../social/lapFile'
import { sectorsOf } from '../social/maths'
import { handed } from '../social/setup'

const SHOWN = 8
export interface MyLap { ms: number; timeS: number; setup?: LapSetup; make: (sharedAt: number, weight: boolean) => Promise<SharedLap> }
const ms = (s: number): number => Math.round(s * 1000)

/** A lap that was shared here, as it goes in a file: without its video and its day; with my weight only where I say so (WEB-283). */
export const plain = async (p: LapPost, sharedAt: number, weight: boolean): Promise<SharedLap> => {
  const [whole, telemetry, { track }] = await Promise.all([api.post(p.id), api.telemetry(p.id), api.track(p.track.id)])
  return checkLap({ ...whole, setup: handed(whole, weight), media: undefined, session: undefined, track, telemetry, sharedAt, visibility: 'private' })
}
/** Quickest first; of many some evenly from quick to slow, so that what I always do is not only my best (WEB-319). `not`: laps that are in the file already. */
export async function moreLaps(post: LapPost, not: readonly LapPost[]): Promise<MyLap[]> {
  const [from, shared] = await Promise.all([sourceFor(fromPost(post)).catch(() => null), api.myLaps(post.track.id).catch(() => [])]), took = new Set([post, ...not].map((p) => ms(p.lapTimeS))), out: MyLap[] = []
  const add = (l: MyLap): void => { if (!took.has(l.ms)) { took.add(l.ms); out.push(l) } }
  for (const p of shared) if (p.vehicleClass === post.vehicleClass && p.conditions === post.conditions && !p.source && !!p.demo === !!post.demo) add({ ms: ms(p.lapTimeS), timeS: p.lapTimeS, setup: p.setup, make: async (at, weight) => ({ ...(await plain(p, at, weight)), caption: '' }) })   // its words are nowhere on the sheet
  // The same kart on the same day: what the lap says of them is so of these.
  for (const l of from?.s.laps.filter((x) => x.clean) ?? []) add({ ms: ms(l.timeS), timeS: l.timeS, setup: post.setup, make: async (sharedAt, weight) => {
    const trace = traceOfLap(from!.s, l), telemetry = telemetryOfLap(from!.s, l), [{ track }, whole] = await Promise.all([api.track(post.track.id), api.post(post.id)])   // read anew: its driver may have been named since
    if (!trace || !telemetry) throw new Error('This lap has no line that can be compared.')
    return checkLap({ ...whole, setup: handed(whole, weight), media: undefined, session: undefined, caption: '', lapTimeS: trace.t.at(-1), sectorsS: sectorsOf(trace), trace, telemetry, track, sharedAt, visibility: 'private' })
  } })
  return evenly(out.sort((a, b) => a.ms - b.ms), SHOWN)
}
