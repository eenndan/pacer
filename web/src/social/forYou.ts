// "For you", in Watch and on Explore's wall (SRV-101): the newest, mixed.
import { api } from './api'
import type { FeedPage, LapPost } from './contracts'

/** For you: those with a video first, and not one driver twice running where that can be helped. */
function forYou(page: readonly LapPost[]): LapPost[] {
  const left = [...page].sort((a, b) => Number(b.media?.state === 'ready') - Number(a.media?.state === 'ready')), out: LapPost[] = []
  while (left.length) {
    const last = out[out.length - 1], i = left.findIndex((p) => p.author.id !== last?.author.id && p.track.id !== last?.track.id), j = i >= 0 ? i : left.findIndex((p) => p.author.id !== last?.author.id)
    out.push(...left.splice(Math.max(0, j), 1))
  }
  return out
}
/** For you: a page of the laps with a video and a page of all of them, together; each has its own cursor. */
export const mixed = async (c: string | null): Promise<FeedPage & { /** One of its questions had no answer. */ half?: boolean }> => {
  const [video, all, owed] = c ? (JSON.parse(c) as (string | null)[]) : ['', '']
  const none: FeedPage = { items: [], next: null }, [v, a] = await Promise.all([video == null ? none : api.feed(video || null, { video: true }), all == null ? none : api.feed(all || null)])
  // No film anywhere: the latest are often one track's, and five of it running were enough for all (SRV-101). Between them those nearest their track's record.
  // Without an answer it is owed to the next page: once a film ran in Watch the page was not made anew as the line came back, and it was never asked again (1 in 8, SRV-96's walk).
  let half = false
  const near = c ? (owed ? await api.feed(null, { sort: 'pace' }) : none) : v.items.length ? none : await api.feed(null, { sort: 'pace' }).catch(() => { half = true; return none }), other = near.items.filter((p) => !a.items.some((q) => q.id === p.id))
  if (other.length) return { items: forYou(a.items.flatMap((p, i) => [p, ...other.slice(i, i + 1)]).concat(owed ? other.slice(a.items.length) : [])), next: a.next && JSON.stringify([null, a.next]) }
  return { items: forYou([...v.items, ...a.items.filter((p) => !v.items.some((q) => q.id === p.id))]), next: v.next === null && a.next === null && !half ? null : JSON.stringify([v.next, a.next, ...(half ? ['near'] : [])]), ...(half ? { half } : {}) }
}
