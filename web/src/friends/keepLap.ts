// A lap of a recording, never shared, becomes a lap of mine that only I see (WEB-229): what goes to a friend is a post, with its telemetry, its video
// and its page, so that the answer finds it again. Nothing is published by it.
import { asYours } from '../social/asYours'
import { covers } from '../analysis/beside'
import { store } from '../app/store'
import type { Lap, Session } from '../contracts'
import { sourceOf } from '../compare/storeLaps'
import type { Slot } from '../compare/store'
import { api } from '../social/api'
import type { Conditions, LapPost, Track, VehicleClass, Visibility } from '../social/contracts'
import { telemetryOfLap, traceOfLap } from '../social/fromSession'
import { refreshFeed, requestKey } from '../social/kept'
import { remember, sourcesOf, tokenOf } from '../social/mine'
import { trackOfLine } from '../social/sameTrack'

const ms = (s: number): number => Math.round(s * 1000)
export const canClip = (): boolean => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** The post already made of this very lap, if there is one. */
export async function postOf(s: Session, lap: Lap): Promise<LapPost | null> {
  const me = await api.me()
  if (!me) return null
  const same = (await Promise.all((await api.tracks()).map((t) => api.myLaps(t.id)))).flat().filter((p) => ms(p.lapTimeS) === ms(lap.timeS)), from = await sourcesOf(same.map((p) => p.id)), token = tokenOf(s)
  const hit = same.find((p) => from.get(p.id) === token)
  return hit ? api.post(hit.id) : null
}
function named(name: string | null, tracks: readonly Track[]): string {
  const has = (n: string) => tracks.some((t) => t.name.toLowerCase() === n.toLowerCase()), base = (name ?? 'My track').slice(0, 54)
  for (let i = 1; ; i++) { const n = i > 1 ? `${base} ${i}` : base; if (!has(n)) return n }
}
const key = requestKey()
export async function keepLap(slot: Slot, is: { vehicleClass: VehicleClass; conditions: Conditions; visibility?: Visibility }, video = true): Promise<LapPost> {
  if (!slot.local) return api.post(slot.key)
  const from = await sourceOf(slot.key)
  if (!from) throw new Error('This lap is not in this browser any more.')
  const { s, lap } = from, had = await postOf(s, lap)
  if (had) return had
  const trace = traceOfLap(s, lap)
  if (!trace) throw new Error('This lap has no line that can be compared.')
  if ((await asYours(s)) === null) throw new Error('Not posted: somebody else drove it.')
  const tracks = await api.tracks(), track = tracks.find((t) => t.id === slot.post.track.id) ?? trackOfLine(trace, tracks), open = store.get()
  const film = video && open.session === s && open.files.length > 0 && covers(s, lap) && canClip()
  const post = await api.share({ key: key.of([slot.key, is]), track: track ? { id: track.id } : { name: named(s.track.name, tracks) }, lapTimeS: lap.timeS, trace, telemetry: telemetryOfLap(s, lap) ?? undefined, visibility: 'private', ...is, caption: '', video: film, ...(open.session === s && open.demo ? { demo: true as const } : {}) })
  key.forget()
  await remember(s, lap.n, post.id, post.track.id)
  if (film) void import('../social/clips').then((m) => m.makeClip(post.id, s, open.files, lap))
  refreshFeed()
  return post
}
