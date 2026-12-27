// Activity (WEB-105): likes, comments, followers and records lost, newest first, out of the laps and what was said of them, as a backend would answer.
// In a chunk of its own (WEB-331): nothing Home opens with asks for it.
import { linesOf } from '../compare/apart'
import { placeFor } from '../compare/level'
import type { ActivityItem, Comment, LapPost, User } from './contracts'
import { honoursOf } from './maths'
import type { Followed, Liked, NamedIn } from './reactions'

/** Everything others did about `me`, newest first, on the laps they may see (`posts`). `sample`: who is an invented driver; `quiet`: who is
 *  muted, and is heard on one's own laps alone. One comment is one item: on my lap, or else an answer to me, or else a mention. */
export function itemsOf(me: string, posts: readonly LapPost[], comments: readonly Comment[], likes: readonly Liked[], follows: readonly Followed[], sample: (u: User) => boolean, named: readonly NamedIn[], quiet: (id: string) => boolean): ActivityItem[] {
  const mine = new Map(posts.filter((p) => p.author.id === me).map((p) => [p.id, p])), out: ActivityItem[] = []
  const lap = (p: LapPost) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })
  const add = (kind: ActivityItem['kind'], key: string, who: User, at: number, more: Partial<ActivityItem> = {}) => out.push({ id: `${kind}:${key}`, kind, who, at, sample: sample(who), ...more })
  for (const l of likes) if (mine.has(l.postId) && l.user.id !== me) add('like', `${l.postId}:${l.user.id}`, l.user, l.at, { lap: lap(mine.get(l.postId)!) })
  const seen = new Map(posts.map((p) => [p.id, p])), said = new Map(comments.map((c) => [c.id, c])), told = new Set<string>()
  for (const c of comments) {
    const p = seen.get(c.postId), kind = mine.has(c.postId) ? 'comment' : c.replyTo && said.get(c.replyTo)?.author.id === me ? 'reply' : null
    if (!p || !kind || c.author.id === me || (kind === 'reply' && quiet(c.author.id))) continue
    told.add(c.id)
    add(kind, c.id, c.author, c.createdAt, { lap: lap(p), text: c.text })
  }
  for (const n of named) {
    const p = seen.get(n.postId), c = n.commentId === undefined ? p && { id: p.id, author: p.author, text: p.caption } : said.get(n.commentId)
    if (p && c && c.author.id !== me && !told.has(c.id) && !quiet(c.author.id)) add('mention', c.id, c.author, n.at, { lap: lap(p), text: c.text })
  }
  for (const f of follows) add('follow', f.user.id, f.user, f.at)
  for (const steps of honoursOf(posts).book.values()) {
    steps.forEach((s, i) => {
      const by = steps[i - 1]?.lap
      if (by && s.lap.author.id === me && by.author.id !== me) add('beaten', s.lap.id, by.author, by.createdAt, { lap: lap(mine.get(s.lap.id)!), by: { id: by.id, lapTimeS: by.lapTimeS }, ...placeFor(by, s.lap, linesOf(by, s.lap)) })
    })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}
