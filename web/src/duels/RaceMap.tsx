// Two laps racing on one map (WEB-221): both leave the line, or the start of a corner, together. The gap is read where the one behind is now. Nothing here
// draws the page again while it runs: the dots are on a canvas of their own and the figures are written into their places.
import { hundredths } from '../app/format'
import { inWords } from '../kit/inWords'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { drawDots, drawQuickMap, type Dot, viewOf } from '../compare/mapDraw'
import type { Span } from '../compare/types'
import { runsOf } from '../compare/spread'
import { still, useCanvas } from '../compare/useCanvas'
import { isLevel, lapLevel } from '../compare/level'
import { groundOf, initialsOf } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { reducedMotion } from '../kit/theme'
import type { User } from '../social/contracts'
import { atFraction, fractionAt } from '../social/maths'
import { thanSaid } from '../social/quicker'
import type { Face } from './faceOff'
import './duels.css'

function faceOf(u: Pick<User, 'name' | 'avatarSeed'>): HTMLCanvasElement {
  const c = document.createElement('canvas'), x = c.getContext('2d')!
  c.width = c.height = 64
  x.fillStyle = groundOf(u.avatarSeed)
  x.fillRect(0, 0, 64, 64)
  x.fillStyle = '#fff'
  x.font = '800 26px ui-sans-serif, -apple-system, sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(initialsOf(u.name), 32, 34)
  return c
}

export function RaceMap(props: { face: Face; users: readonly [Pick<User, 'name' | 'avatarSeed'>, Pick<User, 'name' | 'avatarSeed'>]; /** A stretch to go round and round in; none: the whole lap. */ window?: Span | null
  part?: number | null; /** What each is called beside the gap. */ names: readonly [string, string]; /** What it comes to once both are through, as the page says it: the first less the second, s. */ end?: { s: number; level?: number; at?: string }; auto?: boolean; bare?: boolean; class?: string }) {
  const { face, window: win } = props, [a, b] = face.answer.laps.map((l) => l.lap) as [Face['laps'][0], Face['laps'][0]], from = win?.[0] ?? 0, to = win?.[1] ?? 1
  const [playing, play] = useState(!!props.auto && !reducedMotion()), [rate, setRate] = useState(1)
  const gap = useRef<HTMLSpanElement>(null), slider = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null)
  const faces = useMemo(() => props.users.map(faceOf) as [HTMLCanvasElement, HTMLCanvasElement], [props.users[0].name, props.users[1].name])
  /** It stands because the lap was over, and not because somebody stopped it: a corner that is chosen then is played. */
  const ended = useRef(false)
  const run = useRef({ s: 0, seen: true }).current, laps = [a, b], runs = useMemo(() => runsOf(face.answer, 1), [face]), near = useMemo(() => lapLevel(...face.laps), [face])
  const at0 = laps.map((l) => atFraction(l.t, from)), whole = Math.max(...laps.map((l, i) => atFraction(l.t, to) - at0[i]!))
  const place = (i: number, s: number): number => Math.min(to, fractionAt(laps[i]!.t, at0[i]! + s))
  // The view stays a little wider than the corner, so that both are seen come and go.
  const wide: Span = win ? [Math.max(0, from - 0.03), Math.min(1, to + 0.03)] : [0, 1]
  const layers = useCanvas((ctx, size, ink) => {
    drawQuickMap(ctx, size, ink, { laps: laps.map((lap, slot) => ({ lap, slot })), focus: 0, parts: face.answer.parts, mode: 'quicker', runs, selected: props.part ?? null }, viewOf(size, a, wide, props.bare ? 24 : 34))
  }, (ctx, size, ink) => {
    const v = viewOf(size, a, wide, props.bare ? 24 : 34)
    const dots = laps.map((l, slot): Dot => {
      const f = place(slot, run.s), tail: [number, number][] = []
      if (!still()) for (let k = 12; k >= 0; k--) { const g = place(slot, Math.max(0, run.s - k * 0.06)); tail.push([atFraction(l.x, g), atFraction(l.y, g)]) }
      return { x: atFraction(l.x, f), y: atFraction(l.y, f), slot, face: faces[slot]!, tail }
    })
    // At the line one lay under the other, and was looked for (SRV-104.21).
    const [p, q] = dots as [Dot, Dot], r = size.w < 420 ? 11 : 14, apart = Math.hypot(q.x - p.x, q.y - p.y)
    if (apart * v.k < 2 * r) {
      // Along the line between them, so that whoever is in front stays there.
      const [dx, dy] = apart * v.k > 0.5 ? [(q.x - p.x) / apart, (q.y - p.y) / apart] : [1, 0], more = r / v.k - apart / 2
      p.x -= dx * more; p.y -= dy * more; q.x += dx * more; q.y += dy * more
    }
    drawDots(ctx, size, ink, v, place(0, run.s) > place(1, run.s) ? dots.reverse() : dots, size.w < 420 ? 11 : 14)
  }, [face, from, to, props.part])
  const show = () => {
    layers.over()
    if (slider.current) { slider.current.value = String(Math.round((1000 * run.s) / whole)); inWords(slider.current, `${Math.min(run.s, whole).toFixed(1)} of ${whole.toFixed(1)} s`) }
    if (!gap.current) return
    const p = Math.min(place(0, run.s), place(1, run.s)), d = atFraction(b.t, p) - at0[1]! - (atFraction(a.t, p) - at0[0]!), ahead = isLevel(d, near) /* as Compare says it: "0.01 s ahead" was read off two dots that lie side by side */ ? null : d > 0 ? 0 : 1
    // No sign beside a name: "You +0.48" was asked whether that is good, beside a lead of 0.693 (SRV-97.6). On the way it is so far; at the end the figure the page has, not a second one.
    const { end } = props, done = run.s >= whole - 0.01, s = done && end ? end.s : -d, close = done && !!end?.at && isLevel(s, end.level), by = close ? null : done && end ? (s ? (s < 0 ? 0 : 1) : null) : ahead
    gap.current.textContent = by === null ? (close ? `Too close for GPS to tell ${end!.at}` : done ? 'The same time' : 'Level so far') : `${props.names[by]} ${done ? (end?.at ? `${hundredths(Math.round(1000 * s))}\u00a0s quicker ${end.at}` : thanSaid(-Math.abs(s), end?.level)) : `${hundredths(Math.round(1000 * d))}\u00a0s ahead so far`}`
    gap.current.className = `du-gap tnum ${by === null ? '' : `s${by}`}`
  }
  const now = useRef(show)
  now.current = show
  useEffect(() => { run.s = reducedMotion() && !win ? whole : 0; now.current(); if (ended.current) { ended.current = false; play(true) } }, [face, from, to])
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { run.seen = !!e?.isIntersecting })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!playing) return
    let id = 0, was = 0
    const step = (t: number) => {
      const dt = was ? Math.min(0.1, (t - was) / 1000) : 0
      was = t
      if (run.seen && !document.hidden) {
        run.s += dt * rate * (win ? 0.6 : 1)
        // A moment at the end, to see who is there.
        if (run.s > whole + (win ? 0.5 : 1.6)) {
          // On a page the whole lap stands at its end, where the result is: it began again under whoever waited for that (SRV-97.7).
          if (!win && !props.bare) { run.s = whole; now.current(); ended.current = true; play(false); return }
          run.s = 0
        }
        now.current()
      }
      id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [playing, rate, face, from, to])
  return (
    <div ref={box} class={`du-race ${props.class ?? ''}`} data-theme="dark">
      <div class="du-race-map"><canvas ref={layers.still} role="img" aria-label={`Both laps on the map, ${props.names[0]} and ${props.names[1]}`} /><canvas ref={layers.moving} aria-hidden="true" />
        <span ref={gap} class="du-gap tnum">Level</span></div>
      {props.bare ? null : (<>
        <p class="k-meta du-race-key">A piece in colour: that one was quicker there{runs.length ? ', though some tell only together' : ''}. Dashed: {props.names[1] === 'You' ? 'you' : props.names[1]}. Thin and grey: too close for GPS to tell.</p>
        <div class="du-race-bar">
          <button type="button" class="k-icon-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && run.s >= whole) run.s = 0; ended.current = false; play(!playing) }}><Icon name={playing ? 'pause' : 'play'} fill /></button>
          <input ref={slider} type="range" min={0} max={1000} defaultValue="0" aria-label="Moment of the lap" onInput={(e) => { ended.current = false; play(false); run.s = (Number(e.currentTarget.value) / 1000) * whole; layers.over(); now.current() }} />
          <button type="button" class="du-rate" aria-label={`Speed ${rate} times`} onClick={() => setRate(rate === 1 ? 2 : rate === 2 ? 4 : 1)}>{rate}×</button>
        </div></>
      )}
    </div>
  )
}
