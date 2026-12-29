// Under a comment on a driver's lap that is about a corner (SRV-97.29): one press keeps it as advice, a review of one note, and what comes of it is said as of any other. A coach had said everything for five weeks in
// comments, and the list of what became of it stood empty. A comment is none by itself. The review's id has the comment's in it and the corner: nothing else is kept of the two. What the driver had
// asked before is answered by it, where it is about that corner or named none (five of five); any other question waits for its own answer.
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { beside } from '../community/api/beside'
import { myPeople } from '../community/api/drivers'
import { REVIEWS, changeReview, removeReview, reviewLap, sendReview } from '../community/api/reviews'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { cornerAt } from '../social/CornersLater'
import type { Comment, LapPost, User } from '../social/contracts'
import type { Corner } from '../social/learn'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { ADVICE, namedAll } from './facts'
import { readAsked } from './mine'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true }), seed = (): string => crypto.randomUUID().slice(0, 8)
/** What several comments ask in one moment is one question. */
const held = new Map<string, { at: number; is: Promise<unknown> }>()
const once = <T,>(key: string, f: () => Promise<T>): Promise<T> => { const h = held.get(key); if (h && Date.now() - h.at < 300) return h.is as Promise<T>; const is = f(); held.set(key, { at: Date.now(), is }); return is }

export default function Advice({ post, c, corners, me }: { post: LapPost; c: Comment; corners: readonly Corner[]; me: User }) {
  const own = c.author.id === me.id, mark = `${ADVICE}${c.id.slice(-32)}-` /* a key has 64 letters at most */, [busy, hold] = useState(false), key = useRef(seed()), went = useRef(false), last = useRef<HTMLAnchorElement>(null), who = own ? post.author : c.author
  const got = useLive(async () => {
    const all = await once(`${me.id} ${who.id}`, () => beside(who.handle)), kept = all.flatMap((b) => { const n = b.kind === 'review' && b.mine === own ? b.id.split(mark)[1] : undefined; return n ? [{ n: parseInt(n), id: b.id, of: b.of, text: b.notes?.[0]?.text }] : [] })
    // One looks after them: they had a review of one or asked for one, are on one's list, or call one by name on this lap.
    return { kept, may: kept.length > 0 || (own && (all.some((b) => !b.sample && (b.kind === 'review' ? b.mine : b.kind === 'ask' && !b.mine)) || new RegExp(`@${me.handle}\\b`).test(post.caption) || (await once(me.id, myPeople)).some((u) => u.id === who.id))) }
  }, [post.id, c.id, own], REVIEWS).data
  // The button is gone with the press: the keyboard goes on from what comes in its place.
  useLayoutEffect(() => { if (went.current && last.current) { went.current = false; last.current.focus({ preventScroll: true }) } })
  if (!got?.may) return null
  const L = post.trace.lengthM, f = c.atM === undefined ? null : c.atM / L, over = f === null || c.toM === undefined ? [] : corners.filter((x) => x.apex >= f && x.apex <= c.toM! / L).map((x) => x.n), named = namedAll(c.text, corners), spot = f === null ? undefined : cornerAt(corners, f, L)?.n
  const of = (named.length ? named : over.length ? over : spot ? [spot] : []).slice(0, 3).filter((n) => !got.kept.some((k) => k.n === n)), noteOf = (n: number) => ({ notes: [{ atM: Math.round(corners.find((x) => x.n === n)!.apex * L), kind: 'try' as const, text: c.text }], first: n, summary: '' })
  const press = (f_: () => Promise<unknown>) => () => { hold(true); held.clear() /* what was asked before the press is old with it */; void f_().catch(oops).finally(() => hold(false)) }
  const keep = async (n: number): Promise<void> => {
    const q = (await readAsked()).find((x) => x.lap.id === post.id && x.state === 'open' && !x.offered && x.at < c.createdAt && (!x.corners.length || x.corners.includes(n))), d = { key: `${mark}${n}-${key.current}`, ...noteOf(n) }, v = q ? await sendReview(q.id, d) : (await reviewLap(post.id, d)).reviews[0]
    key.current = seed()   // until it is there a second press is the same one; taken back, the next is another
    went.current = true
    toast(q ? `It answers ${post.author.name}, as advice for C${n}. You both see what comes of it` : `Only ${post.author.name} reads it as advice for C${n}. You both see what comes of it`, { action: { label: 'Undo', run: () => (held.clear(), void removeReview(v!.id).catch(oops)) } })
  }
  return <div class="cm-adv">{got.kept.map((k) => <>
    <a key={k.id} ref={last} href={to.review(k.of)}><Icon name="check" size={16} />Advice for C{k.n}</a>
    {own && k.text !== undefined && k.text !== c.text && corners.some((x) => x.n === k.n) ? <button type="button" disabled={busy} onClick={press(() => changeReview(k.id, noteOf(k.n)))}>Change it there too</button> : null}</>)}
    {own ? of.map((n) => <button key={n} type="button" disabled={busy} onClick={press(() => keep(n))}>Keep as advice for C{n}</button>) : null}</div>
}
