// The map line's mode control and legend (WEB-59), a lazy chunk: the desktop's "Line:" combo over
// the track map (map_view.rainbow_combo, in _RAINBOW_ORDER with its labels) and the slim legend
// under the line (map_view._RainbowLegend: the low end's label, the 16 bucket colours edge to
// edge, the high end's; a hint alone where there is no gradient). Evaluating this chunk hands the
// boot's map the line's points, the ramp and the Speed colouring (registerLine): main.ts fetches
// it on idle, so the first lap is drawn by speed as a rule; Off, Δ to best, Δ rate and Pedal (est)
// follow the pick.
//
// Δ and Δ rate are against the lap the Δ chart reads (refLapOf: the fastest, or the reference
// picked in compare — the desktop's adopted reference is its session-wide Δ baseline). Pedal reads
// the brake threshold the worker's late message settles, so it is offered only once that is in.
// Grip (est) and Elevation are not offered: the browser has neither channel yet.
//
// The pick is remembered per recording (Session.lineMode, in the cache and the Recent record),
// so a reopen or a fresh scan of the same files opens on it; the desktop opens on Speed each time.

import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { lapLine, rainbowColors, speedColour, type LineColour } from '../analysis/mapLine'
import { modeColour, type LineMode } from '../analysis/mapLineModes'
import { saveLineMode, storedLineMode } from '../store/sessions'
import { mapSectors } from './marker'
import { refLapOf, store, useStore } from './store'
import { registerLine, type Colourer } from './trackMapView'

/** map_view._RAINBOW_ORDER and _RAINBOW_COMBO_LABELS, the modes the browser can colour. */
const MODES: [LineMode, string][] = [
  ['off', 'Line: Off'], ['speed', 'Line: Speed'], ['delta', 'Line: Δ to best'], ['delta_rate', 'Line: Δ rate'],
  ['brake_throttle', 'Line: Pedal (est)'],
]
const RAMP = rainbowColors()
const bySpeed: Colourer = (_s, _l, line) => speedColour(line)
// The boot's map draws with these from the moment this chunk is evaluated (the idle prefetch).
registerLine({ lapLine, ramp: RAMP, speed: bySpeed })
const TIP = 'Colour the current lap’s line by a channel: Speed (red = slow, green = fast), Δ to best ' +
  '(red = losing, green = gaining), Δ rate (where you are losing it RIGHT HERE), or Pedal (ESTIMATED: ' +
  'the charts’ brake / throttle band — red where you are braking, green where you are accelerating). ' +
  'Δ to best is CUMULATIVE: a corner you are gaining in still paints red while you carry a deficit ' +
  'into it. Δ rate is its slope, smoothed over 0.4 s of travel, on a scale centred on zero. Off leaves ' +
  'the plain racing line.'

const modeOf = (s: Session): LineMode =>
  (MODES.some(([m]) => m === s.lineMode) ? s.lineMode : 'speed') as LineMode
const pedalReady = (s: Session) => !!s.g && s.thetaB != null

function colourer(mode: LineMode, refN: number | null): Colourer | null {
  if (mode === 'off') return null
  if (mode === 'speed') return bySpeed
  return (s, lap, line) => modeColour(mode, s, lap, refN, line)
}

export default function MapLine(props: { session: Session }) {
  const s = props.session
  const [mode, setMode] = useState<LineMode>(() => modeOf(s))
  const [colour, setColour] = useState<LineColour | null>(() => mapSectors.current?.colour ?? null)
  const refN = useStore(refLapOf)
  const late = useStore((x) => x.late)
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
    view.setColourer(colourer(mode, refN))
    setColour(view.colour)
    return () => { if (view.onPaint === setColour) view.onPaint = null }
  }, [s, mode, refN, late])

  const pick = (m: LineMode) => {
    s.lineMode = m
    setMode(m)
    mapSectors.current?.setColourer(colourer(m, refN))   // in the change event, not after a render
    if (store.get().demo) return // nobody's session: nothing is kept (WEB-22)
    const files = store.get().files
    requestAnimationFrame(() => setTimeout(() => void saveLineMode(s, files).catch((e) => console.warn('[line] not saved:', e))))
  }
  const ready = pedalReady(s)
  return (
    <div class="line-ctl">
      <select aria-label="Colour the lap's line by" title={TIP} value={mode}
        onChange={(e) => pick((e.currentTarget as HTMLSelectElement).value as LineMode)}>
        {MODES.map(([m, label]) => (
          <option key={m} value={m} disabled={m === 'brake_throttle' && !ready}>
            {m === 'brake_throttle' && !ready ? `${label} — after the g-meter` : label}
          </option>
        ))}
      </select>
      {colour?.kind === 'hint' ? <p class="line-key" data-line-legend="hint">{colour.text}</p>
        : colour?.kind === 'painted' && mode !== 'off' ? (
          <p class="line-key" data-line-legend={`${colour.loText}|${colour.hiText}`}>
            <span>{colour.loText}</span>
            <i aria-hidden="true" style={{ background: `linear-gradient(90deg, ${RAMP.map((c, k) => `${c} ${(k / RAMP.length) * 100}% ${((k + 1) / RAMP.length) * 100}%`).join(', ')})` }} />
            <span>{colour.hiText}</span>
          </p>
        ) : null}
    </div>
  )
}
