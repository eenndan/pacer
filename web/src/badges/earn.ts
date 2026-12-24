// Badges (WEB-216; community.md §4.11): what a driver's own laps, notes and comparisons say, worked out each time from what is there. Delete the
// lap and the badge goes with it. No points and no levels; mostly for driving, learning and helping, so a slow driver earns them too. Pure.
import type { IconName } from '../kit/Icon'
import type { Comment, LapPost, LapRef } from '../social/contracts'
import { driven } from '../social/maths'

export interface Badge { kind: string; title: string; /** How it is got, one line. */ how: string; icon: IconName; at?: number; lap?: LapRef; progress?: { n: number; of: number }; /** Earned. */ got: boolean; /** What it was got with. */ with?: string }

const DAY = 864e5
/** Of the place where the browser is. */
const dayOf = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }
const monthOf = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}` }

/** The months with a lap in them. It only counts up: a quiet month costs nothing. */
export const monthsDriven = (laps: readonly LapPost[]): number => new Set(laps.filter(driven).map((p) => monthOf(p.createdAt))).size

/** The longest row of days at one track, in one class, each with a best quicker than all before it; the first of them sets the mark. */
export function running(laps: readonly LapPost[]): { n: number; lap?: LapPost } {
  const groups = new Map<string, LapPost[]>()
  for (const p of [...laps].sort((a, b) => a.createdAt - b.createdAt)) { const k = `${p.track.id}|${p.vehicleClass}`; groups.set(k, [...groups.get(k) ?? [], p]) }
  let most: { n: number; lap?: LapPost } = { n: 0 }
  for (const g of groups.values()) {
    const days = new Map<string, LapPost>()
    for (const p of g) { const k = dayOf(p.createdAt), was = days.get(k); if (!was || p.lapTimeS < was.lapTimeS) days.set(k, p) }
    let best = Infinity, n = 0
    for (const p of days.values()) {
      if (best < Infinity) { n = p.lapTimeS < best ? n + 1 : 0; if (n > most.n) most = { n, lap: p } }
      best = Math.min(best, p.lapTimeS)
    }
  }
  return most
}
/** Whoever was at a track on the most days of the last 90 (two at least; whoever got there first, of equal ones). */
export function regulars(all: readonly LapPost[], now: number): Map<string, { who: string; days: number; name: string }> {
  const at = new Map<string, Map<string, Set<string>>>(), names = new Map<string, string>()
  for (const p of [...all].filter((p) => driven(p) && p.createdAt > now - 90 * DAY).sort((a, b) => a.createdAt - b.createdAt)) {
    const t = at.get(p.track.id) ?? new Map<string, Set<string>>()
    at.set(p.track.id, t)
    names.set(p.track.id, p.track.name)
    t.set(p.author.id, (t.get(p.author.id) ?? new Set()).add(dayOf(p.createdAt)))
  }
  const out = new Map<string, { who: string; days: number; name: string }>()
  for (const [id, t] of at) {
    let top: { who: string; days: number; name: string } | null = null
    for (const [who, d] of t) if (d.size > (top?.days ?? 1)) top = { who, days: d.size, name: names.get(id)! }
    if (top) out.set(id, top)
  }
  return out
}
/** A session whose counted laps, five at least, lie within one hundredth of the best. */
const steady = (p: LapPost): boolean => { const t = p.session?.laps.filter((l) => !l.off).map((l) => l.timeS) ?? []; return t.length >= 5 && t.filter((s) => s <= p.lapTimeS * 1.01).length >= 5 }

export interface About {
  id: string
  /** Every lap the reader may see. */
  posts: readonly LapPost[]
  comments: readonly Comment[]
  now: number
  /** Corners held, and where. */
  held?: { trackName: string; corner: number; lap: LapRef }[]
  comparisons?: { n: number; at?: number }
  helped?: number
  /** One's own alone: a corner tried on somebody's lap and quicker there since. */
  learned?: { corner: number; trackName: string; ms: number; lap: LapRef } | null
}
export function badgesOf(w: About): Badge[] {
  const laps = w.posts.filter((p) => p.author.id === w.id && driven(p)).sort((a, b) => a.createdAt - b.createdAt), out: Badge[] = []
  const add = (kind: string, icon: IconName, title: string, how: string, got: { n: number; of: number; lap?: LapRef; at?: number; with?: string }) => {
    const ok = got.n >= got.of
    out.push({ kind, icon, title, how, got: ok, ...(ok && got.lap ? { lap: got.lap, at: got.lap.createdAt } : {}), ...(ok && got.at ? { at: got.at } : {}), ...(ok && got.with ? { with: got.with } : {}), ...(ok || got.of < 2 ? {} : { progress: { n: got.n, of: got.of } }) })
  }
  const record = laps.filter((p) => p.honour?.kind === 'record' && p.honour.stands).pop(), corner = w.held?.[0], run = running(laps), wet = laps.filter((p) => p.conditions === 'Wet')
  add('record', 'trophy', 'Record holder', 'Hold the record of a class at a track.', { n: record ? 1 : 0, of: 1, lap: record, with: record && `${record.vehicleClass}, ${record.track.name}` })
  add('corner', 'crown', 'Quickest in a corner', 'Be quickest of your class through one corner of a track.', { n: corner ? 1 : 0, of: 1, lap: corner?.lap, with: corner && `C${corner.corner}, ${corner.trackName}` })
  if (w.learned !== undefined) add('learned', 'path', 'Corner learned', 'Mark a corner as tried on somebody’s lap, then be quicker there.', { n: w.learned ? 1 : 0, of: 1, lap: w.learned?.lap, with: w.learned ? `C${w.learned.corner}, ${w.learned.trackName}: ${(w.learned.ms / 1000).toFixed(3)} s` : undefined })
  const regular = [...regulars(w.posts, w.now).values()].find((r) => r.who === w.id)
  add('regular', 'flag-checkered', 'Regular', 'Be at one track on more days than anybody in 90 days.', { n: regular ? 1 : 0, of: 1, with: regular && `${regular.name}, ${regular.days} days` })
  add('running', 'flame', 'On a run', 'Beat your own best on three days running at one track.', { n: Math.min(3, run.n), of: 3, lap: run.lap, with: run.lap?.track.name })
  add('compared', 'square-split-horizontal', 'First comparison', 'Publish a comparison of two laps.', { n: w.comparisons?.n ? 1 : 0, of: 1, at: w.comparisons?.at })
  // Notes at a place of other drivers' laps, or reviews that helped.
  const mine = new Map(w.posts.map((p) => [p.id, p.author.id])), noted = new Set(w.comments.filter((c) => c.author.id === w.id && c.atM !== undefined && mine.get(c.postId) !== w.id).map((c) => mine.get(c.postId)))
  add('helped', 'chat-circle-dots', 'Helping hand', 'Leave a note at a corner on the laps of five drivers.', { n: Math.min(5, Math.max(noted.size, w.helped ?? 0)), of: 5 })
  const even = laps.filter(steady).pop()
  add('steady', 'gauge', 'Clockwork', 'Five laps of a session within 1 % of its best.', { n: even ? 1 : 0, of: 1, lap: even, with: even?.track.name })
  add('rain', 'drop', 'Rain driver', 'Share a lap in the wet.', { n: wet.length ? 1 : 0, of: 1, lap: wet[0], with: wet[0]?.track.name })
  const tracks = [...new Map(laps.map((p) => [p.track.id, p])).values()]
  add('tracks', 'map-trifold', 'Traveller', 'Have a lap at three tracks.', { n: Math.min(3, tracks.length), of: 3, lap: tracks[2], with: plural(tracks.length) })
  return out
}
const plural = (n: number): string => `${n} tracks`
