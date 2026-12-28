// What stands between the two of a conversation, among their words and in the list (SRV-101). Its own chunk: the words come first.
import { Icon } from '../kit/Icon'
import { named } from '../social/linked'
import type { Between } from './between'
import { stamp } from './when'

/** For useLive: what between.ts reads, which is asked for later. */
export const BETWEEN = ['review-asks', 'reviews', 'duels']
/** In the conversation, at its time. */
export const Beside = ({ x }: { x: Between }) => (
  <li class={`ms-beside ${x.mine ? 'mine' : ''}`}>
    <a href={x.href}><span class="ms-beside-by"><Icon name={x.icon} size={18} /><b>{x.title}</b><Icon name="caret-right" size={16} /></span>
      {x.words ? <span class="ms-beside-w">{named(x.words)}</span> : null}
      <span class="k-meta">{x.waits === 'me' ? <em>Waits for you · </em> : null}<time>{stamp(x.at)}</time></span></a>
  </li>
)
