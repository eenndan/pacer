// "Where is the time?" on Home (WEB-330): two laps without names run half of the way, and one tap says which of them is quicker at the line.
// The answer comes in the same place: they run it out, by how much, where, and who they were. The whole of it is pages/PuzzlePage.tsx.
import { hundredths } from '../../app/format'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { compareHref } from '../../compare/href'
import { drawDots, toPx, viewOf, type MapAt } from '../../compare/mapDraw'
import { still, useCanvas } from '../../compare/useCanvas'
import { Icon } from '../../kit/Icon'
import { toast } from '../../kit/toast'
import { atFraction, fractionAt } from '../../social/maths'
import { to } from '../../social/routes'
import { lineOf } from '../../social/ui'
import { openSend } from '../send'
import { guess, puzzle } from '../api/puzzle'
import type { Puzzle } from '../types'
import { useLive } from '../use'
import type { OwnProps } from './home'
import './puzzleCard.css'

/** Times as fast as driven; how much of the lap is shown before the guess; how long they stand at the end of it, s. */
const FAST = 6, SHOWN = 0.5, REST_S = 1.6
type Line = Puzzle['a']

function Race({ p }: { p: Puzzle }) {
  const told = !!p.answer, now = useRef({ s: 0, view: null as MapAt | null }).current
  const half = useMemo(() => (atFraction(p.a.t, SHOWN) + atFraction(p.b.t, SHOWN)) / 2, [p.a, p.b]), end = told ? Math.max(p.a.t.at(-1)!, p.b.t.at(-1)!) : half
  /** Each a little to its own side of the road, or level they would hide each other. */
  const at = (l: Line, s: number, side: number): [number, number] => {
    const f = fractionAt(l.t, Math.max(0, Math.min(s, l.t.at(-1)!))), x = atFraction(l.x, f), y = atFraction(l.y, f), a = Math.max(0, f - 0.006), b = Math.min(1, f + 0.006)
    const u = atFraction(l.x, b) - atFraction(l.x, a), v = atFraction(l.y, b) - atFraction(l.y, a), k = side / (now.view!.k * (Math.hypot(u, v) || 1))
    return [x - v * k, y + u * k]
  }
  const map = useCanvas((ctx, size, ink) => {
    const v = (now.view = viewOf(size, p.a, [0, 1], 32)), n = p.a.x.length
    ctx.beginPath()
    for (let i = 0; i <= n; i++) ctx.lineTo(...toPx(size, v, p.a.x[i % n]!, p.a.y[i % n]!))
    for (const [w, c] of [[22, ink.fg3], [19, ink.sf3]] as const) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke() }
    // The line they are asked about.
    const [x, y] = toPx(size, v, p.a.x[0]!, p.a.y[0]!), [u, w] = toPx(size, v, p.a.x[2]!, p.a.y[2]!), l = Math.hypot(u - x, w - y) || 1, a = (-9 * (w - y)) / l, b = (9 * (u - x)) / l
    ctx.lineWidth = 4
    ctx.strokeStyle = ink.fg
    ctx.beginPath(); ctx.moveTo(x - a, y - b); ctx.lineTo(x + a, y + b); ctx.stroke()
  }, (ctx, size, ink) => {
    if (now.view) drawDots(ctx, size, ink, now.view, [p.a, p.b].map((l, slot) => { const side = slot ? -7 : 7, [x, y] = at(l, now.s, side); return { x, y, slot, tail: [1.5, 1.2, 0.9, 0.6, 0.3, 0].map((d) => at(l, now.s - d, side)) } }), 11)
  }, [p, told])
  useEffect(() => {
    // Told, they go on from where they stood.
    if (still()) { now.s = told ? Math.min(p.a.t.at(-1)!, p.b.t.at(-1)!) : half; return map.over() }
    now.s = told ? half : 0
    let raf = 0, was = 0, rest = 0
    const step = (ms: number) => {
      const d = was ? Math.min(0.05, (ms - was) / 1000) : 0
      was = ms
      if (now.s < end) { now.s = Math.min(end, now.s + d * FAST); map.over() } else if ((rest += d) > REST_S) { rest = 0; now.s = 0 }
      raf = requestAnimationFrame(step)
    }
    const io = new IntersectionObserver((all) => { cancelAnimationFrame(raf); was = 0; if (all.at(-1)!.isIntersecting) raf = requestAnimationFrame(step) }, { threshold: 0.4 })
    io.observe(map.moving.current!)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [p.id, told])
  return <><canvas ref={map.still} role="img" aria-label={told ? 'Two laps, started together' : 'Half of two laps, started together'} /><canvas ref={map.moving} aria-hidden="true" /></>
}

function Told({ p, leave }: { p: Puzzle; leave?: () => void }) {
  const a = p.answer!, right = p.mine!.quicker === a.quicker, q = a.quicker === 'a' ? 0 : 1, quick = a.laps[q]!, slow = a.laps[1 - q]!, g = p.guesses!, box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => box.current?.focus({ preventScroll: true }), [])   // the button pressed is gone
  return (
    <div class="pzc-told" ref={box} tabIndex={-1} role="status">
      <h3 class={right ? 'right' : ''}><Icon name={right ? 'check' : 'x'} size={20} />{right ? 'Right' : 'Not this time'}: lap {q + 1}, by {(a.totalMs! / 1000).toFixed(3)} s</h3>
      <p>{quick.author.name} beat {slow.author.name}. C{a.corner} gave the most: {hundredths(a.ms)} s.</p>
      {g.of ? <p class="k-meta">{g.quicker} of {g.of} said lap {q + 1}</p> : null}
      <div class="pzc-do"><a class="k-btn primary" href={`${compareHref(slow.id, quick.id)}?p=c${a.corner}`} onClick={leave}>See where</a><button type="button" class="k-btn" aria-haspopup="dialog" onClick={(e) => void openSend({ kind: 'compare', a: slow.id, b: quick.id }, e.currentTarget)}><Icon name="paper-plane-tilt" size={20} />Send</button></div>
    </div>
  )
}

export function PuzzleCard(props: OwnProps & { day: number }) {
  const d = useLive(() => puzzle(props.day), [props.day], ['guesses']), p = d.data, [busy, wait] = useState(false)
  useEffect(() => { if (d.error && !p) props.drop?.() }, [d.error])   // no pair today: a hole among the laps says nothing
  const say = (quicker: 'a' | 'b') => { wait(true); guess(p!.id, { quicker }).then(d.set, (e) => toast(lineOf(e), { bad: true })).finally(() => wait(false)) }
  return (
    <article class="fd-card fd-row pzc" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label="Which lap is quicker? Two laps to guess about" aria-busy={!p && !d.error}>
      <div class="fd-row-head"><h2 class="k-head">Today's puzzle: which lap is quicker? <span class="k-chip tag">Sample</span></h2><a href={to.puzzle()} onClick={props.leave}>More</a></div>
      <div class="pzc-map" data-theme="dark">{p ? <Race p={p} /> : null}{p ? <span class="fd-glass">{p.track.name} · {p.vehicleClass}</span> : null}</div>
      <div class="pzc-say">
        {p?.answer ? <Told p={p} leave={props.leave} /> : (
          <>
            <h3>{d.error ?? 'Half the lap is run. Who is quicker at the line?'}</h3>
            {d.error ? null : <div class="pzc-laps">{(['a', 'b'] as const).map((k, i) => <button key={k} type="button" class={i ? 'two' : ''} disabled={!p || busy} onClick={() => say(k)}><b aria-hidden="true">{i + 1}</b>Lap {i + 1}</button>)}</div>}
          </>
        )}
      </div>
    </article>
  )
}
