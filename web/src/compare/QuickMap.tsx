// Who is quicker where (WEB-212): the track in the laps' colours, gliding to whatever window the charts and the videos are on; close up it
// shows the lines themselves. It paints with the cursor and renders for nothing that moves.
import { U } from '../app/format'
import { useEffect, useMemo, useRef } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { atFraction } from '../social/maths'
import { nameIn } from './names'
import { type LineModel, drawLineDots, drawLines, lineView, offsetTo } from './lineDraw'
import { type Dot, type MapAt, type MapMode, type MapModel, drawDots, drawQuickMap, glide, partAt, viewOf, winners } from './mapDraw'
import type { Part } from './types'
import { Later } from '../social/ui'
import { type Studio, inverse, useCursor, useStudio } from './store'
import { useCanvas } from './useCanvas'
import { nameOf, outsOn, runsOf } from './spread'
import './QuickMap.css'

/** Only while a race runs. */
const ladder = () => import('./RaceLadder')

type Mode = MapMode | 'lines'
const MODES = [{ value: 'quicker', label: 'Quicker' }, { value: 'gain', label: 'Gain' }, { value: 'speed', label: 'Speed' }, { value: 'lines', label: 'Lines' }] as const
const TAIL = 7

/** Where lap `i` has it, by name, neighbours in one, as the list calls them: "between C1 and C2, C4, C6 and out of it". Two of the four orange parts had no name on the map, and were hunted for (SRV-104.29). */
function placesOf(parts: readonly Part[], won: readonly (number | null)[], i: number): string {
  const out: string[] = []
  for (let k = 0, end = 0; k < won.length; k = end + 1) {
    end = k
    if (won[k] !== i) continue
    while (won[end + 1] === i) end++
    const ps = parts.slice(k, end + 1)
    out.push(ps.length === parts.length ? 'every part' : ps.length > 1 || ps[0]!.corner ? (ps.length > 1 ? nameOf(ps) : ps[0]!.name) : `between ${ps[0]!.name.replace(' to ', ' and ').replace(/\bline\b/i, 'the line')}`)
  }
  return out.join(', ')
}
/** `race`: nothing else has a button for it, as only one of the two has a film. */
export function QuickMap(props: { st: Studio; race?: boolean }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), window = useStudio(st, (s) => s.window)
  const race = useStudio(st, (s) => s.race), sync = useStudio(st, (s) => s.sync)
  const picked = useStudio(st, (s) => s.shows), pick = (shows: Mode | null) => st.set({ shows }), corner = part !== null && answer ? answer.corners.find((c) => c.part === part) ?? null : null
  // At a corner the lines say more than the colour of its one part.
  const mode: Mode = picked ?? (corner ? 'lines' : 'quicker'), laps = st.laps, tip = useRef<HTMLDivElement>(null)
  const offsets = useMemo(() => laps.map((l, i) => (i ? offsetTo(l, laps[0]!) : ([0, 0] as [number, number]))), [answer, slots])
  const map = useMemo((): MapModel => ({ laps: laps.map((lap, slot) => ({ lap, slot })), focus, parts: answer?.parts ?? [], mode: mode === 'lines' ? 'quicker' : mode, runs: answer && laps.length === 2 ? runsOf(answer, 1) : [], outs: answer && focus ? outsOn(answer, focus) : [], selected: part, window }), [laps[0], answer, focus, mode, part, window, slots])
  const lines = useMemo((): LineModel => ({ laps: laps.map((lap, slot) => ({ lap, slot, offset: offsets[slot]! })), focus, window, corner }), [offsets, focus, window, corner])
  const view = useRef<MapAt | null>(null), stop = useRef(() => {}), first = useRef(true)
  const target = (size: { w: number; h: number }): MapAt | null => (!laps[0] ? null : mode === 'lines' && window[1] - window[0] < 0.6 ? lineView(size, lines) : viewOf(size, laps[0], window, 40))
  const c = useCanvas((ctx, size, ink) => {
    const v = (view.current ??= target(size))
    if (!v || !laps[0]) return
    if (mode === 'lines') drawLines(ctx, size, ink, lines, v)
    else drawQuickMap(ctx, size, ink, map, v)
  }, (ctx, size, ink) => {
    const v = view.current
    if (!v || !laps[0]) return
    const at = laps.map((_, i) => st.placeOf(i))
    if (mode === 'lines') return drawLineDots(ctx, size, ink, lines, v, at)
    const same = st.s.sync === 'place'
    const dots = laps.map((l, i): Dot => {
      const put = (f: number): [number, number] => [atFraction(l.x, f) + offsets[i]![0], atFraction(l.y, f) + offsets[i]![1]], [x, y] = put(at[i]!)
      if (same) return { x, y, slot: i }
      const t = atFraction(l.t, at[i]!), tail = Array.from({ length: TAIL }, (_, k) => put(inverse(l.t, t - ((TAIL - 1 - k) / (TAIL - 1)) * 1.2)))
      return { x, y, slot: i, tail }
    })
    // At one place they would lie on one another: the reference's alone, and the focus lap's a little to its side.
    drawDots(ctx, size, ink, v, same ? [dots[focus] ?? dots[0]!] : [...dots].reverse(), same ? 8 : 11)
  }, [map, lines, mode, race, sync])
  // A new window, or another size: the view glides there.
  const go = (now: boolean): void => {
    const size = c.size(), to = size.w ? target(size) : null
    stop.current()
    if (!to) return
    if (now || !view.current) { view.current = to; c.redraw() } else stop.current = glide(view.current, to, (v) => { view.current = v; c.redraw() })
  }
  useEffect(() => { go(first.current); first.current = false; return () => stop.current() }, [window[0], window[1], mode, laps[0]])
  useEffect(() => { const el = c.still.current!, o = new ResizeObserver(() => { view.current = null; go(true) }); o.observe(el); return () => o.disconnect() }, [mode, window, laps[0]])
  useCursor(st, () => c.over(), [])

  const hit = (e: PointerEvent) => {
    const r = c.still.current!.getBoundingClientRect(), v = view.current
    return v && laps[0] && answer ? partAt(c.size(), v, laps[0], answer.parts, e.clientX - r.left, e.clientY - r.top) : null
  }
  const over = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return
    const h = hit(e), el = tip.current!
    el.hidden = !h
    ;(e.currentTarget as HTMLElement).classList.toggle('hot', !!h)
    if (!h) { st.hoverAt(null); return }
    if (!race) st.point(h.at, 'hover')
    const p = answer!.parts[h.part]!, r = c.still.current!.getBoundingClientRect()
    el.querySelector('b')!.textContent = p.name
    el.querySelector('span')!.textContent = slots.map((x, i) => `${nameIn(slots, x, slots[focus])} ${(p.ms[i]! / 1000).toFixed(3)}`).join('  ·  ')
    el.style.transform = `translate(${Math.min(r.width - el.offsetWidth - 6, Math.max(6, e.clientX - r.left - el.offsetWidth / 2))}px, ${Math.max(6, e.clientY - r.top - el.offsetHeight - 18)}px)`
  }
  const press = useRef<[number, number] | null>(null)
  const me = slots[focus] ? nameIn(slots, slots[focus]!).replace(/^Your/, 'your') : ''
  const won = answer && slots.length > 1 ? winners(answer.parts, map.runs) : [], count = slots.map((_, i) => won.filter((w) => w === i).length), level = won.filter((w) => w === null).length
  return (
    <section class="cs-map" aria-label="Who is quicker where">
      {/* The stage would play at a press: this is the map's own. */}
      <div class="cs-map-box" onPointerDown={(e) => { e.stopPropagation(); press.current = [e.clientX, e.clientY] }} onPointerMove={over} onPointerLeave={() => { tip.current!.hidden = true; st.hoverAt(null) }}
        onPointerUp={(e) => { const p = press.current; press.current = null; if (!p || Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 8) return; const h = hit(e); if (h && h.part !== part) st.select(h.part); else if (part !== null) st.whole() }}>
        <canvas ref={c.still} aria-hidden="true" /><canvas ref={c.moving} aria-hidden="true" />
        <div ref={tip} class="cs-tip" hidden><b /><span class="tnum" /></div>
      </div>
      {race ? <Later load={ladder} with={{ st, below: true }} quiet /> : null}
      <div class="cs-map-foot" onPointerDown={(e) => e.stopPropagation()}>
        <Segmented label="What the map shows" options={MODES} value={mode} onChange={pick} />
        {props.race && slots.length > 1 ? <button type="button" class="k-btn small" aria-pressed={race} onClick={() => st.runRace(!race)}><Icon name={race ? 'x' : 'flag-checkered'} size={18} />{race ? 'End race' : 'Race'}</button> : null}
      </div>
      {slots.length > 1 && answer && mode === 'gain' ? <p class="cs-map-line k-meta"><span>{((me, them) => `Red: ${me === 'You' ? 'you lose' : `${me} loses`} time to ${them.replace(/^You/, 'you')} there. Green: ${me === 'You' ? 'you win' : 'wins'} it.`)(nameIn(slots, slots[focus]!), nameIn(slots, slots[0]!, slots[focus]))}</span></p>
        : slots.length > 1 && answer && mode !== 'lines' ? (
        <p class="cs-map-line k-meta">{count.map((n, i) => (n || (focus && slots.length === 2) ? <span key={i} data-slot={i}><i class="cs-dot" data-slot={i} aria-hidden="true">{i + 1}</i>{focus && slots.length === 2 ? `${me === 'You' ? 'you are' : `${me} is`} ${i ? 'quicker' : 'slower'}: ${placesOf(answer.parts, won, i) || 'nowhere'}` /* the colour is the quicker one's; "where am I slower" had to turn it round */ : `quicker in ${n}`}</span> : null))}<span>{focus && slots.length === 2 && mode === 'quicker' ? 'Grey: too close to tell' : `Too close to tell${slots.length > 2 ? ' who is quickest' : ''} in ${level} of ${answer.parts.length} parts`}</span></p>
      ) : mode === 'lines' ? <p class="cs-map-line k-meta"><span>Bar: braking starts. Ring: slowest. Lines can sit {U.dist === 'ft' ? '3–10 ft' : '1–3 m'} apart by GPS alone.</span></p> : null}
    </section>
  )
}
export default QuickMap
