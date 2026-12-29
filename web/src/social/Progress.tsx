// A driver's progress (WEB-119, SRV-97.11), track by track and class by class: whether they are quicker than on their first day there and what the last one brought (came.ts), what a coach said and what became
// of it, and each day with its best lap. Behind a press the chart of all laps, and the first day's best against the best part by part. Two laps compared, and said to be no more: what a driver learned is not
// told from what the day gave (studio/docs/refused-2026-09.md §10, §38).

import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import './progress.css'
import { Left } from './Left'
import { TEXT } from '../kit/textSize'
import { type CanvasSize, THEME } from '../app/canvas'
import { gap, lapTime } from '../app/format'
import { inkOf } from '../app/ink'
import { api } from './api'
import { before, type Day, daySaid, heldIn, otherDays, risen, sharedNote, near as same, wayOf, type Way } from './came'
import { lined } from './cameLines'
import { CameSaid } from './CameSaid'
import './came.css'
import { LapTime } from '../kit/marks'
import { askCorners } from './askCorners'
import type { ProgressLap, TrackProgress } from './contracts'
import { to } from './routes'
import { More } from './grow'
import OwnProgress from './OwnRecordings'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { hasRecordings } from './hasRecordings'
import { shareALap } from './shareALap'
import { whoReads } from '../community/reader'
import { openSend } from '../community/send'
import Became from '../reviews/Became'
import { chartOf, type Climb, bestThen, climbOf, partsFound } from './strive'
import { Canvas } from './plot'
import { Failed, day, plural, useAsync } from './ui'

const FIRST = 4, ROWS = 40, L = 66 * TEXT, R = 12, T = 14 * TEXT, B = 26 * TEXT

/** Where each lap is on a canvas this big: the slowest at the top. */
function places(laps: readonly ProgressLap[], { w, h }: Pick<CanvasSize, 'w' | 'h'>) {
  const s = laps.map((l) => l.lapTimeS), lo = Math.min(...s), hi = Math.max(...s), from = laps[0]!.createdAt, till = laps[laps.length - 1]!.createdAt
  return {
    X: (at: number) => (till > from ? L + ((at - from) / (till - from)) * (w - L - R) : (L + w - R) / 2),
    Y: (t: number) => (hi > lo ? T + ((hi - t) / (hi - lo)) * (h - T - B) : (T + h - B) / 2),
  }
}

function draw(ctx: CanvasRenderingContext2D, size: CanvasSize, laps: readonly ProgressLap[], c: Climb, on: ProgressLap | null): void {
  const { w, h } = size, { X, Y } = places(laps, size), last = laps[laps.length - 1]!, ink = inkOf(ctx.canvas), mine = ink.slots[0]!
  ctx.font = THEME.font
  ctx.lineCap = 'butt'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  // The best, the first and the slowest, and nothing where one would be written over another.
  const levels = [c.best]
  for (const l of [c.first, laps.reduce((b, p) => (p.lapTimeS > b.lapTimeS ? p : b))]) if (levels.every((o) => Math.abs(Y(o.lapTimeS) - Y(l.lapTimeS)) >= 15 * TEXT)) levels.push(l)
  for (const l of levels) {
    ctx.strokeStyle = ink.hair2
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(L, Y(l.lapTimeS))
    ctx.lineTo(w - R, Y(l.lapTimeS))
    ctx.stroke()
    ctx.fillStyle = l === c.best ? ink.fg : ink.fg2
    ctx.fillText(lapTime(l.lapTimeS), L - 10, Y(l.lapTimeS))
  }
  ctx.strokeStyle = mine
  ctx.lineWidth = 2
  ctx.beginPath()
  c.steps.forEach((s, i) => { if (i) ctx.lineTo(X(s.createdAt), Y(c.steps[i - 1]!.lapTimeS)); else ctx.moveTo(X(s.createdAt), Y(s.lapTimeS)); ctx.lineTo(X(s.createdAt), Y(s.lapTimeS)) })
  ctx.lineTo(X(last.createdAt), Y(c.best.lapTimeS))
  ctx.stroke()
  const steps = new Set(c.steps)
  // A full dot in the dry, a ring in the damp or wet.
  for (const l of laps) {
    ctx.beginPath()
    ctx.arc(X(l.createdAt), Y(l.lapTimeS), l === on ? 6 : 4.5, 0, Math.PI * 2)
    ctx.fillStyle = ink.bg
    ctx.lineWidth = 5
    ctx.strokeStyle = ink.bg
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = l === on ? ink.fg : steps.has(l) ? mine : ink.fg2
    if (l.conditions === 'Dry') ctx.fillStyle = ctx.strokeStyle
    ctx.fill()
    ctx.stroke()
  }
  ctx.fillStyle = ink.fg2
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = c.days > 1 ? 'left' : 'center'
  ctx.fillText(day(laps[0]!.createdAt), c.days > 1 ? L : (L + w - R) / 2, h - 5)
  ctx.textAlign = 'right'
  if (c.days > 1) ctx.fillText(day(last.createdAt), w - R, h - 5)
}

function Chart(props: { laps: ProgressLap[]; c: Climb; name: string }) {
  const { laps, c } = props, [on, set] = useState<ProgressLap | null>(null), l = on ?? c.best
  const near = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), { X, Y } = places(laps, { w: r.width, h: r.height })
    const off = (p: ProgressLap) => Math.hypot(X(p.createdAt) - (e.clientX - r.left), (Y(p.lapTimeS) - (e.clientY - r.top)) / 2)
    set(laps.reduce((b, p) => (off(p) < off(b) ? p : b)))
  }
  return (
    <div>
      <div class="soc-climb" onPointerMove={near} onPointerDown={near} onPointerLeave={() => set(null)}>
        <Canvas class="soc-chart-c" deps={[laps, on]} draw={(ctx, s) => draw(ctx, s, laps, c, on)}
          label={`Lap times at ${props.name} by date: ${plural(laps.length, 'lap')}, the best ${laps.length > 1 ? `from ${lapTime(c.first.lapTimeS)} to ${lapTime(c.best.lapTimeS)} in ${plural(c.steps.length - 1, 'step')}` : lapTime(c.best.lapTimeS)}. The table below has each.`} />
      </div>
      <p class="note tnum soc-climb-at" aria-hidden="true">{lapTime(l.lapTimeS)} · {day(l.createdAt)} · {l.conditions === 'Dry' ? '●' : '○'} {l.conditions}{l === c.best ? ' · the best' : ''}</p>
    </div>
  )
}

/** The best of the first day against the best, part by part: two real laps, one minus the other. */
function Between(props: { t: TrackProgress; w: Way }) {
  const { t, w: { first: { best: a }, top: { best: b } } } = props, byMs = Math.round((b.lapTimeS - a.lapTimeS) * 1000)
  const got = useAsync(async () => {
    const [now, then, page] = await Promise.all([api.telemetry(b.id), api.telemetry(a.id), api.track(t.track.id)])
    return partsFound(await askCorners({ a: now, b: then, outline: page.track.outline }))
  }, [a.id, b.id], 'still'), parts = got.data
  const most = Math.max(1, ...(parts ?? []).map((p) => Math.abs(p.ms)))
  const row = (name: string, ms: number, bar: boolean) => (
    <tr key={name}><th scope="row">{name}</th><td class={ms ? ms < 0 ? 'faster' : 'slower' : undefined}>{gap(ms / 1000)}</td>
      <td class="by" aria-hidden="true">{bar ? <i class={ms < 0 ? 'less' : undefined} style={{ width: `${(100 * Math.abs(ms)) / most}%` }} /> : null}</td></tr>
  )
  return (
    <div class="soc-between" aria-busy={!parts && !got.error}>
      {got.error ? <Failed line={got.error} retry={got.retry} /> : null}
      {parts ? <>
        <table class="soc-table">
          <thead class="soc-sr"><tr><th scope="col">Part</th><th scope="col">Best minus first day, seconds</th><td /></tr></thead>
          <tbody>{parts.length > 1 ? parts.map((p) => row(p.name, p.ms, true)) : null}{row('Lap', byMs, false)}</tbody>
        </table>
        <p class="note">One lap against one other: what differs, not why.</p>
      </> : null}
    </div>
  )
}
/** What is behind a press is made when it is pressed. */
function Fold(props: { says: string; children: () => ComponentChildren }) {
  const [on, open] = useState(false)
  return <details onToggle={(e) => open(e.currentTarget.open)}><summary>{props.says}</summary>{on ? props.children() : null}</details>
}
const DAYS = 6
/** Each day with its best lap, the newest first, against the best before it in the same weather. */
function Days(props: { t: TrackProgress; w: Way }) {
  const { t, w } = props, dry = w.top.best.conditions, [all, more] = useState(false), rows: { d: Day; was: Day | null; wet: string | null }[] = [...w.days.map((d) => ({ d, was: before(w, d), wet: null })), ...otherDays(t.laps, w).map((d) => ({ d, was: null, wet: d.best.conditions }))].sort((a, b) => b.d.at - a.d.at)
  return <>
    <ol class="cm-days" aria-label="Each day, with its best lap">{rows.slice(0, all ? undefined : DAYS).map(({ d, was, wet }) => <li key={d.best.id}><a href={was ? to.compare(was.best.id, d.best.id) : to.lap(d.best.id)}>
      <span><b>{d.on}</b><small class={was && !same(d.best, was.best) && d.best.lapTimeS < was.best.lapTimeS ? 'gain' : undefined}>{wet ? `${wet}, so not compared with a ${dry.toLowerCase()} day` : was ? daySaid(d, was, false) : w.rained ? `The first day in the ${d.best.conditions.toLowerCase()}` : 'The first day'}</small></span><LapTime s={d.best.lapTimeS} size="m" /><Icon name="caret-right" size={16} /></a></li>)}</ol>
    {rows.length > DAYS && !all ? <button type="button" class="k-btn small" onClick={() => void lined(heldIn(w, w.days.length)).then(() => more(true))}>All {rows.length} days</button> : null}
  </>
}
function OnTrack(props: { t: TrackProgress; name: string | null; handle: string | null; me: string; asked: boolean }) {
  const here = useRef<HTMLElement>(null)
  // It was pressed for: seen, and read out, at once.
  useLayoutEffect(() => { if (props.asked) { here.current?.focus({ preventScroll: true }); here.current?.scrollIntoView({ block: 'start' }) } }, [])
  const [rows, setRows] = useState(ROWS)   // of the table: as far as it is looked at (WEB-148)
  const { t, name } = props, { track, vehicleClass, laps } = t, c = climbOf(laps), n = laps.length, w = useMemo(() => wayOf(laps)!, [laps]), moved = w.first !== w.top, dry = w.top.best.conditions, up = risen(w), read = useAsync(() => lined(heldIn(w)).then(() => true), [w], 'still')   // those further down than the first few are read as they are shown
  // Whose they are is said where they are not one's own; two that are level say nothing of who got quicker.
  const said = up ? `${name ? `${name} at ` : ''}${track.name}: ${(w.first.best.lapTimeS - up.best.lapTimeS).toFixed(3)} s quicker on ${up.on} than on ${w.first.on}` : undefined
  return (
    <section class="soc-panel soc-progress" ref={here} tabIndex={-1} aria-label={`${track.name}, ${vehicleClass}`}>
      <h2><a href={to.track(track.id, `class=${vehicleClass}`)}>{track.name}</a> <span class="soc-tag">{vehicleClass}</span></h2>
      {read.data ? <div><CameSaid way={w} /></div> : <div class="soc-skel" style={{ height: '44px' }} aria-busy="true" />}
      {moved ? <p class="cm-why">Both days were {dry.toLowerCase()}. Whether it was {name ? 'the driver' : 'you'}, the track or the tyres, lap times cannot tell. {sharedNote(w)}</p> : null}
      {props.me ? <Became handle={props.handle} me={props.me} trackId={track.id} vehicleClass={vehicleClass} /> : null}
      {name === null ? <Left t={t} /> : null}
      {read.data ? <Days t={t} w={w} /> : null}
      {moved ? <div class="soc-two"><a class="k-btn small" href={to.compare(w.first.best.id, (up ?? w.top).best.id)}><Icon name="square-split-horizontal" size={18} />{w.first.on} beside {(up ?? w.top).on}</a>
        <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={(e) => void openSend({ kind: 'compare', a: (up ?? w.top).best.id, b: w.first.best.id }, e.currentTarget, said)}><Icon name="paper-plane-tilt" size={18} />Send the two</button></div> : null}
      {moved ? <Fold says="Part by part, the first day against the best">{() => <Between t={t} w={w} />}</Fold> : null}
      {n > 1 ? <Fold says={`All ${n} laps`}>{() => <>
        <Chart laps={laps} c={c} name={track.name} />
        <table class="soc-table">
          <thead><tr><th scope="col">Shared</th><th scope="col">Lap</th><th scope="col">Best then</th><th scope="col">Track</th></tr></thead>
          <tbody>{[...bestThen(laps, c)].slice(0, rows).map(([l, step]) => <tr key={l.id}><th scope="row">{day(l.createdAt)}</th><td><a class="soc-link" href={to.lap(l.id)}>{lapTime(l.lapTimeS)}</a></td><td class={step === l ? 'accent' : undefined}>{lapTime(step.lapTimeS)}</td><td>{l.conditions}</td></tr>)}</tbody>
        </table>
        {rows < n ? <More more={() => setRows(rows + ROWS)} /> : null}
      </>}</Fold> : null}
    </section>
  )
}

export default function Progress(props: { handle: string; name: string | null }) {
  const p = useAsync(async () => { const [all, r] = await Promise.all([api.progress(props.handle), whoReads()]); await lined(all.slice(0, FIRST).flatMap((t) => { const w = wayOf(t.laps); return w ? heldIn(w) : [] })); return { all, me: r.me ? r.id : '' } }, [props.handle]), [all, showAll] = useState(false), [asked] = useState(() => { const k = chartOf.key; chartOf.key = ''; return k })
  if (p.error) return <Failed line={p.error} retry={p.retry} />
  if (!p.data) return <div class="soc-skel map" aria-busy="true" aria-label="Loading the progress" />
  const mine = props.name === null, none = () => props.name ? <Empty icon="chart-line" title="Nothing to see yet" line={`${props.name} has shared no lap with you.`} />
    : <Empty icon="chart-line" title="Nothing to show yet" line="Two laps at one track, and this shows what changed." action={hasRecordings() ? { label: 'Post a lap', onClick: shareALap } : { label: 'Add your video', onClick: () => dispatchEvent(new Event('pacer:add')) }} />
  if (!p.data.all.length) return mine ? <OwnProgress alone none={none} /> : none()
  const there = p.data.all.filter((t) => t.laps.length)   // each had one, until its last was taken from the reader (WEB-142)
  // The one that was pressed for stands first: below others it was pushed out of sight as theirs came.
  const tracks = asked ? [...there].sort((a, b) => +(`${b.track.id} ${b.vehicleClass}` === asked) - +(`${a.track.id} ${a.vehicleClass}` === asked)) : there
  const shown = all ? tracks : tracks.slice(0, FIRST), more = tracks.length - shown.length
  return (
    <div class="soc-strive">
      {shown.map((t) => <OnTrack key={`${t.track.id} ${t.vehicleClass}`} t={t} name={props.name} handle={props.name === null ? null : props.handle} me={p.data!.me} asked={`${t.track.id} ${t.vehicleClass}` === asked} />)}
      {more ? <button type="button" class="k-btn" onClick={() => showAll(true)}>Show {more} more</button> : null}
      {mine ? <OwnProgress alone={false} none={() => null} /> : null}
    </div>
  )
}
