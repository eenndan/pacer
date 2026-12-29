// The map line's mode control and legend (WEB-59), a lazy chunk: the desktop's "Line:" combo over
// the track map (map_view.rainbow_combo, in _RAINBOW_ORDER with its labels) and the slim legend
// under the line (map_view._RainbowLegend: the low end's label, the 16 bucket colours edge to
// edge, the high end's; a hint alone where there is no gradient). Evaluating this chunk hands the
// boot's map the line's points, the ramp and the Speed colouring (registerLine): main.ts fetches
// it on idle, so the first lap is drawn by speed as a rule; Off, Δ to best, Δ rate, Grip (est),
// Pedal (est) and Elevation follow the pick.
//
// Δ and Δ rate are against the lap the Δ chart reads (refLapOf: the fastest, or the reference
// picked in compare — the desktop's adopted reference is its session-wide Δ baseline). Pedal reads
// the brake threshold the worker's late message settles, and Grip the g-meter it carries, so each
// is offered only once that is in. Elevation reads Session.alt (WEB-60), which a Session cached
// before it lacks: there it is disabled until the recording is scanned afresh. Its legend takes
// the desktop's short pair where the full labels would leave the colour strip under 45 % of the
// row (map_view._RainbowLegend._fit), the full wording then in the tooltip with the noise note.
//
// The pick is remembered per recording (Session.lineMode, in the cache and the Recent record),
// so a reopen or a fresh scan of the same files opens on it; the desktop opens on Speed each time.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { lapLine, rainbowColors, speedColour, type LineColour } from '../analysis/mapLine'
import { modeColour, type LineMode } from '../analysis/mapLineModes'
import { saveLineMode, storedLineMode } from '../store/sessions'
import { mapSectors } from './marker'
import { HUE, U } from './format'
import { heatOf, inkOf } from './ink'
import { refLapOf, shown, store, useStore } from './store'
import { registerLine, type Colourer } from './trackMapView'

/** map_view._RAINBOW_ORDER and _RAINBOW_COMBO_LABELS, the modes the browser can colour. */
const MODES: [LineMode, string][] = [
  ['off', 'Line: Off'], ['speed', 'Line: Speed'], ['delta', 'Line: Δ to best'], ['delta_rate', 'Line: Δ rate'],
  ['grip', 'Line: Grip (est)'], ['brake_throttle', 'Line: Pedal (est)'], ['elevation', 'Line: Elevation'],
]
/** map_view.LEGEND_STRIP_MIN_SHARE: the colour strip keeps at least this share of the row. */
const LEGEND_STRIP_MIN_SHARE = 0.45
let RAMP = rainbowColors()
/** WEB-211: speed and elevation have no better end, so they are painted by heat, lighter as they rise; the green and red are for losing
 *  and gaining alone. The desktop's three anchors for a reader of its colour-blind cues, as there. */
function heat(): string[] {
  const el = document.querySelector('.slot-map > canvas')
  return HUE.cb || !el ? RAMP : heatOf(inkOf(el), RAMP.length)
}
const HEATED: ReadonlySet<LineMode> = new Set(['speed', 'elevation'])
const speedIn = (): Colourer => (_s, _l, line) => speedColour(line, U.speed, U.mph ? 0.621371 : 1)
/** A new one when the unit changes (WEB-105): the map keeps what a colourer gave it. */
let bySpeed = speedIn()
// The boot's map draws with these from the moment this chunk is evaluated (the idle prefetch).
registerLine({ lapLine, ramp: RAMP, heat, speed: bySpeed })
// map_view.rainbow_combo's tooltip, verbatim (theme.GRIP_COMPARE_NOTE, the sentence the desktop's
// Corners and Stats grip columns carry, in its place).
const GRIP_COMPARE_NOTE = 'Compare it lap to lap within the same corner, not corner to corner: a lower ' +
  'reading does not mean that corner has more grip to spare.'
const TIP = 'Colour the current lap\'s line by a channel: Speed (dark = slow, light = fast), ' +
  'Δ to best (red = losing, green = gaining), Δ rate (where you are losing it RIGHT ' +
  'HERE), Grip (ESTIMATED: red = on the session\'s grip limit, green = well under it. ' +
  `${GRIP_COMPARE_NOTE}), or Elevation (dark = the lowest point of the ` +
  'lap, light = the highest). Δ to best is CUMULATIVE — it shows how far behind you ' +
  'already were, so a corner you are gaining in still paints red while you carry a ' +
  'deficit into it. Δ rate is its slope: seconds lost per second of driving, smoothed ' +
  'over 0.4 s of travel, on a scale centred on zero — the ' +
  'middle colour means matching the baseline, red is losing time here, green is taking ' +
  'it back. Pedal (ESTIMATED) is the charts\' Brake/Throttle band painted on the line — ' +
  'the same values, not a second estimate: red where you are braking, green where you ' +
  'are accelerating, the middle colour for a lift or a steady speed. Pacer has no pedal ' +
  'sensors; it is the GPS speed\'s rate of change. ' +
  'Elevation is RELATIVE within the lap: GPS altitude drifts ' +
  'by several metres between laps of the same track, so only the shape is meaningful — ' +
  'the legend reads \'lowest\' → the rise above it, never an altitude above sea level, ' +
  'and its noise is not measured. ' +
  'Off leaves the plain racing line. The faint best-lap reference is unchanged.'

const NAME: Record<LineMode, string> = { off: 'Plain', speed: 'Speed', delta: 'Gap to best', delta_rate: 'Losing here', grip: 'Grip', brake_throttle: 'Pedals', elevation: 'Elevation' }
const modeOf = (s: Session): LineMode =>
  (MODES.some(([m]) => m === s.lineMode) ? s.lineMode : 'speed') as LineMode
/** Why a mode is not offered yet ('' = it is). */
function unready(m: LineMode, s: Session): string {
  if (m === 'brake_throttle') return s.g && s.thetaB != null ? '' : ' — after the g-meter'
  if (m === 'grip') return s.g ? '' : ' — after the g-meter'
  if (m === 'elevation') return s.alt ? '' : ' — needs a fresh scan'
  return ''
}

function colourer(mode: LineMode, refN: number | null): Colourer | null {
  if (mode === 'off') return null
  if (mode === 'speed') return bySpeed
  return (s, lap, line) => modeColour(mode, s, lap, refN, line)
}

export default function MapLine(props: { session: Session }) {
  const s = props.session
  // WEB-168: the brake points, the gain shading and the ideal line, over the chart and the map once both are up.
  useEffect(() => void import('./chartInk').then((m) => m.dress()).catch(() => {}), [])
  const [picked, setMode] = useState<LineMode>(() => modeOf(s))
  // SRV-35: beside steadier times no gap of the measured ones
  const page = useStore(shown), modes = page?.estimate ? MODES.filter(([m]) => m !== 'delta' && m !== 'delta_rate') : MODES, mode = modes.some(([m]) => m === picked) ? picked : 'speed'
  const [colour, setColour] = useState<LineColour | null>(() => mapSectors.current?.colour ?? null)
  const refN = useStore(refLapOf)
  const late = useStore((x) => x.late)
  const [units, setUnits] = useState(0)     // chosen on Me while a session is open here (WEB-105)
  useEffect(() => {
    const on = () => { bySpeed = speedIn(); setUnits((n) => n + 1); registerLine({ lapLine, ramp: (RAMP = rainbowColors()), heat, speed: bySpeed }) }   // WEB-161: or the palette
    addEventListener('pacer-units', on)
    return () => removeEventListener('pacer-units', on)
  }, [])
  // A fresh scan of a recording given a mode before (its Recent record): open on it.
  useEffect(() => {
    setMode(modeOf(s))
    if (store.get().demo || s.lineMode) return
    let live = true
    void storedLineMode(s, store.get().files).then((m) => {
      if (!live || !m || s.lineMode || store.get().session !== s) return
      s.lineMode = m
      setMode(modeOf(s))
    }).catch(() => {})
    return () => { live = false }
  }, [s])
  useEffect(() => {
    const view = mapSectors.current
    if (!view) return
    view.onPaint = setColour
    view.heat = HEATED.has(mode)
    view.setColourer(colourer(mode, refN))
    setColour(view.colour)
    return () => { if (view.onPaint === setColour) view.onPaint = null }
  }, [s, page, mode, refN, late, units])

  // What the map shows, in words, and where its figures are (WEB-149). On the element: TrackMap.tsx is in the boot chunk.
  const lapN = useStore((x) => x.selectedLapN), cs = s.corners?.list ?? []
  useEffect(() => {
    const how = mode === 'off' || colour?.kind !== 'painted' ? '' : `, coloured by ${MODES.find(([m]) => m === mode)![1].slice(6)} from ${colour.loText} to ${colour.hiText}`
    document.querySelector('.slot-map canvas')?.setAttribute('aria-label', `Track map: ${lapN === null ? 'every lap' : `lap ${lapN}`}'s line${how}` +
      (cs.length ? `; corners C${cs[0]!.n} to C${cs[cs.length - 1]!.n}, whose figures are the Corners table under Stats` : ''))
  }, [lapN, mode, colour, cs])

  const pick = (m: LineMode) => {
    s.lineMode = m
    setMode(m)
    if (mapSectors.current) mapSectors.current.heat = HEATED.has(m)
    mapSectors.current?.setColourer(colourer(m, refN))   // in the change event, not after a render
    if (store.get().demo) return // nobody's session: nothing is kept (WEB-22)
    const files = store.get().files
    requestAnimationFrame(() => setTimeout(() => void saveLineMode(s, files).catch((e) => console.warn('[line] not saved:', e))))
  }
  // map_view._RainbowLegend._fit: the full labels while the strip keeps its share of the row, else
  // the short pair (Elevation's), the full wording then in the tooltip.
  const keyRef = useRef<HTMLParagraphElement>(null)
  const [narrow, setNarrow] = useState(false)
  const short = colour?.kind === 'painted' ? colour.short : undefined
  useEffect(() => {
    const el = keyRef.current, row = el?.closest('.line-ctl')?.parentElement
    if (!el || !row || !short) { setNarrow(false); return }
    const fit = () => {
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx || colour?.kind !== 'painted') return
      ctx.font = getComputedStyle(el).font
      const w = el.clientWidth
      const budget = (w * (1 - LEGEND_STRIP_MIN_SHARE)) / 2
      setNarrow(Math.max(ctx.measureText(colour.loText).width, ctx.measureText(colour.hiText).width) > budget)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(row)
    return () => ro.disconnect()
  }, [colour, short])
  const [lo, hi] = colour?.kind === 'painted' ? (narrow && short ? short : [colour.loText, colour.hiText]) : ['', '']
  const keyTip = colour?.kind === 'painted'
    ? [narrow && short ? `${colour.loText} → ${colour.hiText}` : '', colour.tip ?? ''].filter(Boolean).join('\n') : ''
  return (
    <div class="line-ctl">
      <div class="chip-row" role="radiogroup" aria-label="Colour the lap's line by" title={TIP}>
        {modes.map(([m, label], k) => {
          const why = unready(m, s)
          return (
            <button key={m} type="button" class="tool-chip" role="radio" data-mode={m} aria-checked={m === mode} aria-disabled={!!why || undefined}
              tabIndex={m === mode ? 0 : -1} title={label.replace(/^Line: /, '') + why}
              onClick={() => { if (!why) pick(m) }}
              onKeyDown={(e) => {
                const way = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                if (!way) return
                e.preventDefault()
                e.stopPropagation()
                for (let i = k + way; modes[i]; i += way) if (!unready(modes[i]![0], s)) {
                  pick(modes[i]![0])
                  return ((e.currentTarget as HTMLElement).parentElement!.children[i] as HTMLElement).focus()
                }
              }}>
              <i class="ramp" aria-hidden="true" ref={(el) => { if (el) el.style.background = m === 'off' ? 'var(--me, var(--acc))' : `conic-gradient(from 180deg, ${(HEATED.has(m) ? heat() : RAMP).filter((_, i) => i % 5 === 0).join(', ')})` }} />
              {NAME[m]}
            </button>
          )
        })}
      </div>
      {colour?.kind === 'hint' ? <p class="line-key" data-line-legend="hint">{colour.text}</p>
        : colour?.kind === 'painted' && mode !== 'off' ? (
          <p class="line-key" ref={keyRef} data-line-legend={`${colour.loText}|${colour.hiText}`} title={keyTip || undefined}>
            <span>{lo}</span>
            <i aria-hidden="true" data-way={!HEATED.has(mode) || undefined} style={{ background: `linear-gradient(90deg, ${(HEATED.has(mode) ? heat() : RAMP).map((c, k) => `${c} ${(k / RAMP.length) * 100}% ${((k + 1) / RAMP.length) * 100}%`).join(', ')})` }} />
            <span>{hi}</span>
          </p>
        ) : null}
    </div>
  )
}
