// What stands between the two of a conversation, among their words (SRV-101).
import { useEffect, useState } from 'preact/hooks'
import { resolve } from '../community/attach'
import type { BesideRow } from '../community/types'
import { Icon } from '../kit/Icon'
import { named } from '../social/linked'
import type { Between } from './between'
import { spotAt, spotsOf } from './places'
import { stamp } from './when'

/** For useLive: what community/api/beside.ts reads. */
export const BETWEEN = ['review-asks', 'reviews', 'duels']
/** An answer note by note, each with its corner once those of the lap are known: "you hold it too tight here" was read as said of another one. */
function Notes({ x }: { x: BesideRow }) {
  const [at, set] = useState<(number | undefined)[]>([]), notes = x.notes ?? []
  useEffect(() => { let on = true; if (x.lap && notes.length) void resolve({ kind: 'lap', postId: x.lap }).then(async (l) => { if (l.gone) return; const s = await spotsOf(l.laps); if (on) set(notes.map((n) => spotAt(s, n)?.n)) }).catch(() => {}); return () => { on = false } }, [x.id])
  return <>{x.text ? <span class="ms-beside-w">{named(x.text)}</span> : null}{notes.map((n, i) => <span key={i} class="ms-beside-w">{at[i] ? <b>C{at[i]}: </b> : null}{named(n.text)}</span>)}</>
}
/** At its time. Not said aloud as it comes: these are of long ago, and come after the words. */
export const Beside = ({ x }: { x: Between }) => (
  <li class={`ms-beside ${x.row.mine ? 'mine' : ''}`} aria-live="off">
    <a href={x.href}><span class="ms-beside-by"><Icon name={x.icon} size={18} /><b>{x.title}</b><Icon name="caret-right" size={16} /></span>
      {x.row.notes?.length ? <Notes x={x.row} /> : x.words ? <span class="ms-beside-w">{named(x.words)}</span> : null}
      <span class="k-meta">{x.row.waits === 'me' ? <em>Waits for you · </em> : null}<time>{stamp(x.at)}</time></span></a>
  </li>
)
