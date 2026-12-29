// Where is the time? (WEB-217; community.md §4.9): two laps without names, held to the same place on the track, so that only their speeds and lines
// tell which is quicker. After the guess they race by the clock, with the difference, the cause in figures and who drove them.
import { LANG } from '../kit/lang'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import '../boards/board.css'
import '../boards/puzzle.css'
import { TEXT } from '../kit/textSize'
import { kmh, lapTime, U } from '../app/format'
import { openSend } from '../community/send'
import { dayFrom, guess, puzzle, puzzleDays, today } from '../community/api/puzzle'
import type { Puzzle, PuzzleGuess } from '../community/types'
import { useLive } from '../community/use'
import { type ChartLayout, type ChartModel, WHOLE, chartHands, drawCharts, drawCursor } from '../compare/chartDraw'
import { compareHref } from '../compare/href'
import { clockOf } from '../compare/level'
import { type LineModel, drawLines, lineView, offsetTo } from '../compare/lineDraw'
import { type MapAt, across, drawDots, drawQuickMap, viewOf } from '../compare/mapDraw'
import { brakeLevel, speedLevel } from '../compare/types'
import { still, useCanvas } from '../compare/useCanvas'
import { Avatar } from '../kit/Avatar'
import { Chip, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { atFraction, fractionAt } from '../social/maths'
import { to } from '../social/routes'
import { Failed, Heading, lineOf } from '../social/ui'
import type { PageProps } from './index'

const SPEEDUP = 2

function Stage(props: { p: Puzzle; corner: number | null; pick: (n: number) => void }) {
  const { p } = props, told = !!p.answer, laps = [p.a, p.b] as const, [playing, play] = useState(() => !still())
  const lines = useMemo((): LineModel => ({ laps: laps.map((lap, slot) => ({ lap, slot, offset: slot ? offsetTo(p.b, p.a) : [0, 0] as const })), focus: 0, window: WHOLE }), [p.a, p.b])
  const lit = p.corners.find((c) => c.n === props.corner)
  const chart = useMemo((): ChartModel => ({ laps: laps.map((lap, slot) => ({ lap, slot, name: `Lap ${slot + 1}`, clock: clockOf(lap) })), focus: told ? 1 : 0, window: WHOLE, channels: told ? ['delta', 'speed'] : ['speed'], corners: p.corners, quiet: !told,
    lit: lit ? { from: lit.enter, to: lit.exit } : null }), [p, told, lit])
  // The clock: before the guess the mean of the two, and one place for both; after it, each lap's own.
  const clock = useMemo(() => p.a.t.map((t, i) => (t + p.b.t[i]!) / 2), [p.a, p.b]), end = told ? Math.max(p.a.t.at(-1)!, p.b.t.at(-1)!) : clock.at(-1)!
  const now = useRef({ s: 0, view: null as MapAt | null, layout: null as ChartLayout | null }).current
  const places = (): [number, number] => (told ? [fractionAt(p.a.t, now.s), fractionAt(p.b.t, now.s)] : [fractionAt(clock, now.s), fractionAt(clock, now.s)])
  const map = useCanvas((ctx, size, ink) => {
    now.view = told ? viewOf(size, p.a, WHOLE, 40) : lineView(size, lines)!
    if (told) drawQuickMap(ctx, size, ink, { laps: laps.map((lap, slot) => ({ lap, slot })), focus: 1, parts: p.answer!.parts ?? [], mode: 'quicker', selected: p.answer!.parts?.findIndex((x) => x.corner === props.corner) ?? null }, now.view)
    else drawLines(ctx, size, ink, { ...lines, corner: null }, now.view)
    if (told) return
    ctx.font = `700 ${12 * TEXT}px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const c of p.corners) {
      const [x, y] = labelAt(c, size)
      ctx.fillStyle = c.n === props.corner ? ink.fg : ink.sf3
      ctx.beginPath(); ctx.arc(x, y, 14 * TEXT, 0, 2 * Math.PI); ctx.fill()
      ctx.fillStyle = c.n === props.corner ? ink.bg : ink.fg
      ctx.fillText(`C${c.n}`, x, y + 0.5)
    }
  }, (ctx, size, ink) => {
    if (!now.view) return
    const f = places(), off = lines.laps[1]!.offset
    // Held to one place they would hide each other: each a little to its side of the line.
    const [, , nx, ny] = across(size, now.view, p.a, f[0]), by = told ? 0 : 8 / now.view.k
    drawDots(ctx, size, ink, now.view, laps.map((lap, slot) => { const d = slot ? by : -by; return { slot, x: atFraction(lap.x, f[slot]!) + (slot ? off[0] : 0) + d * nx, y: atFraction(lap.y, f[slot]!) + (slot ? off[1] : 0) - d * ny } }), 8)
  }, [p, told, props.corner])
  /** A corner's name, on the outer side of the line. */
  const labelAt = (c: { apex: number }, size: { w: number; h: number }): [number, number] => {
    const v = now.view!, at = (g: number): [number, number] => [size.w / 2 + v.k * (atFraction(p.a.x, g) - v.cx), size.h / 2 - v.k * (atFraction(p.a.y, g) - v.cy)], [x, y] = at(c.apex), [ax, ay] = at(Math.max(0, c.apex - 0.012)), [bx, by] = at(Math.min(1, c.apex + 0.012))
    const mx = (ax + bx) / 2 - x, my = (ay + by) / 2 - y, l = Math.hypot(mx, my)
    const [ux, uy] = l > 0.3 ? [-mx / l, -my / l] : [-(by - ay) / (Math.hypot(bx - ax, by - ay) || 1), (bx - ax) / (Math.hypot(bx - ax, by - ay) || 1)]
    return [Math.min(size.w - 16, Math.max(16, x + ux * 30)), Math.min(size.h - 16, Math.max(16, y + uy * 30))]
  }
  const chartRef = useRef<HTMLDivElement>(null)
  const graph = useCanvas((ctx, size, ink) => { now.layout = drawCharts(ctx, size, ink, chart) }, (ctx, _size, ink) => { if (now.layout) drawCursor(ctx, ink, chart, now.layout, places()[0]) }, [chart])
  const paint = () => { map.over(); graph.over() }
  useEffect(() => chartHands(chartRef.current!, { layout: () => now.layout, window: () => WHOLE, zoom: () => {},
    cursor: (at, how) => { if (how === 'hover') return; play(false); now.s = atFraction(told ? p.a.t : clock, at); paint() } }), [p, told])
  useEffect(() => { now.s = 0; if (!still()) play(true); paint() }, [p.id, told])
  useEffect(() => {
    if (!playing) return
    let was = 0, id = requestAnimationFrame(function step(t: number) {
      if (was) now.s += ((t - was) / 1000) * SPEEDUP
      was = t
      if (now.s >= end) now.s = 0
      paint()
      id = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, p, told])
  const tap = (e: MouseEvent) => {
    const box = e.currentTarget as HTMLElement, r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    if (!told && now.view) {
      const near = p.corners.map((c) => { const [a, b] = labelAt(c, { w: r.width, h: r.height }); return { n: c.n, d: Math.hypot(a - x, b - y) } }).sort((a, b) => a.d - b.d)[0]
      if (near && near.d < 24) return props.pick(near.n)
    }
    play(!playing)
  }
  return (
    <div class="pz-stage">
      <div class="pz-map" data-theme="dark" onClick={tap}><canvas ref={map.still} role="img" aria-label={told ? 'The track: which lap is quicker in each part' : "Both laps' lines on the track"} /><canvas ref={map.moving} aria-hidden="true" /></div>
      <div class="pz-bar">
        <button type="button" class="k-icon-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={() => play(!playing)}><Icon name={playing ? 'pause' : 'play'} fill /></button>
        <button type="button" class="k-icon-btn" aria-label="From the start" onClick={() => { now.s = 0; paint() }}><Icon name="arrow-counter-clockwise" size={20} /></button>
        <span class="k-meta">{told ? 'Race, by the clock' : 'Both at the same place: compare their speeds'}</span>
      </div>
      <div class={told ? 'pz-chart both' : 'pz-chart'} ref={chartRef}><canvas ref={graph.still} role="img" aria-label={`The speed of both laps along the track${told ? ', and the time between them' : ''}`} /><canvas ref={graph.moving} aria-hidden="true" /></div>
    </div>
  )
}

const ink = (slot: 0 | 1) => ({ '--ink': slot ? 'var(--rival)' : 'var(--me)' })

function Ask(props: { p: Puzzle; g: Partial<PuzzleGuess>; set: (g: Partial<PuzzleGuess>) => void; send: () => void; busy: boolean }) {
  const { p, g, set } = props
  return (
    <div class="pz-side">
      <section role="group" aria-label="Which lap is quicker?">
        <h2>Which lap is quicker?</h2>
        <div class="pz-laps">{(['a', 'b'] as const).map((k, i) => <button key={k} type="button" class={i ? 'pz-lap two' : 'pz-lap'} style={ink(i as 0 | 1)} aria-pressed={g.quicker === k} onClick={() => set({ ...g, quicker: k })}><b aria-hidden="true">{i + 1}</b><i aria-hidden="true" /><span>Lap {i + 1}</span></button>)}</div>
      </section>
      <section role="group" aria-label="Where does it gain most?">
        <h2>Where does it gain most?</h2>
        <div class="pz-corners">{p.corners.map((c) => <Chip key={c.n} on={g.corner === c.n} label={`Corner ${c.n}`} onClick={() => set({ ...g, corner: c.n })}>C{c.n}</Chip>)}</div>
      </section>
      <button type="button" class="k-btn primary big wide" disabled={!g.quicker || !g.corner || props.busy} onClick={props.send}>Show the answer</button>
    </div>
  )
}

function Told(props: { p: Puzzle }) {
  const { p } = props, a = p.answer!, mine = p.mine!, q = a.quicker === 'a' ? 0 : 1, lap = mine.quicker === a.quicker, corner = mine.corner === a.corner, all = lap && (corner || !mine.corner), most = Math.max(...a.gains!.map((g) => Math.abs(g.ms)))
  const [quick, slow] = [a.laps[q]!, a.laps[1 - q]!], [tq, ts] = [a.through![q]!, a.through![1 - q]!], href = `${compareHref(slow.id, quick.id)}?p=c${a.corner}`
  // As Compare: what GPS can tell of two laps with clocks like these (SRV-64).
  const [lq, ls] = q ? [p.b, p.a] : [p.a, p.b], clocks = { unsteady: [clockOf(lq), clockOf(ls)] }, sure = speedLevel(clocks), apex = p.corners.find((c) => c.n === a.corner)?.apex ?? 0
  const brakes = brakeLevel(clocks, atFraction(lq.speed, Math.max(0, apex - (tq.brakeM ?? 0) / lq.lengthM)))
  const line = (name: string, x: string, y: string, better: boolean) => <tr key={name}><th scope="row">{name}</th><td>{better ? <b>{x}</b> : x}</td><td>{y}</td></tr>
  return (
    <div class="pz-side">
      <div class={all ? 'pz-verdict right' : 'pz-verdict'} role="status"><Icon name={all ? 'check' : lap || corner ? 'medal' : 'x'} size={24} /><div><b>{!mine.corner ? `${lap ? 'Right' : 'Not this time'}: lap ${q + 1}` : lap && corner ? 'Both right' : lap ? `Right lap, but it is C${a.corner}` : corner ? 'Right corner, wrong lap' : `Lap ${q + 1}, and C${a.corner}`}</b>{p.guesses!.of ? <p class="k-meta">{mine.corner ? p.guesses!.right : p.guesses!.quicker} of {p.guesses!.of} {mine.corner ? 'got both' : `said lap ${q + 1}`} · <span class="k-tag">Sample drivers</span></p> : null}</div></div>
      <section aria-label="The answer">
        <h2>Lap {q + 1} is {(a.totalMs! / 1000).toFixed(3)} s quicker</h2>
        <ul class="pz-gains">
          {a.gains!.map((g) => <li key={g.n} class={g.n === a.corner ? 'top' : undefined}><span>C{g.n}</span><span class="track" aria-hidden="true"><i style={{ left: g.ms < 0 ? `${50 - (50 * -g.ms) / most}%` : '50%', width: Math.abs(g.ms) < g.level ? 0 : `${(50 * Math.abs(g.ms)) / most}%` }} /></span><span>{Math.abs(g.ms) < g.level ? 'Level' : `${(Math.abs(g.ms) / 1000).toFixed(3)} ${g.ms > 0 ? 'quicker' : 'slower'}`}</span><span class="k-meta">{p.guesses!.byCorner[g.n] ? `${p.guesses!.byCorner[g.n]} said` : ''}</span></li>)}
        </ul>
      </section>
      <section aria-label={`Corner ${a.corner} in figures`}>
        <h2>C{a.corner}</h2>
        <table class="pz-table">
          <thead><tr><th scope="col">{U.speed}</th><th scope="col">Lap {q + 1}</th><th scope="col">Lap {2 - q}</th></tr></thead>
          <tbody>
            {line('Entry', kmh(tq.entry), kmh(ts.entry), tq.entry - ts.entry >= sure)}{line('Slowest', kmh(tq.min), kmh(ts.min), tq.min - ts.min >= sure)}{line('Exit', kmh(tq.exit), kmh(ts.exit), tq.exit - ts.exit >= sure)}
            {tq.brakeM === null || ts.brakeM === null ? null : line('Brakes before the apex', `~${Math.round(tq.brakeM * U.m)} ${U.dist}`, `~${Math.round(ts.brakeM * U.m)} ${U.dist}`, ts.brakeM - tq.brakeM >= brakes)}
          </tbody>
        </table>
      </section>
      <div class="pz-who">{a.laps.map((l, i) => <a key={l.id} href={to.lap(l.id)} style={ink(i as 0 | 1)}><Avatar user={l.author} size={36} /><span><b>{l.author.name}</b><span class="k-meta tnum">Lap {i + 1} · {lapTime(l.lapTimeS)}</span></span></a>)}</div>
      <div class="bd-acts"><a class="k-btn primary" href={href}><Icon name="square-split-horizontal" size={20} />Open in Compare</a><button type="button" class="k-btn" onClick={(e) => void openSend({ kind: 'compare', a: slow.id, b: quick.id }, e.currentTarget)}><Icon name="paper-plane-tilt" size={20} />Send</button></div>
    </div>
  )
}

const DAY = new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short', timeZone: 'UTC' })
export default function PuzzlePage(props: PageProps) {
  const [day] = useState(() => today())   // also after midnight: an answer is not taken away by the next day's question (WEB-331)
  const at = props.args[0] === undefined ? day : Number(props.args[0]), d = useLive(() => puzzle(at), [at], ['guesses']), days = useLive(puzzleDays, [], ['guesses'])
  const [g, set] = useState<Partial<PuzzleGuess>>({}), [busy, wait] = useState(false), p = d.data
  const send = () => { wait(true); guess(p!.id, g as PuzzleGuess).then(d.set, (e) => toast(lineOf(e), { bad: true })).finally(() => wait(false)) }
  return (
    <div class="bd">
      <header class="k-top pz-top"><div><Heading title="Which lap is quicker, and where?" />{p ? <p class="k-meta">{p.track.name} · {p.vehicleClass}</p> : null}</div>
        {days.data && days.data.length > 1 ? <nav class="k-chips" aria-label="Days">{days.data.map((x) => <Chip key={x.day} on={x.day === at} icon={x.done ? 'check' : undefined} href={x.day === day ? to.puzzle() : `${to.puzzle()}/${x.day}`}>{x.day === today() ? 'Today' : DAY.format(dayFrom(x.day))}</Chip>)}</nav> : null}</header>
      {d.error ? <Failed line={d.error} retry={d.retry} /> : !p ? <div class="pz" aria-busy="true" aria-label="Loading the puzzle"><Skeleton ratio="16 / 9" radius={18} /><Skeleton h={260} radius={18} /></div> : (
        <div class="pz">
          <Stage p={p} corner={p.answer ? p.answer.corner : g.corner ?? null} pick={(corner) => set({ ...g, corner })} />
          {p.answer ? <Told p={p} /> : <Ask p={p} g={g} set={set} send={send} busy={busy} />}
        </div>
      )}
    </div>
  )
}
