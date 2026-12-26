// WEB-161: View ▸ Colour-blind-safe cues, as a tick: on Me beside the units and at the foot of Stats. The hues are
// format.ts's HUE; what is open is drawn again at once, nothing is scanned or computed anew.

import { useEffect, useState } from 'preact/hooks'
import { HUE, setCues } from './format'
import { store } from './store'

export function pickCues(on: boolean): void {
  setCues(on)
  try { localStorage.setItem('pacer.cues', on ? 'cb' : 'standard') } catch { /* not kept: until this page closes */ }
  dispatchEvent(new Event('pacer-units'))   // the map, the strips and the other tick
  store.set({ late: (store.get().late ?? 0) + 1 })   // the chart and the Stats panel
}

const ROW = { display: 'flex', alignItems: 'center', gap: 'var(--s2)', width: 'fit-content', minHeight: 'var(--tap)', cursor: 'pointer' } as const

/** WEB-194: whether a press out of the video's sight brings it, small, to the window's corner (inSight.ts, which hears the event). */
const small = (): boolean => { try { return localStorage.getItem('pacer.small-video') !== '0' } catch { return true } }
export function SmallVideo() {
  const [on, set] = useState(small)
  useEffect(() => {
    const read = () => set(small())
    addEventListener('pacer-units', read)   // a backup taken in
    return () => removeEventListener('pacer-units', read)
  }, [])
  const pick = (on: boolean): void => {
    set(on)
    try { localStorage.setItem('pacer.small-video', on ? '1' : '0') } catch { /* until this page closes */ }
    dispatchEvent(new CustomEvent('pacer-small', { detail: on }))
  }
  return (
    <label class="small-tick" title="On a wide page: a corner, a sector or a lap pressed far below the video plays in a small picture in the window's corner. Without it the video plays at its own place, further up." style={ROW}>
      <input type="checkbox" checked={on} onChange={(e) => pick(e.currentTarget.checked)} />
      <span>Small video in the corner when you scroll past it</span>
    </label>
  )
}

/** SRV-93: whether a letter alone does something (social/keepPlace.ts asks at each press). */
export function LetterKeys() {
  const read = () => localStorage.getItem('pacer.keys') !== '0', [on, set] = useState(read)
  return (
    <label class="cues" style={ROW}>
      <input type="checkbox" checked={on} onChange={(e) => { try { localStorage.setItem('pacer.keys', e.currentTarget.checked ? '1' : '0') } catch { /* not kept */ } set(read()) }} />
      <span>Letter keys, such as C to compare</span>
    </label>
  )
}

export function Cues() {
  const [on, set] = useState(HUE.cb)
  useEffect(() => {
    const read = () => set(HUE.cb)
    addEventListener('pacer-units', read)
    return () => removeEventListener('pacer-units', read)
  }, [])
  return (
    <label class="cues" title="Swap the red/green ahead/behind + best-lap colours for a colour-blind-safe blue/orange palette (across the Δ readout, lap table and track-map rainbow). The non-colour cues (± sign, ▲/▼ arrows, ★ best marks) are always shown regardless of this setting."
      style={ROW}>
      <input type="checkbox" checked={on} onChange={(e) => pickCues(e.currentTarget.checked)} />
      <span>Colour-blind-safe cues</span>
    </label>
  )
}
