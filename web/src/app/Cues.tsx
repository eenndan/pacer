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

export function Cues() {
  const [on, set] = useState(HUE.cb)
  useEffect(() => {
    const read = () => set(HUE.cb)
    addEventListener('pacer-units', read)
    return () => removeEventListener('pacer-units', read)
  }, [])
  return (
    <label class="cues" title="Swap the red/green ahead/behind + best-lap colours for a colour-blind-safe blue/orange palette (across the Δ readout, lap table and track-map rainbow). The non-colour cues (± sign, ▲/▼ arrows, ★ best marks) are always shown regardless of this setting."
      style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)', width: 'fit-content', minHeight: 'var(--tap)', cursor: 'pointer' }}>
      <input type="checkbox" checked={on} onChange={(e) => pickCues(e.currentTarget.checked)} />
      <span>Colour-blind-safe cues: blue/orange instead of red/green</span>
    </label>
  )
}
