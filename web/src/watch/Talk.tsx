// The comments of the lap in sight (WEB-214): a sheet over the shrunken video on a phone, a panel beside it elsewhere.
import { useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Sheet } from '../kit/Sheet'
import { api } from '../social/api'
import type { LapPost, User } from '../social/contracts'
import { cornerAt } from '../social/CornersLater'
import type { Corner } from '../social/learn'
import { Later, plural, useAsync } from '../social/ui'
import './Talk.css'

const thread = () => import('../social/Comments')

/** `onSaid`: how many there are is another number now, and it stands on the lap. */
export function Talk(props: { post: LapPost; me: User | null; corners: readonly Corner[]; onSaid: () => void; place: () => number; onGo: (f: number) => void; onHidden: () => void; onClose: () => void }) {
  const { post, corners } = props
  const list = useAsync(() => api.comments(post.id), [post.id]), [pin, setPin] = useState<number | null>(null), say = useRef<HTMLInputElement>(null)
  const here = () => { const f = props.place(); setPin(f); say.current?.focus() }
  const c = pin === null ? null : cornerAt(corners, pin, post.trace.lengthM)
  return (
    <Sheet title={list.data ? plural(list.data.length, 'comment') : 'Comments'} kind="panel" tall={0.62} class="w-talk" onClose={props.onClose}
      end={post.commentsFor ? undefined : <button type="button" class="k-chip" aria-pressed={pin !== null} onClick={() => (pin === null ? here() : setPin(null))}><Icon name="push-pin" size={16} fill={pin !== null} />{pin === null ? 'Pin to this moment' : c ? `Pinned to C${c.n}` : 'Pinned'}</button>}>
      <Later load={thread} with={{ post, me: props.me, onHidden: () => { props.onHidden(); list.retry() }, list: { ...list, set: (l) => { list.set(l); props.onSaid() } }, corners, pin, setPin, say, onGo: props.onGo }} />
    </Sheet>
  )
}
