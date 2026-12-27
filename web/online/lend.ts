// SRV-62: this browser's own reading of two laps' films, given to what its person posted of them.
import { type CompareAsk } from '../src/compare/types'
import { plainAnswer, wandered, withRoad } from '../src/compare/ask'
import { knownOf, filmed, fileOf } from '../src/compare/filmed'
import { pack } from '../src/compare/lay'
import type { Slot } from '../src/compare/store'
import { postedOne, sourced } from '../src/compare/storeLaps'
import { toast } from '../src/kit/toast'
import { api } from '../src/social/api'
import { who } from './seen'
import { ask } from './wire'

const done = new Set<string>()
let before: Promise<unknown> = Promise.resolve()
/** One pair after another: each reads two films. */
export function lend(on: string, lap: string, work: boolean): Promise<void> {
  const by = who(), key = [by, ...[on, lap].sort(), work].join(' ')
  if (!by || done.has(key)) return Promise.resolve()
  done.add(key)
  const now = before.then(() => one(on, lap, work, by)).catch((e) => { done.delete(key); throw e })
  before = now.catch(() => {})
  return now
}
async function one(on: string, lap: string, work: boolean, by: string): Promise<void> {
  const posts = await Promise.all([api.post(on), api.post(lap)]), [laps, { track }] = await Promise.all([Promise.all([api.telemetry(on), api.telemetry(lap)]), api.track(posts[0].track.id)])
  const got = posts.map((post, i): Slot => ({ key: post.id, post, tele: laps[i]!, whole: true })), slots = (await sourced(got)) ?? got, one = postedOne(slots), q: CompareAsk = { laps, ref: 0, outline: track.outline, ...(one ? { one } : {}) }, base = await plainAnswer(q)
  if (!wandered(q, base, 1) || !base.laps[1]!.real) return
  let is = await knownOf(slots, q, 1), read = false
  if (!is && work) {
    toast('Corner times go by GPS until your browser has read the two films', { news: () => who() === by && !read })
    // As on Compare: whatever plays on the page comes first.
    await filmed(slots, q, 1, () => [...document.querySelectorAll('video')].some((v) => !v.paused), new AbortController().signal)
    is = await knownOf(slots, q, 1)
    read = true
  }
  if (!is?.row.cm.length || who() !== by) return
  // SRV-95: of two laps of one recording what the camera felt goes with it too, as places on the lap like the films'; and that they are, for of such more can be told.
  const felt = await withRoad(q), [x, y] = is.turned && !felt ? [1, 0] as const : [0, 1] as const, films = is.row.small ?? pack(is.row, laps[x]!.t.at(-1)! - laps[x]!.t[0]!, laps[y]!.lengthM), small = felt ?? (films && one ? `${films}.` : films), files = [x, y].map((i) => posts[i]!.media?.video && fileOf(posts[i]!.media!.video!))
  if (small) await ask('more/laid/put', [posts[x]!.id, posts[y]!.id, files, small])
  if (read) toast('Placed by the two films now: whoever opens your comparison has the same corner times', { news: () => who() === by })
}
