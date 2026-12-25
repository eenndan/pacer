// The pieces of a review that both sides see (WEB-220): what kind a note is, and what was measured where it stands.
import { Icon, type IconName } from '../kit/Icon'
import type { NoteKind } from '../community/types'
import type { CornerRow } from '../social/learn'
import { factsIn } from './facts'

export const KINDS: Record<NoteKind, { label: string; icon: IconName }> = { try: { label: 'Try', icon: 'flag-checkered' }, keep: { label: 'Keep', icon: 'check' }, question: { label: 'Question', icon: 'chat-circle-dots' } }
export const Kind = (props: { of: NoteKind }) => <span class={`rn-kind ${props.of}`}><Icon name={KINDS[props.of].icon} size={14} />{KINDS[props.of].label}</span>
/** `who`: whose figures they are, against whom. */
export const Facts = (props: { row: CornerRow | undefined; who: string }) => props.row ? <span class="rn-facts"><b>{props.who}</b>{factsIn(props.row).map((f) => <span key={f.text} class={f.tone}>{f.tone === 'loss' ? <i aria-hidden="true">▼</i> : f.tone === 'gain' ? <i aria-hidden="true">▲</i> : null}{f.text}</span>)}</span> : null
/** Every corner with its loss as a bar: where the time is. `asked`: the corners the driver asked about. */
export function Losses(props: { rows: readonly CornerRow[]; lit: number | null; asked: readonly number[]; /** No other lap: nothing to say of a loss. */ alone?: boolean; all: boolean; onPick: (n: number) => void }) {
  const most = Math.max(100, ...props.rows.map((r) => Math.abs(r.dMs))), order = [...props.rows].sort((a, b) => Number(props.asked.includes(b.n)) - Number(props.asked.includes(a.n)) || b.dMs - a.dMs), shown = props.all ? order : order.slice(0, 4)
  return (
    <ol class="rl">
      {shown.map((r) => {
        const level = Math.abs(r.dMs) < r.levelMs, { alone } = props
        return (
          <li key={r.n}>
            <button type="button" class="rl-row" aria-pressed={props.lit === r.n} onClick={() => props.onPick(r.n)}>
              <b>C{r.n}</b>
              <span class="rl-bar" aria-hidden="true">{alone ? null : <i class={level ? 'even' : r.dMs > 0 ? 'loss' : 'gain'} style={{ width: `${Math.max(3, (Math.abs(r.dMs) / most) * 100)}%` }} />}</span>
              {props.asked.includes(r.n) ? <span class="rl-asked">Asked</span> : null}
              {alone ? null : <span class={`rl-s ${level ? 'even' : r.dMs > 0 ? 'loss' : 'gain'}`}>{level ? 'Level' : `${r.dMs > 0 ? '+' : '−'}${(Math.round(Math.abs(r.dMs) / 10) / 100).toFixed(2)}`}</span>}
              <Icon name="play" size={16} fill class="rl-play" />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
