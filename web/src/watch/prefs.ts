// How this reader watches (WEB-214), kept in this browser: a note, in no backup.
import { useState } from 'preact/hooks'

export interface Prefs {
  sound: boolean
  /** The whole picture across a phone, with the telemetry under it; else it fills the screen. */
  fit: boolean
  /** The figures over the picture. */
  hud: boolean
  /** Reactions and comments that come by at their places. */
  said: boolean
}
const KEY = 'pacer.watch', FIRST: Prefs = { sound: false, fit: false, hud: true, said: true }
let kept: Prefs | null = null
function read(): Prefs {
  if (kept) return kept
  try { kept = { ...FIRST, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) } } catch { kept = FIRST }
  return kept
}
export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [now, set] = useState(read)
  return [now, (p) => {
    kept = null   // another tab may have set another of them since
    set((kept = { ...read(), ...p }))
    try { localStorage.setItem(KEY, JSON.stringify(kept)) } catch { /* no storage: until the page is left */ }
  }]
}
