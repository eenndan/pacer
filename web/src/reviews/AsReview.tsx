// Under a comment on somebody's lap that names a corner (SRV-97.26): the same words as a review. A coach said everything for five weeks in comments, which are held against nothing, and the list of what became of it stood empty.
// Offered, and not done: a comment stays one, and is read by all who see the lap; a review by its driver alone.
import { useState } from 'preact/hooks'
import { whoReads } from '../community/reader'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import type { Corner } from '../social/learn'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { begin } from './drafts'
import { namedAll } from './facts'
import { readAsked } from './mine'

/** `done`: these words are taken from the field; what was typed meanwhile stays. */
export default function AsReview({ post, corners, text, done }: { post: LapPost; corners: readonly Corner[]; text: string; done: (text: string) => void }) {
  // Of two corners nobody can say which it is of.
  const [busy, hold] = useState(false), named = namedAll(text.replace(/\b([ct])(?=\d)/g, (x) => x.toUpperCase()), corners), c = named.length === 1 ? corners.find((x) => x.n === named[0]) : undefined
  if (!c) return null
  const go = async (): Promise<void> => {
    const { id: me } = await whoReads(), had = (await readAsked()).filter((q) => q.lap.id === post.id && q.state !== 'closed'), mine = had.find((q) => q.reviews.some((v) => v.by.id === me))
    // One a lap: the page of it has the way to put more into it, and the words stay here.
    if (mine) { location.hash = to.review(mine.id); return void toast('You reviewed this lap already. “Change it” takes one more note; your words are still under the lap.', { ms: 8000 }) }
    const id = had[0]?.id ?? `lap:${post.id}`
    await begin(id, { kind: /\?\s*$/.test(text) ? 'question' : 'try', atM: Math.round(c.apex * post.trace.lengthM), corner: c.n, text: text.trim(), said: true })
    done(text)
    location.hash = to.review(id)
  }
  return <button type="button" class="cm-as" disabled={busy} onClick={() => { hold(true); void go().catch((e) => toast(lineOf(e), { bad: true })).finally(() => hold(false)) }}><Icon name="eye" size={18} /><span>Write it as a review: you both see what comes of it in C{c.n}</span><Icon name="caret-right" size={16} /></button>
}
