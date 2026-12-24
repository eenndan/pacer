// Two laps side by side as a post (WEB-213): of an analysis somebody published, or two real laps of one class that stand close on the board.
import type { ComponentChildren } from 'preact'
import { useMemo } from 'preact/hooks'
import { lapTime } from '../../app/format'
import { compareHref } from '../../compare/href'
import { Avatar } from '../../kit/Avatar'
import { Icon } from '../../kit/Icon'
import { DeltaPill, LapTime } from '../../kit/marks'
import { Media } from '../../kit/Media'
import { turnOf } from '../../social/Card'
import type { LapPost } from '../../social/contracts'
import { openWith } from '../../social/openLap'
import { to } from '../../social/routes'
import { openSend } from '../actions'
import type { Attach } from '../types'
import { RaceArt } from './RaceArt'

const LEVEL_S = 0.07
const THIRD = ['first', 'middle', 'last']
/** Where most of the gap came from, in words, out of the laps' own thirds; null when the two are level. */
export function mostly(a: LapPost, b: LapPost): string | null {
  const gap = a.lapTimeS - b.lapTimeS
  if (Math.abs(gap) < LEVEL_S) return null
  const [quick, slow] = gap < 0 ? [a, b] : [b, a], by = quick.sectorsS.map((s, i) => slow.sectorsS[i]! - s), k = by.indexOf(Math.max(...by))
  return `${quick.author.name} is ${Math.abs(gap).toFixed(3)} s quicker, ${by[k]! >= Math.abs(gap) ? 'all' : `${by[k]!.toFixed(3)}`} of it in the ${THIRD[k]} third.`
}

/** `a` in the first colour. The tap opens `href`, or the comparison. */
export function PairPicture(props: { a: LapPost; b: LapPost; href?: string; onLike?: () => void; leave?: () => void; tag?: string }) {
  const { a, b } = props, turn = useMemo(() => turnOf(a.trace), [a]), href = props.href ?? compareHref(b.id, a.id)
  const side = (p: LapPost, cls: string) => (
    <a class={`fd-side ${cls}`} href={to.lap(p.id)} onClick={props.leave}><span class="fd-side-who"><Avatar user={p.author} size={22} /><span>{p.mine ? 'You' : p.author.name}</span></span><LapTime s={p.lapTimeS} size="m" /></a>
  )
  return (
    <Media label={`Compare ${a.author.name}, ${lapTime(a.lapTimeS)}, and ${b.author.name}, ${lapTime(b.lapTimeS)}, at ${a.track.name}`} scrim onLike={props.onLike}
      art={<RaceArt a={a.trace} b={b.trace} turn={turn} foot={0.24} label="Both laps, started together" />}
      onOpen={() => { props.leave?.(); openWith(document.activeElement?.closest<HTMLElement>('.k-media') ?? null, href) }}>
      <span class="fd-top"><span class="fd-glass"><Icon name="square-split-horizontal" size={16} />{props.tag ?? 'Comparison'}</span></span>
      <span class="fd-foot pair">
        {side(a, 'me')}
        <DeltaPill s={a.lapTimeS - b.lapTimeS} level={LEVEL_S} class="fd-pair-delta" title={`${a.author.name} against ${b.author.name}`} />
        {side(b, 'rival')}
      </span>
    </Media>
  )
}

export function PairActs(props: { what: Attach; href: string; leave?: () => void; children?: ComponentChildren; label?: string }) {
  return (
    <div class="fd-acts">
      {props.children}
      <button type="button" class="fd-act" aria-label="Send" aria-haspopup="dialog" onClick={(e) => void openSend(props.what, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
      <a class="fd-compare" href={props.href} onClick={props.leave}><Icon name="square-split-horizontal" size={20} />{props.label ?? 'See where'}</a>
    </div>
  )
}

/** Two laps nobody has published together: said as what it is, a comparison to open. */
export function PairCard(props: { a: LapPost; b: LapPost; leave?: () => void; i?: number; n?: number }) {
  const { a, b } = props, href = compareHref(b.id, a.id)
  return (
    <article class="fd-card fd-post" tabIndex={-1} aria-posinset={props.i === undefined ? undefined : props.i + 1} aria-setsize={props.n} aria-label={`${a.author.name} and ${b.author.name} at ${a.track.name}`}>
      <header class="fd-head">
        <a class="fd-who" href={to.track(a.track.id)}>
          <span class="fd-two"><Avatar user={a.author} size={28} /><Avatar user={b.author} size={28} /></span>
          <span class="fd-name"><b>Close at {a.track.name}</b><span class="k-meta">{a.vehicleClass} · {a.conditions === b.conditions ? a.conditions : `${a.conditions} and ${b.conditions}`}</span></span>
        </a>
      </header>
      <div class="fd-media"><PairPicture a={a} b={b} leave={props.leave} /></div>
      <PairActs what={{ kind: 'compare', a: a.id, b: b.id }} href={href} leave={props.leave} />
      <p class="fd-caption open"><span>{mostly(a, b) ?? 'Level: under 0.07 s apart.'}</span></p>
    </article>
  )
}
