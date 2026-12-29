// The pieces of a review that both sides see (WEB-220): what kind a note is, and what was measured where it stands.
import { Icon, type IconName } from '../kit/Icon'
import type { NoteKind } from '../community/types'
import type { CornerRow } from '../social/learn'
import { factsIn } from './facts'
import { short, type Quickest } from './quickest'

export const KINDS: Record<NoteKind, { label: string; icon: IconName }> = { try: { label: 'Try', icon: 'flag-checkered' }, keep: { label: 'Keep', icon: 'check' }, question: { label: 'Question', icon: 'chat-circle-dots' } }
/** Where a note stands: its corner, and the metre where it was put there and not at the apex: that had gone from sight once it was added (SRV-97.7). */
export const placed = (atM: number, c: CornerRow | undefined, lengthM: number): string => (!c ? `${Math.round(atM)} m` : Math.abs(atM - c.apex * lengthM) > 1.5 ? `C${c.n}, ${Math.round(atM)} m` : `C${c.n}`)
export const Kind = (props: { of: NoteKind }) => <span class={`rn-kind ${props.of}`}><Icon name={KINDS[props.of].icon} size={14} />{KINDS[props.of].label}</span>
/** `who`: whose figures they are, against whom. Of that corner alone, and it says so: "C2 Level" stood under a lead of 0.317 s at C2, and four of four coaches stopped there (SRV-97.7). */
export const Facts = (props: { row: CornerRow | undefined; who: string }) => props.row ? <span class="rn-facts"><b>{props.who}, in C{props.row.n} alone</b>{factsIn(props.row).map((f) => <span key={f.text} class={f.tone}>{f.text}</span>)}</span> : null
/** Every corner with its loss as a bar: where the time is. `asked`: the corners the driver asked about. */
export function Losses(props: { rows: readonly CornerRow[]; lit: number | null; asked: readonly number[]; /** Those the writer named to this driver before. */ told?: readonly number[]; /** No other lap: nothing to say of a loss. */ alone?: boolean; all: boolean; onPick: (n: number) => void; /** And against the quickest there (quickest.ts). */ quick?: Quickest | null | undefined; /** Whose the first figure is, where there are two. */ who?: string }) {
  const by = new Map(props.quick?.rows.map((r) => [r.n, r])), of = (r: CornerRow): number => { const q = by.get(r.n); return q && q.dMs >= q.levelMs ? q.dMs : 0 }
  const most = Math.max(100, ...props.rows.map((r) => Math.abs(r.dMs))), rank = (r: CornerRow): number => (props.asked.includes(r.n) ? 2 : props.told?.includes(r.n) ? 1 : 0), order = [...props.rows].sort((a, b) => rank(b) - rank(a) || Math.max(b.dMs, of(b)) - Math.max(a.dMs, of(a))), shown = props.all ? order : order.slice(0, 4)
  return (
    <ol class="rl">
      {shown.map((r) => {
        const level = Math.abs(r.dMs) < r.levelMs, { alone } = props
        return (
          <li key={r.n}>
            <button type="button" class="rl-row" aria-pressed={props.lit === r.n} onClick={() => props.onPick(r.n)}>
              <b>C{r.n}</b>
              <span class="rl-mid">{/* The label in the bar's own row made it shorter: 0.38 s stood there with less of a bar than 0.18 s (SRV-97.26). */}
                {props.asked.includes(r.n) ? <span class="rl-asked">Asked</span> : props.told?.includes(r.n) ? <span class="rl-asked">Named before</span> : null}
                <span class="rl-bar" aria-hidden="true">{alone || level ? null /* a bar beside "Too close" was read as a loss (SRV-97.7) */ : <i class={r.dMs > 0 ? 'loss' : 'gain'} style={{ width: `${Math.max(3, (Math.abs(r.dMs) / most) * 100)}%` }} />}</span>
              </span>
              {alone ? null : <span class={`rl-s ${level ? 'even' : r.dMs > 0 ? 'loss' : 'gain'}`}>{props.quick && props.who ? <small>{props.who}</small> : null}{level ? 'Too close' : `${r.dMs > 0 ? '+' : '−'}${(Math.round(Math.abs(r.dMs) / 10) / 100).toFixed(2)}`}</span>}
              {props.quick === undefined && !alone ? <span class="rl-q" aria-busy="true">…</span> /* "Too close" by itself was read as the answer, and the figure that turned it round came a moment later */ : props.quick && by.has(r.n) ? <span class={`rl-q ${of(r) ? 'loss' : ''}`}><small>{short(props.quick)}</small>{of(r) ? `+${(Math.round(of(r) / 10) / 100).toFixed(2)}` : by.get(r.n)!.dMs <= -by.get(r.n)!.levelMs ? `−${(Math.round(-by.get(r.n)!.dMs / 10) / 100).toFixed(2)}` : 'close'}</span> : null}
              <Icon name="play" size={16} fill class="rl-play" />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
