// The comments under a lap as far as they were looked at (SRV-75). Few of them, and all are there at once, in whatever order; of very many a page of threads comes at a time, in the
// order that is chosen, and the next before the end of what is there comes into sight.
import { useEffect, useRef, useState } from 'preact/hooks'
import { PLACES, threadAt } from '../community/api/places'
import type { Order, CommentPage } from '../community/types'
import { useLive } from '../community/use'
import { standing } from './gone'
import { lineOf } from './ui'

/** What is there already stays as it is. */
const joined = (a: CommentPage, b: CommentPage, next: string | null): CommentPage => { const there = new Set(a.items.map((c) => c.id)); return { items: [...a.items, ...b.items.filter((c) => !there.has(c.id))], total: b.total, next } }
const tops = (t: CommentPage): number => t.items.reduce((n, c) => n + Number(!c.replyTo), 0)

/** `show`: one that has to be there. `ranks`: the order as it is shown; what is in no page yet has no place in it, and goes on top. */
export function useTalk(postId: string, order: Order, show?: string) {
  const ranks = useRef<{ by: Order; at: Map<string, number> }>({ by: 'top', at: new Map() }), [turn, again] = useState(0), [stuck, say] = useState<string | null>(null)
  const now = useRef({ id: '', by: order, asked: 0, shown: null as CommentPage | null, busy: false, turn, asking: order }).current
  now.turn = turn
  /** The page's own order is the order: what it brings goes under what is there, but for what was written since. */
  const rank = (t: CommentPage, since = Infinity) => { for (const c of t.items) if (!c.replyTo && c.createdAt < since && !ranks.current.at.has(c.id)) ranks.current.at.set(c.id, ranks.current.at.size) }
  const live = useLive(async () => {
    now.asking = order
    const same = now.id === postId && now.by === order, far = same && now.shown ? tops(now.shown) : 0, at = Date.now()
    let t = await threadAt(postId, order, null, show)
    while (t.next && tops(t) < far) { const q = await threadAt(postId, order, t.next); t = joined(t, q, q.next) }
    if (t.next || (same && now.shown?.next)) {
      if (!same) ranks.current = { by: order, at: new Map() }
      rank(t, same ? now.asked : Infinity)
    }
    Object.assign(now, { id: postId, by: order, asked: at })
    say(null)
    return t
  }, [postId, turn], PLACES)
  if (live.data) now.shown = live.data
  // Another lap, or its first answer: nothing of the last one is shown. Another order of the same: what is there, until it is.
  const data = live.data ?? (now.id === postId && !live.error ? now.shown : null)
  const put = (f: (was: CommentPage) => CommentPage) => { if (now.shown) live.set(now.shown = f(now.shown)) }
  useEffect(() => { if (data?.next && now.asking !== order) again((n) => n + 1) }, [order, live.data])
  // Pressed on the lap, and in no page that came yet: its thread, on top.
  useEffect(() => {
    if (!show || !data?.next || data.items.some((c) => c.id === show)) return
    threadAt(postId, order, null, show).then((q) => { const c = q.items.find((x) => x.id === show), top = c?.replyTo ?? c?.id; if (c && now.id === postId) put((was) => joined(was, { ...q, items: q.items.filter((x) => x.id === top || x.replyTo === top) }, was.next)) }, () => {})
  }, [show])
  const more = () => {
    const next = live.data?.next
    if (!next || now.busy) return
    now.busy = true
    const { id } = now
    standing(() => threadAt(postId, order, next)).then((q) => { say(null); if (now.id === id && now.turn === turn && now.shown?.next === next) { rank(q); put((was) => joined(was, q, q.next)) } }, (e) => say(lineOf(e))).finally(() => (now.busy = false))
  }
  return { data, error: live.error, retry: live.retry, stuck, more, put, ranks }
}
