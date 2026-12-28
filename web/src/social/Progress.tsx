// A driver's progress (WEB-119), track by track and class by class: every shared lap against its date, the best so far as a line that
// steps down, and what differs between the first lap and the best, part by part. Two laps compared, and said to be no more: what a
// driver learned is not told from what the day gave (studio/docs/refused-2026-09.md §10, §38). strive.ts does the counting.

import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import './progress.css'
import { TEXT } from '../kit/textSize'
import { type CanvasSize, THEME } from '../app/canvas'
import { gap, lapTime } from '../app/format'
import { inkOf } from '../app/ink'
import { api } from './api'
import { askCorners } from './askCorners'
import type { ProgressLap, TrackProgress } from './contracts'
import { to } from './routes'
import { More } from './grow'
import OwnProgress from './OwnRecordings'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { hasRecordings } from './hasRecordings'
import { shareALap } from './shareALap'
import { isLevel, lapLevel } from '../compare/level'
import { openSend } from '../community/send'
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

/** The best lap against the first: two real laps, one minus the other. */
function Between(props: { t: TrackProgress; c: Climb; name: string | null }) {
  const { t, c, name } = props
  const got = useAsync(async () => {
    const [a, b, page] = await Promise.all([api.telemetry(c.best.id), api.telemetry(c.first.id), api.track(t.track.id)])
    return { parts: partsFound(await askCorners({ a, b, outline: page.track.outline })), apart: !isLevel(c.gainedMs / 1000, lapLevel({ trace: a }, { trace: b })) }
  }, [c.best.id, c.first.id], 'still')
  const parts = got.data?.parts
  // Two laps that are level, or one in the wet and one in the dry, say nothing of who got quicker; and whose they are is said where they are not one's own.
  const said = got.data?.apart && c.first.conditions === c.best.conditions ? `${name ? `${name} at ` : ''}${t.track.name}: ${(c.gainedMs / 1000).toFixed(3)} s quicker than ${name ? 'the' : 'my'} first lap` : undefined
  const most = Math.max(1, ...(parts ?? []).map((p) => Math.abs(p.ms)))
  const row = (name: string, ms: number, bar: boolean) => (
    <tr key={name}><th scope="row">{name}</th><td class={ms ? ms < 0 ? 'faster' : 'slower' : undefined}>{gap(ms / 1000)}</td>
      <td class="by" aria-hidden="true">{bar ? <i class={ms < 0 ? 'less' : undefined} style={{ width: `${(100 * Math.abs(ms)) / most}%` }} /> : null}</td></tr>
  )
  return (
    <div class="soc-between" aria-busy={!parts && !got.error}>
      <h3>The best lap against the first</h3>
      {got.error ? <Failed line={got.error} retry={got.retry} /> : null}
      {parts ? (
        <>
          <table class="soc-table">
            <thead class="soc-sr"><tr><th scope="col">Part</th><th scope="col">Best minus first, seconds</th><td /></tr></thead>
            <tbody>{parts.length > 1 ? parts.map((p) => row(p.name, p.ms, true)) : null}{row('Lap', -c.gainedMs, false)}</tbody>
          </table>
          <p class="note">One lap against one other: what differs, not why. {c.first.conditions === c.best.conditions ? '' : `The first was in the ${c.first.conditions.toLowerCase()}, the best in the ${c.best.conditions.toLowerCase()}. `}</p>
          <div class="soc-two"><a class="k-btn small" href={to.compare(c.first.id, c.best.id)}>Compare the two laps</a>
            <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={(e) => void openSend({ kind: 'compare', a: c.best.id, b: c.first.id }, e.currentTarget, said)}><Icon name="paper-plane-tilt" size={18} />Send them</button></div>
        </>
      ) : null}
    </div>
  )
}

function OnTrack(props: { t: TrackProgress; name: string | null; asked: boolean }) {
  const here = useRef<HTMLElement>(null)
  // It was pressed for: seen, and read out, at once.
  useLayoutEffect(() => { if (props.asked) { here.current?.focus({ preventScroll: true }); here.current?.scrollIntoView({ block: 'start' }) } }, [])
  const [rows, setRows] = useState(ROWS)   // of the table: as far as it is looked at (WEB-148)
  const { t } = props, { track, vehicleClass, laps } = t, c = climbOf(laps), n = laps.length
  const stat = (k: string, v: string) => <div><dt>{k}</dt><dd class="tnum">{v}</dd></div>
  return (
    <section class="soc-panel soc-progress" ref={here} tabIndex={-1} aria-label={`${track.name}, ${vehicleClass}`}>
      <h2><a href={to.track(track.id, `class=${vehicleClass}`)}>{track.name}</a> <span class="soc-tag">{vehicleClass}</span></h2>
      <dl class="soc-stats">
        <div><dt>Best</dt><dd class="tnum accent"><a href={to.lap(c.best.id)}>{lapTime(c.best.lapTimeS)}</a></dd></div>
        {c.gainedMs ? stat('First lap to best', `${(c.gainedMs / 1000).toFixed(3)} s`) : null}
        {stat('Laps shared', String(n))}
        {c.timed > n ? stat('Laps timed', String(c.timed)) : null}
        {stat('Days', String(c.days))}
      </dl>
      <div class="soc-progress-in">
        {n > 1 ? <Chart laps={laps} c={c} name={track.name} /> : null}
        {c.gainedMs ? <Between t={t} c={c} name={props.name} /> : <p class="note">{n > 1 ? 'The first lap here is still the best.' : 'One lap shared here so far. With a second one, this shows what changed.'}</p>}
      </div>
      <details>
        <summary>{n === 1 ? 'The lap' : `All ${n} laps`}</summary>
        <table class="soc-table">
          <thead><tr><th scope="col">Shared</th><th scope="col">Lap</th><th scope="col">Best then</th><th scope="col">Track</th></tr></thead>
          <tbody>{[...bestThen(laps, c)].slice(0, rows).map(([l, step]) => <tr key={l.id}><th scope="row">{day(l.createdAt)}</th><td><a class="soc-link" href={to.lap(l.id)}>{lapTime(l.lapTimeS)}</a></td><td class={step === l ? 'accent' : undefined}>{lapTime(step.lapTimeS)}</td><td>{l.conditions}</td></tr>)}</tbody>
        </table>
        {rows < n ? <More more={() => setRows(rows + ROWS)} /> : null}
      </details>
    </section>
  )
}

export default function Progress(props: { handle: string; name: string | null }) {
  const p = useAsync(() => api.progress(props.handle), [props.handle]), [all, showAll] = useState(false), [asked] = useState(() => { const k = props.name === null ? chartOf.key : ''; chartOf.key = ''; return k })
  if (p.error) return <Failed line={p.error} retry={p.retry} />
  if (!p.data) return <div class="soc-skel map" aria-busy="true" aria-label="Loading the progress" />
  const mine = props.name === null, none = () => props.name ? <Empty icon="chart-line" title="Nothing to see yet" line={`${props.name} has shared no lap with you.`} />
    : <Empty icon="chart-line" title="Nothing to show yet" line="Two laps at one track, and this shows what changed." action={hasRecordings() ? { label: 'Post a lap', onClick: shareALap } : { label: 'Add your video', onClick: () => dispatchEvent(new Event('pacer:add')) }} />
  if (!p.data.length) return mine ? <OwnProgress alone none={none} /> : none()
  const tracks = p.data.filter((t) => t.laps.length)   // each had one, until its last was taken from the reader (WEB-142)
  // The one that was pressed for, however far down it stands.
  const at = asked ? tracks.findIndex((t) => `${t.track.id} ${t.vehicleClass}` === asked) : -1
  const shown = all || at >= FIRST ? tracks : tracks.slice(0, FIRST), more = tracks.length - shown.length
  return (
    <div class="soc-strive">
      {shown.map((t) => <OnTrack key={`${t.track.id} ${t.vehicleClass}`} t={t} name={props.name} asked={`${t.track.id} ${t.vehicleClass}` === asked} />)}
      {more ? <button type="button" class="k-btn" onClick={() => showAll(true)}>Show {more} more</button> : null}
      {mine ? <OwnProgress alone={false} none={() => null} /> : null}
    </div>
  )
}
