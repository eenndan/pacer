// Under a comment on a driver's lap that is about a corner (SRV-97.29): one press keeps it as advice, a review of one note, and what comes of it is said as of any other. A coach had said everything for five weeks in
// comments, and the list of what became of it stood empty. A comment is none by itself. The review's id has the comment's in it: nothing else is kept of the two.
import { useState } from 'preact/hooks'
import { beside } from '../community/api/beside'
import { myPeople } from '../community/api/drivers'
import { REVIEWS, removeReview, reviewLap, sendReview } from '../community/api/reviews'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { Comment, LapPost, User } from '../social/contracts'
import type { Corner } from '../social/learn'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { cornerAt } from '../social/CornersLater'
import { namedAll } from './facts'
import { readAsked, readMine } from './mine'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true })
/** What several comments ask in one moment is one question. */
const held = new Map<string, { at: number; is: Promise<unknown> }>()
const once = <T,>(key: string, f: () => Promise<T>): Promise<T> => { const h = held.get(key); if (h && Date.now() - h.at < 300) return h.is as Promise<T>; const is = f(); held.set(key, { at: Date.now(), is }); return is }
/** One looks after them: they are on one's list, had a review of one or asked for one, or call one by name on this lap. */
const theirs = async (post: LapPost, me: User): Promise<boolean> => new RegExp(`@${me.handle}\\b`).test(post.caption) || (await myPeople()).some((u) => u.id === post.author.id) || (await beside(post.author.handle)).some((b) => !b.sample && (b.kind === 'review' ? b.mine : b.kind === 'ask' && !b.mine))

export default function Advice({ post, c, corners, me }: { post: LapPost; c: Comment; corners: readonly Corner[]; me: User }) {
  const own = c.author.id === me.id, mark = `advice-${c.id.slice(-32)}-` /* a key has 64 letters at most */, [busy, hold] = useState(false)
  const got = useLive(async () => {
    const all = (await once(`${me.id} ${own}`, own ? readAsked : readMine)).filter((q) => q.lap.id === post.id), kept = all.flatMap((q) => q.reviews.filter((v) => v.by.id === c.author.id && v.id.includes(mark)).map((v) => ({ q, v })))
    return { kept, open: all.find((q) => q.state === 'open'), may: kept.length > 0 || (own && await once(`${me.id} ${post.id}`, () => theirs(post, me))) }
  }, [post.id, c.id, own], REVIEWS).data
  if (!got?.may) return null
  const spot = c.atM === undefined ? undefined : cornerAt(corners, c.atM / post.trace.lengthM, post.trace.lengthM), named = namedAll(c.text, corners), of = (named.length ? named : spot ? [spot.n] : []).slice(0, 3).filter((n) => !got.kept.some(({ v }) => v.first === n))
  const keep = async (n: number): Promise<void> => {
    // Taken back and pressed again it is another one.
    const k = corners.find((x) => x.n === n)!, d = { key: `${mark}${n}-${Math.floor(Date.now() / 6e4)}`, notes: [{ atM: Math.round(k.apex * post.trace.lengthM), kind: 'try' as const, text: c.text }], first: n, summary: '' }
    const id = got.open ? (await sendReview(got.open.id, d)).id : (await reviewLap(post.id, d)).reviews[0]!.id
    toast(`${post.author.name} has it as advice for C${n}`, { action: { label: 'Undo', run: () => void removeReview(id).catch(oops) } })
  }
  return <div class="cm-adv">{got.kept.map(({ q, v }) => <a key={v.id} href={to.review(q.id)}><Icon name="check" size={16} />Advice for C{v.first}</a>)}
    {own ? of.map((n) => <button key={n} type="button" disabled={busy} title={`Only ${post.author.name} reads it, and you both see what comes of it`} onClick={() => { hold(true); void keep(n).catch(oops).finally(() => hold(false)) }}>Keep as advice for C{n}</button>) : null}</div>
}
