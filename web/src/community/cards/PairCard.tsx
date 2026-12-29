// Two laps side by side as a post (WEB-213): of an analysis somebody published, or two real laps of one class that stand close on the board.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { lapTime } from '../../app/format'
import { compareHref } from '../../compare/href'
import { Result } from '../../compare/Result'
import { isLevel, lapLevel } from '../../compare/level'
import { Avatar } from '../../kit/Avatar'
import { Icon } from '../../kit/Icon'
import { LapTime } from '../../kit/marks'
import { Media } from '../../kit/Media'
import type { LapPost } from '../../social/contracts'
import { openWith } from '../../social/openLap'
import { invented } from '../../friends/names'
import { to } from '../../social/routes'
import { openSend } from '../send'
import { leadCard } from '../../compare/walk'
import { factsOf, keyLine } from '../facts'
import type { Attach } from '../types'
import { RaceArt } from './RaceArt'

/** Beside who was quicker (compare/whoQuicker.ts), once it is worked out (facts.ts): the corner that says most. Of two that are level nothing. */
export function useGapWords(a: LapPost, b: LapPost, of?: string): string {
  const gap = a.lapTimeS - b.lapTimeS, [quick, slow] = gap < 0 ? [a, b] : [b, a], [corner, set] = useState<string | null>(null)
  useEffect(() => {
    let on = true
    const t = setTimeout(() => void factsOf(slow, quick, of, quick === a ? 1 : 0 /* laid on the lap that Compare opens as the first */).then((f) => { if (on) set(keyLine(f, leadCard(f.answer, true)) ?? f.compared.rest) }).catch(() => {}), 300)
    return () => { on = false; clearTimeout(t) }
  }, [a.id, b.id, of])
  return isLevel(gap, lapLevel(a, b)) || corner === null ? '' : `${corner}.`
}

/** `a` in the first colour. The tap opens `href`, or the comparison. */
export function PairPicture(props: { a: LapPost; b: LapPost; href?: string; onLike?: () => void; leave?: () => void; tag?: string }) {
  const { a, b } = props, href = props.href ?? compareHref(b.id, a.id)
  const side = (p: LapPost, cls: string) => (
    <a class={`fd-side ${cls}`} href={to.lap(p.id)} onClick={props.leave}><span class="fd-side-who"><Avatar user={p.author} size={22} /><span>{p.mine ? 'You' : p.author.name}</span></span><LapTime s={p.lapTimeS} size="m" /></a>
  )
  return (
    <Media label={`Compare ${a.author.name}, ${lapTime(a.lapTimeS)}, and ${b.author.name}, ${lapTime(b.lapTimeS)}, at ${a.track.name}`} scrim onLike={props.onLike}
      art={<RaceArt a={a.trace} b={b.trace} foot={0.24} label="Both laps, started together" />}
      onOpen={() => { props.leave?.(); openWith(document.activeElement?.closest<HTMLElement>('.k-media') ?? null, href) }}>
      <span class="fd-top"><span class="fd-glass"><Icon name="square-split-horizontal" size={16} />{props.tag ?? 'Comparison'}</span></span>
      <span class="fd-foot pair">
        {side(a, 'me')}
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
      <a class="fd-compare" href={props.href} onClick={props.leave}><Icon name="square-split-horizontal" two size={20} />{props.label ?? 'See where'}</a>
    </div>
  )
}

/** Two laps nobody has published together: said as what it is, a comparison to open. */
export function PairCard(props: { a: LapPost; b: LapPost; leave?: () => void; i?: number; n?: number }) {
  const { a, b } = props, href = compareHref(b.id, a.id), story = useGapWords(a, b)
  return (
    <article class="fd-card fd-post" tabIndex={-1} aria-posinset={props.i === undefined ? undefined : props.i + 1} aria-setsize={props.n} aria-label={`${a.author.name} and ${b.author.name} at ${a.track.name}`}>
      <header class="fd-head">
        <a class="fd-who" href={to.track(a.track.id)}>
          <span class="fd-two"><Avatar user={a.author} size={28} /><Avatar user={b.author} size={28} /></span>
          <span class="fd-name"><b>Close at {a.track.name}</b><span class="k-meta">{a.vehicleClass} · {a.conditions === b.conditions ? a.conditions : `${a.conditions} and ${b.conditions}`}{invented(a) || invented(b) ? ' · Sample' : ''}</span></span>
        </a>
      </header>
      <div class="fd-media"><PairPicture a={a} b={b} leave={props.leave} /></div>
      <Result a={a} b={b} class="an-result" />
      <PairActs what={{ kind: 'compare', a: a.id, b: b.id }} href={href} leave={props.leave} />
      {story ? <p class="fd-caption open"><span>{story}</span></p> : null}
    </article>
  )
}
