// What Explore, a track's page and the head-to-head are made of (WEB-112): counted from the laps there are, so a deleted
// lap leaves nothing behind. Pure, no DOM; check.mjs holds it, and the contract suite counts again by itself. The
// reference for a backend, in a chunk of its own: Home does not carry it.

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
  const held = new Set(records.map((r) => r.lap.id)), told = new Set<string>()
  // In the order of the record's distance, so the first of a driver's laps of a class at a track is their best there.
  const near = feedOf(posts, { sort: 'pace' }).filter((p) => {
    if (!ranked(p) || w.hides(p.author.id)) return false
    const who = `${p.track.id}|${p.vehicleClass}|${p.author.id}`, first = !told.has(who)
    told.add(who)
    return first && !held.has(p.id)
  })
  const studied = posts.filter((p) => ranked(p) && !w.hides(p.author.id)).map((post) => ({ post, saves: w.saves(post.id) })).filter((x) => x.saves >= SAVES_TOLD)
    .sort((a, b) => b.saves - a.saves || b.post.createdAt - a.post.createdAt || (a.post.id < b.post.id ? 1 : -1))
  const recentAt = (id: string) => late.filter((p) => p.track.id === id).length + w.comments.filter((c) => c.createdAt >= since && trackOf.get(c.postId) === id).length
  const tracks = w.tracks.filter((t) => t.laps).map((page) => ({ page, recent: recentAt(page.track.id) }))
    .sort((a, b) => b.recent - a.recent || b.page.laps - a.page.laps || a.page.track.name.localeCompare(b.page.track.name))
  const drivers = w.drivers.filter((d) => !d.isMe && !d.following && !w.hides(d.user.id) && d.stats.laps).map((profile) => ({ profile, recent: late.filter((p) => p.author.id === profile.user.id).length }))
    .sort((a, b) => b.profile.stats.records - a.profile.stats.records || b.recent - a.recent || (a.profile.user.handle < b.profile.user.handle ? -1 : 1))
  return { records: records.slice(0, SHORT), near: near.slice(0, SHORT), studied: studied.slice(0, SHORT), tracks: tracks.slice(0, SHORT), drivers: drivers.slice(0, SHORT) }
}
