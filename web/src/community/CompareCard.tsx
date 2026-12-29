// What was attached, drawn small (WEB-204): one lap, or two compared: both faces and times, the map in the colour of whoever is quicker in each
// part, the difference, and the corner that says most. "Play" runs both laps on the map; the card itself opens the full comparison.
import { useEffect, useRef, useState } from 'preact/hooks'
import { drawDots, drawQuickMap, toPx, viewOf, winners, type MapAt } from '../compare/mapDraw'
import { nameOf } from '../compare/names'
import { Result } from '../compare/Result'
import { called as two, nameBeside, resultOf } from '../compare/whoQuicker'
import { useCanvas, type Ink } from '../compare/useCanvas'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import type { LapPost } from '../social/contracts'
import { atFraction, fractionAt } from '../social/maths'
import { compareHref, hrefOf } from './attach'
import { leadCard, type Lead } from '../compare/walk'
import { factsOf, keyLine, lossLine, wayLine, type Facts } from './facts'
import { CornerMap, cornerAt } from './CornerMap'
import { Shot } from './Shot'
import { seatsOf, type Attached } from './types'
import './CompareCard.css'

export interface CompareCardProps {
  /** The one corner it is about, where that is no part of what is sent: a review that is asked for (SRV-104.37). */ corner?: number
  of: Attached
  /** The message it is in: its author may have had the two by their films (SRV-62). */
  from?: string
  /** It goes to somebody else: the reader's own lap has their name, for who gets it reads that there and not "You". */
  sent?: boolean
  /** Instead of going to the page. */
  onOpen?: () => void
  /** 'row': beside words, in a message or a list; 'tile': over the whole width, in a feed or a story. */
  look?: 'tile' | 'row'
  class?: string
}
const RATE = 4   // times as fast as it was driven, as kit/TrackArt.tsx runs a lap

/** `slot`: 0 the reference, in its colour and with its number wherever the two are compared. */
const Side = ({ p, slot, other, time = true, sent }: { p: LapPost; other?: LapPost; slot?: number; time?: boolean; sent?: boolean }) => (
  <span class={`cc-side ${slot === undefined ? '' : `s${slot}`}`}>
    <Avatar user={p.author} size={28} />
    <span class="cc-who"><span class="cc-name">{slot === undefined ? null : <i aria-hidden="true">{slot + 1}</i>}<span>{nameBeside(p, other, sent ? p.author.name : nameOf(p))}</span></span>{time ? <LapTime s={p.lapTimeS} size="m" /> : <span class="k-meta">{p.track.name} · {p.vehicleClass}</span>}</span>
  </span>
)

/** The same in a few pixels: no numbers, no cuts. */
function drawSmall(ctx: CanvasRenderingContext2D, size: { w: number; h: number }, ink: Ink, f: Facts, v: MapAt, seat: number): void {
  const l = f.laps[0]!.lap, n = l.x.length - 1, who = winners(f.parts, f.runs), path = (a: number, b: number) => { ctx.beginPath(); for (let i = Math.floor(a * n); i <= Math.ceil(b * n); i++) ctx.lineTo(...toPx(size, v, l.x[i]!, l.y[i]!)); ctx.stroke() }
  ctx.lineWidth = 3.5
  ctx.strokeStyle = ink.fg3
  path(0, 1)
  f.parts.forEach((p, i) => { if (who[i] === null || who[i] === undefined) return; ctx.strokeStyle = ink.slots[who[i] ? 0 : seat]!; path(p.from, p.to) })
}

function PairMap(props: { small: boolean; /** Where a lay on the table (community/types.ts `Stood`). */ seat: number; f: Facts | null; a: LapPost; playing: boolean; onEnd: () => void }) {
  const { f, a, playing, seat } = props, at = useRef<number | null>(null)
  const line = f?.laps[0]?.lap, pad = props.small ? 14 : 30
  const layers = useCanvas((ctx, size, ink) => {
    if (f && line && props.small) drawSmall(ctx, size, ink, f, viewOf(size, line, [0, 1], pad), seat)
    else if (f && line) drawQuickMap(ctx, size, ink, { laps: [{ lap: line, slot: seat }, { lap: f.laps[1]!.lap, slot: 0 }], focus: 0, parts: f.parts, runs: f.runs, mode: 'quicker' }, viewOf(size, line, [0, 1], pad))
  }, (ctx, size, ink) => {
    if (!f || !line || at.current === null) return
    const v = viewOf(size, line, [0, 1], pad), t = at.current
    drawDots(ctx, size, ink, v, f.laps.map(({ lap }, i) => { const k = fractionAt(lap.t, t); return { x: atFraction(line.x, k), y: atFraction(line.y, k), slot: i ? 0 : seat } }), props.small ? 6 : 9)
  }, [f])
  useEffect(() => {
    if (!playing || !f) return
    let raf = 0, t0 = 0
    const end = Math.max(a.lapTimeS, f.b.lapTimeS), step = (ms: number) => {
      t0 ||= ms
      at.current = ((ms - t0) / 1000) * RATE
      if (at.current >= end) { at.current = null; layers.over(); return props.onEnd() }
      layers.over()
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); at.current = null; layers.over() }
  }, [playing, f])
  return <span class="cc-map" data-theme="dark" role="img" aria-label={f ? `The track, each part marked with who is quicker there` : 'The track'}><canvas ref={layers.still} /><canvas ref={layers.moving} /></span>
}

export function CompareCard(props: CompareCardProps) {
  const { of, look = 'tile' } = props, [a, b] = of.gone ? [] : of.ref.kind === 'collection' ? [of.laps[0]] : of.laps, post = of.ref.kind === 'compare' ? props.from : of.ref.kind === 'analysis' || of.ref.kind === 'duel' ? of.ref.id : undefined
  const href = of.ref.kind === 'compare' ? compareHref(of.ref, post) : hrefOf(of.ref), table = of.ref.kind === 'compare' ? of.ref : undefined, more = table?.more?.length ?? 0, seat = table?.seat ?? (of.gone ? undefined : of.seat) ?? 1
  const [f, set] = useState<Facts | null>(null), [failed, fail] = useState(false), [playing, play] = useState(false), box = useRef<HTMLDivElement>(null), /** What Compare puts first. */ lead = useRef<Lead | null>(null)
  // Sent with a place it says that place: "Spread over the lap" stood under a corner that was meant.
  const { atM: at, toM: to } = (of.ref.kind === 'compare' || of.ref.kind === 'lap' ? of.ref.at : undefined) ?? {}, placed = !b && at !== undefined
  // Worked out once it is nearly in view: a long feed asks for no more than what is looked at.
  useEffect(() => {
    set(null)
    fail(false)
    play(false)
    if (!a || !(b || placed)) return
    let on = true
    const io = new IntersectionObserver((all) => {
      if (!all.some((e) => e.isIntersecting)) return
      io.disconnect()
      factsOf(a, b ?? a, post, b && !(!of.gone && of.turned) && of.ref.kind !== 'review' /* its page lays both on the lap that was asked about */ ? 1 : 0).then((x) => { if (on) { lead.current = leadCard(x.answer, x.dS >= 0); set(x) } }).catch(() => { if (on) fail(true) })
    }, { rootMargin: '300px' })
    io.observe(box.current!)
    return () => { on = false; io.disconnect() }
  }, [a?.id, b?.id, placed])
  if (of.gone) return <div class={`cc ${look} gone ${props.class ?? ''}`}><Icon name="link-simple" size={20} /><span class="k-meta">No longer available</span></div>
  const open = (e: MouseEvent) => { if (props.onOpen) { e.preventDefault(); props.onOpen() } }
  if (!a) return <div class={`cc ${look} bare ${props.class ?? ''}`}><a class="cc-open" href={href} onClick={open}><b>{of.title}</b><Icon name="caret-right" size={18} /></a></div>
  // A collection is not its first two laps (SRV-101): those stood there, compared, and its name nowhere.
  if (of.ref.kind === 'collection') return <div class={`cc ${look} set ${props.class ?? ''}`}><div class="cc-media"><Shot post={a} ratio="16:9" /></div><a class="cc-open" href={href} onClick={open}><b>{of.title}</b><span class="k-meta">{of.laps.length < 6 ? `Collection · ${of.laps.length} ${of.laps.length === 1 ? 'lap' : 'laps'}` : 'Collection' /* a message brings six of them at most (server, talk/attach.ts) */}</span></a></div>
  const meant = props.corner !== undefined ? f?.compared.rows.find((r) => r.n === props.corner) : at === undefined ? undefined : cornerAt(f, at, (b ?? a).trace.lengthM, to)
  const called = (p: LapPost) => (props.sent ? p.author.name : nameOf(p)), names = b ? (two(b, a, called, [1, seat + 1]).reverse() as [string, string]) : undefined
  // Three were sent, and the card had two of them and a word on who had won (SRV-101): as many as there are, in their places on the table.
  const all = b && !of.gone && of.more?.length && of.more.length === more && of.ref.kind === 'compare' ? seatsOf(of.ref).flatMap((id) => [a, b, ...of.more!].find((p) => p.id === id) ?? []) : null, title = all && `${all.length} laps at ${a.track.name}`
  const key = meant && f ? lossLine(f, meant, names) : at !== undefined ? (f && b && to !== undefined && wayLine(f, (at + to) / 2 / b.trace.lengthM, names)) || a.track.name : f && !f.level ? keyLine(f, lead.current, names) : null
  return (
    <div ref={box} class={`cc ${look} ${b ? '' : 'one'} ${placed ? 'placed' : ''} ${props.class ?? ''}`}>
      <div class="cc-media" onClick={() => box.current!.querySelector<HTMLElement>('.cc-open')!.click()}>
        {b ? <PairMap small={look === 'row'} seat={seat} f={f} a={a} playing={playing} onEnd={() => play(false)} /> : <>{placed ? <CornerMap post={a} f={f} failed={failed} atM={at!} small={look === 'row'} foot={look === 'tile' ? 0.26 : 0} /> : <Shot post={a} ratio="16:9" />}{look === 'tile' ? <LapTime s={a.lapTimeS} size="l" class="cc-time" /> : null}</>}
        {b ? <button type="button" class="k-icon-btn on-media cc-play" disabled={!f} aria-label={playing ? 'Stop' : 'Play both laps on the map'} onClick={(e) => { e.stopPropagation(); play(!playing) }}><Icon name={playing ? 'pause' : 'play'} fill size={20} /></button> : null}
      </div>
      <a class="cc-open" href={href} onClick={open} aria-label={title ? `${title}: ${all!.map((p) => `${called(p)}, ${p.lapTimeS.toFixed(3)} s`).join('; ')}` : b ? `${resultOf(b, a, { names: two(b, a, called, [1, seat + 1]) }).says}. Compare ${a.author.name} with ${b.author.name} at ${a.track.name}` : `Open the lap: ${of.title}`}>
        {title ? <b class="cc-many">{title}</b> : b ? <Result a={a} b={b} called={called} no={[1, seat + 1]} /> : null}
        <span class={`cc-sides ${all ? 'many' : ''}`}>{all ? all.map((p, i) => <Side key={p.id} p={p} slot={i} sent={props.sent} />) : b ? <><Side p={b} other={a} slot={0} sent={props.sent} /><Side p={a} other={b} slot={seat} sent={props.sent} /></> : <Side p={a} time={look === 'row'} />}</span>
        {all ? null : b || look === 'row' ? <span class="cc-line k-meta">{b ? (failed ? a.track.name : f ? key ?? (f.level ? a.track.name /* the sentence says it */ : f.compared.rest) : ' ') : `${a.track.name} · ${a.vehicleClass}`}{more ? ` · and ${more} more ${more === 1 ? 'lap' : 'laps'}` : null}</span> : null}
      </a>
    </div>
  )
}
