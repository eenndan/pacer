// The figures' own shapes (WEB-203): a lap time, a lap's standing, a difference.
import type { ComponentChildren } from 'preact'
import { gap, lapTime } from '../app/format'
import './marks.css'

/** 0:35.673 with small thousandths. `size`: xl the hero, l over media, m in lists; none: the text around it. */
export function LapTime(props: { s: number | null | undefined; size?: 'xl' | 'l' | 'm'; class?: string }) {
  const t = lapTime(props.s), cut = t.lastIndexOf('.')
  return <span class={`k-time ${props.size ?? ''} ${props.class ?? ''}`}>{cut < 0 ? t : <>{t.slice(0, cut + 1)}<small>{t.slice(cut + 1)}</small></>}</span>
}

export type Rank = 'record' | 'pb' | 'off'
const RANKS: Record<Rank, string> = { record: 'Record', pb: 'PB', off: 'No gain' }
/** The kerb-cut chip: purple the best of all, green one's own best, yellow neither. `children` instead of its word. */
export function RankChip(props: { rank: Rank; children?: ComponentChildren; class?: string; title?: string }) {
  return <span class={`k-rank ${props.rank} ${props.class ?? ''}`} title={props.title}><span>{props.children ?? RANKS[props.rank]}</span></span>
}

/** A difference in seconds: minus is quicker. Its sign, its arrow and its colour all say so. `level`: under this it is no difference
 *  (0.07 between two people's laps). null: a dash. */
export function DeltaPill(props: { s: number | null | undefined; size?: 's' | 'm' | 'l'; level?: number; /** The figure alone, no ground. */ bare?: boolean; /** The figure in grey where it is level, and not "Level": other words there say so, or a figure beside it. */ keep?: boolean; class?: string; title?: string }) {
  const { s, level = 0.0005 } = props
  const none = s == null || !Number.isFinite(s), even = !none && Math.abs(s) < level
  const tone = none || even ? 'even' : s < 0 ? 'gain' : 'loss'
  return (
    <span class={`k-delta ${tone} ${props.size ?? 'm'} ${props.bare ? 'bare' : ''} ${props.class ?? ''}`} title={props.title ?? (even && props.keep ? 'Too close for GPS to tell' : undefined)}>
      {even && level > 0.001 && !props.keep ? 'Level' : <>{none || even ? null : <i aria-hidden="true">{s < 0 ? '▲' : '▼'}</i>}{even && !props.keep ? '0.000' : gap(s)}</>}
    </span>
  )
}
