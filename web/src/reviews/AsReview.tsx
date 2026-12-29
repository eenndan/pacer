// Under a comment on somebody's lap that names a corner (SRV-97.26): the same words as a review. A coach said everything for five weeks in comments, which are held against nothing, and the list of what became of it stood empty.
// Offered, and not done: a comment stays one, and is read by all who see the lap; a review by its driver alone.
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import type { Corner } from '../social/learn'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { begin } from './drafts'
import { namedAll } from './facts'
import { readAsked } from './mine'

export default function AsReview({ post, corners, text, done }: { post: LapPost; corners: readonly Corner[]; text: string; done: () => void }) {
  const n = namedAll(text, corners)[0], c = corners.find((x) => x.n === n)
  if (!c) return null
  const go = async (): Promise<void> => {
    // As the page itself finds it: asked for after all, or written already.
    const had = (await readAsked()).filter((q) => q.lap.id === post.id && q.state !== 'closed'), id = (had.find((q) => q.offered) ?? had[0])?.id ?? `lap:${post.id}`
    await begin(id, { kind: 'try', atM: Math.round(c.apex * post.trace.lengthM), corner: c.n, text: text.trim(), said: true })
    done()
    location.hash = to.review(id)
  }
  return <button type="button" class="cm-as" onClick={() => void go().catch((e) => toast(lineOf(e), { bad: true }))}><Icon name="eye" size={18} /><span>Send it as a review: you both see what comes of it in C{c.n}</span><Icon name="caret-right" size={16} /></button>
}
