// Laps by their driver, track or class, wherever they are (SRV-101): only the sixty newest were looked through, and "No lap like that" was said of a track's record.
import { found } from '../boards/few'
import { boardNear } from '../boards/places'
import { whoReads } from '../community/reader'
import type { LapPost } from '../community/types'
import { api } from '../social/api'
import { VEHICLE_CLASSES, type VehicleClass } from '../social/contracts'
import { matches } from '../social/maths'

/** What one says beside a name. Alone they are asked for as a name first: somebody is called Best. */
/** One's own track first, then the one last driven on, and there the quickest first, as a leaderboard has them: a coach who looked for who holds the record at home was given three other tracks. */
const byTrack = (l: readonly LapPost[], home?: string): LapPost[] => { const at = [...new Set([...(home ? [home] : []), ...l.map((p) => p.track.id)])]; return [...l].sort((p, q) => at.indexOf(p.track.id) - at.indexOf(q.track.id) || p.lapTimeS - q.lapTimeS) }
const NOISE = /^(the|of|at|by|laps?|tracks?|records?|best|quickest|fastest)$/i, MOST = 40, EACH = 12, SOME = 3
export interface Asked { vehicleClass?: VehicleClass; words: string[]; /** Nothing but a class, or "the record". */ bare: boolean }
/** "Senior record at Kestrel": the class, and the words that name somebody or a place. */
export function askedOf(q: string): Asked {
  const all = q.trim().split(/\s+/).filter(Boolean), vehicleClass = VEHICLE_CLASSES.find((c) => all.some((w) => w.toLowerCase() === c.toLowerCase())), rest = all.filter((w) => w.toLowerCase() !== vehicleClass?.toLowerCase()), words = rest.filter((w) => !NOISE.test(w))
  return { ...(vehicleClass ? { vehicleClass } : {}), words: words.length || vehicleClass ? words : rest, bare: !words.length }
}
export const says = (p: LapPost, { words, vehicleClass }: Asked): boolean => (!vehicleClass || p.vehicleClass === vehicleClass) && words.every((w) => matches(`${p.author.name} ${p.author.handle} ${p.track.name}`, w) > 0)

/** Of a track its leaderboard, quickest first; of a driver their laps; of both, that driver's there. `home`: where "the record" alone is meant. Rejects where it could not be asked. */
export async function lapsFor(q: string, home?: string): Promise<LapPost[]> {
  const { vehicleClass, words, bare } = askedOf(q), of = vehicleClass ? { vehicleClass } : {}
  const board = async (id: string, who: readonly string[]): Promise<LapPost[]> => (await boardNear(id, of, who.length ? { first: 0, q: who.join(' ') } : { first: EACH })).rows.map((r) => r.post).filter((p) => who.every((w) => matches(`${p.author.name} ${p.author.handle}`, w) > 0)).slice(0, EACH)
  const whole = words.length ? await found(words.join(' ')) : null, some = !!whole?.total
  if (bare && !some) return home ? board(home, []) : []
  if (!whole) return []
  // A name of two words is one answer; a driver and a track are two, and each word is asked for by itself.
  const parts = some || words.length < 2 ? [whole] : await Promise.all(words.slice(0, SOME).map((w) => found(w)))
  const tracks = [...new Map(parts.flatMap((f) => f.tracks).map((t) => [t.track.id, t.track])).values()].map((t) => ({ t, rest: words.filter((w) => !matches(`${t.name} ${t.country}`, w)) })).sort((a, b) => a.rest.length - b.rest.length).slice(0, SOME)
  const lists = await Promise.all([...tracks.map(({ t, rest }) => board(t.id, rest)), ...(parts.length > 1 ? [] : whole.drivers.slice(0, SOME)).map(async (d) => byTrack((await api.userLaps(d.user.handle, null, 100)).items.filter((p) => !vehicleClass || p.vehicleClass === vehicleClass), home).slice(0, EACH))])
  const r = await whoReads()
  return [...new Map(lists.flat().filter((p) => !r.muted(p.author.id)).map((p) => [p.id, p])).values()].slice(0, MOST)
}
