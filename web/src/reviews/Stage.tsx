// The two laps of a review (WEB-220): the comparison's player over the map and the trace, one cursor for all of them. What moves is painted.
import { stretchLevel } from '../compare/say'
import { useEffect, useMemo, useRef } from 'preact/hooks'
import type { MutableRef } from 'preact/hooks'
import type { ComponentChildren, RefObject } from 'preact'
import { lapLevel, ownLevel } from '../compare/level'
import ComparePlayer, { type Pin } from '../compare/ComparePlayer'
import { chartHands, drawCharts, drawCursor, layoutChart, type ChartLayout, type ChartModel } from '../compare/chartDraw'
import { outsOn } from '../compare/spread'
import { drawDots, drawQuickMap, partAt, viewOf, type MapAt, type MapModel } from '../compare/mapDraw'
import { useCanvas } from '../compare/useCanvas'
import type { CompareEngine, Span } from '../compare/types'
import { atFraction } from '../social/maths'
import type { Laps } from './useLaps'

export interface StageHandle { play: (corner: number) => void; seek: (f: number) => void; at: () => number }
export function Stage(props: { laps: Laps; window: Span; lit: number | null; pins: readonly Pin[]; onPin?: (id: string) => void; onCorner: (n: number) => void; onAt: (f: number) => void; onWindow: (w: Span) => void; handle: RefObject<StageHandle>; /** Map and curves behind a press: for who came to read. */ fold?: boolean; /** Under the films. */ says?: ComponentChildren }) {
  const { laps, window, lit } = props, { answer } = laps, sync = useRef<CompareEngine | null>(null), place = useRef(window[0]), now = useRef(props)
  now.current = props
  // With no video the map is the picture.
  const film = !!laps.a.clip || !!laps.b?.clip, /** One of the two has none: the map drives in its place, as on Compare, and is not drawn a second time below. */ half = film && !!laps.b && !(laps.a.clip && laps.b.clip)
  const part = lit === null ? null : answer.parts.findIndex((p) => p.corner === lit), chosen = part !== null && part >= 0 ? part : null
  const focus = laps.vs ? 1 : 0
  // The map says who is quicker, and at each corner what the lap reviewed loses: it is laid over the other one.
  const order = useMemo(() => (laps.vs ? [{ lap: answer.laps[1]!.lap, slot: 1 }, { lap: answer.laps[0]!.lap, slot: 0 }] : [{ lap: answer.laps[0]!.lap, slot: 0 }]), [answer])
  const parts = useMemo(() => answer.parts.map((p) => ({ ...p, ms: laps.vs ? [p.ms[1]!, p.ms[0]!] : p.ms })), [answer])
  const outs = useMemo(() => (laps.vs ? outsOn(answer, 0, 1) : []), [answer])
  const map: MapModel = { laps: order, focus, parts, mode: laps.vs ? 'quicker' : 'speed', selected: chosen, outs }
  const view = useRef<MapAt | null>(null)
  const m = useCanvas((ctx, size, ink) => { view.current = viewOf(size, order[0]!.lap, [0, 1], film && !half ? 40 : 34); drawQuickMap(ctx, size, ink, map, view.current) },
    (ctx, size, ink) => { if (view.current) drawDots(ctx, size, ink, view.current, order.map(({ lap, slot }) => ({ x: atFraction(lap.x, place.current), y: atFraction(lap.y, place.current), slot })), 9) }, [answer, lit])
  const model = useMemo((): ChartModel => ({ laps: answer.laps.map((l, i) => ({ lap: l.lap, slot: i, name: i ? laps.vs!.author.name : laps.lap.author.name, spans: answer.spans[i], clock: answer.unsteady[i] })).reverse(), focus, window, channels: laps.vs ? ['delta', 'speed'] : ['speed'], corners: answer.corners, lit: chosen === null ? null : answer.parts[chosen]! }), [answer, window, lit])
  const layout = useRef<ChartLayout | null>(null)
  const c = useCanvas((ctx, size, ink) => { layout.current = layoutChart(size, model); drawCharts(ctx, size, ink, model) }, (ctx, _s, ink) => { if (layout.current) drawCursor(ctx, ink, model, layout.current, place.current) }, [model])
  const moved = (f: number) => { place.current = f; m.over(); c.over(); now.current.onAt(f) }
  const chart = useRef<HTMLDivElement>(null)
  useEffect(() => chartHands(chart.current!, { layout: () => layout.current, window: () => now.current.window, cursor: (at, how) => { if (how === 'press') { sync.current?.seek(at); moved(at) } }, zoom: (w) => now.current.onWindow(w as Span) }), [])
  props.handle.current = {
    at: () => place.current,
    seek: (f) => { sync.current?.seek(f); moved(f) },
    play: (n) => {
      const p = answer.parts.find((x) => x.corner === n)
      if (!p) return
      now.current.onCorner(n)
      requestAnimationFrame(() => { sync.current?.seek(Math.max(0, p.from - 0.02)); if (sync.current && !sync.current.playing) sync.current.toggle() })
    },
  }
  const press = (e: MouseEvent) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), hit = view.current && partAt(m.size(), view.current, order[0]!.lap, parts, e.clientX - b.left, e.clientY - b.top, 30)
    if (!hit) return
    const n = parts[hit.part]!.corner
    if (n !== undefined) now.current.onCorner(n)
    sync.current?.seek(hit.at)
    moved(hit.at)
  }
  // The corner that is played: what it comes to by itself stands on the films before they run, as on Compare. By there alone "−0.420" stood over "C2 +0.17".
  const row = laps.vs && (window[0] > 0 || window[1] < 1) && laps.rows.find((r) => r.n === lit && r.apex > window[0] && r.apex < window[1]), gap = row ? { name: `C${row.n}`, d: -row.dMs / 1000 } : undefined
  const drawn = <div class="rs-map" onClick={press}><canvas ref={m.still} role="img" aria-label="The track: who is quicker where, and what the lap loses in each corner" /><canvas ref={m.moving} aria-hidden="true" /></div>
  const data = <div class="rs-data">{film && !half ? drawn : null}<div class="rs-chart" ref={chart}><canvas ref={c.still} role="img" aria-label="Gap and speed along the lap" /><canvas ref={c.moving} aria-hidden="true" /></div></div>
  return (
    <div class={`rs ${film && !half ? 'film' : ''}`}>
      <div class="rs-player"><ComparePlayer a={laps.a.clip || (film && !half) ? laps.a : { ...laps.a, empty: drawn }} b={half && laps.b && !laps.b.clip ? { ...laps.b, empty: drawn } : laps.b} sync={sync as MutableRef<CompareEngine | null>} onPlace={moved} window={window} part={gap} onWindow={props.onWindow} marks={laps.marks} pins={props.pins} onPin={(p) => props.onPin?.(p.id)} focus={0} levelHere={row ? row.levelMs : laps.vs && window ? stretchLevel(laps.answer, window, 0, 1) : undefined} level={(laps.vs?.author.id === laps.lap.author.id ? ownLevel : lapLevel)(laps.lap, laps.vs)} hotkeys /></div>
      {props.says}
      {/* One element in both ways: the canvases are watched from when they come, and made anew they stayed blank. */}
      <details class={`rs-fold ${props.fold ? '' : 'all'}`} open={!props.fold}><summary>Map and curves</summary>{data}</details>
    </div>
  )
}
