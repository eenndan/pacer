// What Explore, a track's page and the head-to-head are made of (WEB-112): counted from the laps there are, so a deleted
// lap leaves nothing behind. Pure, no DOM; check.mjs holds it, and the contract suite counts again by itself. The
// reference for a backend, in a chunk of its own: Home does not carry it.

import { isLevel, lapLevel } from '../compare/level'
import { SAVES_TOLD, VEHICLE_CLASSES, type Comment, type Explore, type LapPost, type Regular, type SharedTrack, type TrackPage, type UserProfile } from './contracts'
import { feedOf, rankLaps, ranked, recordBook } from './maths'

/** Of a list on Explore. */
const SHORT = 6
const RECENT_MS = 30 * 864e5

/** `posts`: those of one track. Only the laps that rank count (WEB-111), as on its leaderboard. */
export function regularsOf(posts: readonly LapPost[]): Regular[] {
  const n = new Map<string, number>()
  for (const p of posts) if (ranked(p)) n.set(p.author.id, (n.get(p.author.id) ?? 0) + 1)
  // rankLaps has them quickest first, and the sort keeps that among equals.
  return rankLaps(posts).map(({ post }) => ({ user: post.author, laps: n.get(post.author.id)!, bestS: post.lapTimeS })).sort((a, b) => b.laps - a.laps)
}

/** The two at every track both have a lap at: once for each class both have driven there, their best laps in it. */
export function sharedTracks(posts: readonly LapPost[], a: string, b: string): SharedTrack[] {
  const tracks = [...new Map(posts.map((p) => [p.track.id, p.track])).values()].sort((p, q) => p.name.localeCompare(q.name))
  return tracks.flatMap((track) => {
    const here = posts.filter((p) => p.track.id === track.id && (p.author.id === a || p.author.id === b))
    const pair = (vehicleClass: SharedTrack['vehicleClass']): SharedTrack[] => {
      const rows = rankLaps(here, vehicleClass ?? undefined).map((r) => r.post), of = (id: string) => rows.find((p) => p.author.id === id)
      const la = of(a), lb = of(b)
      return la && lb ? [{ track, vehicleClass, a: la, b: lb }] : []
    }
    const same = VEHICLE_CLASSES.flatMap(pair)
    return same.length ? same : pair(null)
  })
}

/** `posts`: what the reader may see. `hides`: whom they muted, who is offered nowhere here; a record is a fact and stays. */
export function exploreOf(w: { posts: readonly LapPost[]; comments: readonly Comment[]; now: number; saves: (postId: string) => number; tracks: readonly TrackPage[]; drivers: readonly UserProfile[]; hides: (userId: string) => boolean }): Explore {
  const { posts } = w, since = w.now - RECENT_MS, late = posts.filter((p) => p.createdAt >= since), trackOf = new Map(posts.map((p) => [p.id, p.track.id]))
  const records = recordBook(posts).flatMap(({ track, classes }) => classes.map((c) => ({ track, vehicleClass: c.vehicleClass, lap: c.lap, byS: c.history[0]!.byS })))
    .sort((a, b) => b.lap.createdAt - a.lap.createdAt || (a.lap.id < b.lap.id ? 1 : -1))
  // A driver's best of a class at a track; of two that are level the first, as on a leaderboard: whoever only equals their own record is near none (SRV-87).
  const held = new Set(records.map((r) => r.lap.id)), best = new Map<string, LapPost>(), who = (p: LapPost) => `${p.track.id}|${p.vehicleClass}|${p.author.id}`
  for (const p of posts) if (ranked(p)) { const b = best.get(who(p)); if (!b || p.lapTimeS < b.lapTimeS || (p.lapTimeS === b.lapTimeS && (p.createdAt < b.createdAt || (p.createdAt === b.createdAt && p.id < b.id)))) best.set(who(p), p) }
  // By the distance itself, not as it is rounded to be told: two that are told alike need not be level.
  const top = new Map(records.map((r) => [`${r.track.id}|${r.vehicleClass}`, r.lap.lapTimeS])), off = (p: LapPost) => p.lapTimeS / top.get(`${p.track.id}|${p.vehicleClass}`)!
  const near = feedOf([...best.values()], { sort: 'pace' }).filter((p) => !w.hides(p.author.id) && !held.has(p.id)).sort((a, b) => off(a) - off(b) || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
  const studied = posts.filter((p) => ranked(p) && !w.hides(p.author.id)).map((post) => ({ post, saves: w.saves(post.id) })).filter((x) => x.saves >= SAVES_TOLD)
    .sort((a, b) => b.saves - a.saves || b.post.createdAt - a.post.createdAt || (a.post.id < b.post.id ? 1 : -1))
  const recentAt = (id: string) => late.filter((p) => p.track.id === id).length + w.comments.filter((c) => c.createdAt >= since && trackOf.get(c.postId) === id).length
  const tracks = w.tracks.filter((t) => t.laps).map((page) => ({ page, recent: recentAt(page.track.id) }))
    .sort((a, b) => b.recent - a.recent || b.page.laps - a.page.laps || a.page.track.name.localeCompare(b.page.track.name))
  const drivers = w.drivers.filter((d) => !d.isMe && !d.following && !w.hides(d.user.id) && d.stats.laps).map((profile) => ({ profile, recent: late.filter((p) => p.author.id === profile.user.id).length }))
    .sort((a, b) => b.profile.stats.records - a.profile.stats.records || b.recent - a.recent || (a.profile.user.handle < b.profile.user.handle ? -1 : 1))
  const honour = new Map(posts.map((p) => [p.id, p.honour]))
  return { records: records.slice(0, SHORT).map((r) => { const levelS = honour.get(r.lap.id)?.levelS; return { ...r, ...(levelS ? { levelS } : {}) } }), near: near.slice(0, SHORT), studied: studied.slice(0, SHORT), tracks: tracks.slice(0, SHORT), drivers: drivers.slice(0, SHORT) }
}

// ---- WEB-216: the two of us in one line, and why somebody is worth following ------------------------------

/** One track two drivers share. `byS`: a's best minus b's, seconds; `level`: too near to say who is quicker. */
export interface Apart { track: LapPost['track']; vehicleClass: SharedTrack['vehicleClass']; a: LapPost; b: LapPost; byS: number; level: boolean }
/** Where they are nearest to each other: there is most to learn. In one class if there is one, else nothing is compared. */
export function nearest(shared: readonly SharedTrack[]): Apart | null {
  const by = (t: SharedTrack): number => Math.round((t.a.lapTimeS - t.b.lapTimeS) * 1000) / 1000
  const t = shared.filter((x) => x.vehicleClass).sort((p, q) => Math.abs(by(p)) - Math.abs(by(q)) || p.track.name.localeCompare(q.track.name))[0]
  return t ? { ...t, byS: by(t), level: isLevel(by(t), lapLevel(t.a, t.b)) } : null
}
export interface Suggested { profile: UserProfile; why: string }
/** Whoever is this near is told so, by how much. */
export const NEAR_S = 2
/** Everyone with a lap whom the reader does not follow, each with one reason that is a fact of the laps there are; the most telling first. */
export function suggest(w: { posts: readonly LapPost[]; me: string | null; home: string | null; drivers: readonly UserProfile[]; now: number }): Suggested[] {
  const { posts, me } = w
  return w.drivers.filter((d) => !d.isMe && !d.following && !d.muted && !d.blocked && d.stats.laps).map((profile) => {
    const { user, stats, homeTrack } = profile, near = me ? nearest(sharedTracks(posts, me, user.id)) : null
    const late = posts.filter((p) => p.author.id === user.id && p.createdAt >= w.now - RECENT_MS).length
    const [rank, why] = near && Math.abs(near.byS) < NEAR_S ? [Math.abs(near.byS), near.level ? `Level with you at ${near.track.name}` : `${Math.abs(near.byS).toFixed(2)} s ${near.byS > 0 ? 'ahead of' : 'behind'} you at ${near.track.name}`]
      : stats.records ? [10 - stats.records, `Holds ${stats.records} ${stats.records === 1 ? 'record' : 'records'}`]
      : homeTrack && homeTrack.id === w.home ? [11, `Drives at ${homeTrack.name}, as you do`]
      : late ? [20 - Math.min(9, late), `${late} ${late === 1 ? 'lap' : 'laps'} in 30 days`]
      : [30, homeTrack ? `Drives at ${homeTrack.name}` : `${stats.laps} ${stats.laps === 1 ? 'lap' : 'laps'}`]
    return { profile, why, rank }
  }).sort((a, b) => a.rank - b.rank || (a.profile.user.handle < b.profile.user.handle ? -1 : 1)).map(({ profile, why }) => ({ profile, why }))
}
