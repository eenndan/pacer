// "Freeze" in a clip of two laps (WEB-271): both stand at the corner's brake point, apex or exit for a moment, with what was measured there and what is
// drawn on them. The clip's own painter shows all of it (export/duo.ts); here are only the choices and the pen. A chunk of its own.
import { render, type RefObject } from 'preact'
import { useLayoutEffect, useState } from 'preact/hooks'
import type { Stop } from '../compare/ComparePlayer'
import '../compare/ComparePlayer.css'
import { DrawTools, Glass, type Pen } from '../compare/DrawLayer'
import { type Shape, full } from '../compare/drawing'
import type { Duo, Pair } from '../export/duo'
import { cropped } from '../export/vertical'
import { Chip, Segmented } from '../kit/controls'
import type { DuoFilm } from './duoFilm'
import './duoHolds.css'

/** How long each lasts, s, and by its name what is drawn at it: one that is not here is not stopped at. */
export interface Freezes { s: number; at: Record<string, Pair<Shape[]>> }
const LONG = ['1', '2', '3', '5']

export function DuoHolds(props: { stops: readonly Stop[]; is: Freezes; /** `show`: to be stood at now. */ on: (x: Freezes, show?: string) => void; off: boolean; duo: Duo; canvas: RefObject<HTMLCanvasElement>; films: Pair<DuoFilm | null>; names: Pair<string> }) {
  const { stops, is, duo, films, names } = props, [pen, setPen] = useState<Pen>({ tool: 'pen', ink: 'white' }), [at, draw] = useState<string | null>(null), [was, keep] = useState<Pair<Shape[]>>([[], []]), [steps, setSteps] = useState<(0 | 1)[]>([])
  const drawn = at ? is.at[at] : undefined, set = (d: Pair<Shape[]>) => props.on({ ...is, at: { ...is.at, [at!]: d } }, at!)
  const turn = (name: string) => { if (props.off) return; const { [name]: had, ...rest } = is.at; if (had) { if (at === name) draw(null); props.on({ ...is, at: rest }) } else props.on({ ...is, at: { ...is.at, [name]: [[], []] } }, name) }
  const pencil = (name: string) => { if (props.off) return; draw(name); keep(is.at[name]!); setSteps([]); props.on(is, name) }
  // The glass lies on the preview; its strokes, once made, are the painter's.
  useLayoutEffect(() => {
    const c = props.canvas.current
    if (!c || !drawn) return
    const over = document.createElement('div'), lay = () => Object.assign(over.style, { left: `${c.offsetLeft}px`, top: `${c.offsetTop}px`, width: `${c.offsetWidth}px`, height: `${c.offsetHeight}px` }), watch = new ResizeObserver(lay)
    over.className = 'cmp duo-glass'
    over.style.setProperty('--c-me', duo.laps[0].ink)
    over.style.setProperty('--c-rival', duo.laps[1].ink)
    c.parentElement!.append(over)
    watch.observe(c)
    lay()
    const pc = (v: number, of: number) => `${(100 * v) / of}%`, shared = duo.panes.length > 1 && duo.panes[0]!.x === duo.panes[1]!.x && duo.panes[0]!.y === duo.panes[1]!.y
    render(<>{duo.panes.map((p) => {
      const v = films[p.lap]
      // One over the other: a mark is put on the one under it, whose picture both share.
      if (!v || (p.lap && (shared || p.round))) return null
      const { k, x, y } = cropped(v.width, v.height, p.w, p.h, p.crop)
      return <div key={p.lap} class="duo-pane" style={{ left: pc(p.x, duo.w), top: pc(p.y, duo.h), width: pc(p.w, duo.w), height: pc(p.h, duo.h) }}><Glass shapes={[]} pen={full(drawn[p.lap]) ? null : pen} name={names[p.lap]} box={{ x: x / p.w, y: y / p.h, w: (v.width * k) / p.w, h: (v.height * k) / p.h }}
        onShape={(s) => { setSteps([...steps, p.lap]); set(p.lap ? [drawn[0], [...drawn[1], s]] : [[...drawn[0], s], drawn[1]]) }} /></div>
    })}</>, over)
    return () => { watch.disconnect(); render(null, over); over.remove() }
  }, [drawn, pen, duo.panes])
  const undo = () => { const i = steps[steps.length - 1]; if (i === undefined || !drawn) return; setSteps(steps.slice(0, -1)); set(i ? [drawn[0], drawn[1].slice(0, -1)] : [drawn[0].slice(0, -1), drawn[1]]) }
  if (at && drawn) return (
    <div class="cmp duo-tools" data-theme="dark"><b>Draw at the {at.toLowerCase()}</b><DrawTools quiet names={names} pen={pen} onPen={setPen} count={steps.length} onUndo={undo} onClear={() => { set([[], []]); setSteps([]) }} onCancel={() => { set(was); draw(null) }} onSave={() => draw(null)} /></div>
  )
  return (
    <div class="duo-holds">
      <div class="k-chips" role="group" aria-label="Freeze at">{stops.map((s) => <Chip key={s.name} on={!!is.at[s.name]} onClick={() => turn(s.name)}>{s.name}</Chip>)}</div>
      <Segmented label="For how long" options={LONG.map((v) => ({ value: v, label: `${v} s` }))} value={String(is.s)} onChange={(v) => { if (!props.off) props.on({ ...is, s: Number(v) }) }} />
      <div class="k-chips" role="group" aria-label="Draw on the pictures">{stops.filter((s) => is.at[s.name]).map((s) => <Chip key={s.name} icon="pencil-simple" on={is.at[s.name]!.some((x) => x.length)} onClick={() => pencil(s.name)}>Draw at {s.name.toLowerCase()}</Chip>)}</div>
    </div>
  )
}
