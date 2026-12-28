// What an export will come to, said before it starts (WEB-170.7, WEB-180.3, WEB-186.6; the comparison's, WEB-192). In the export
// button's own chunk: both of the box's lazy lists read it, and every kind of export teaches it.
import type { Session } from '../contracts'

/** What export.worker.ts asks the encoder for, of a lap's film: bits a second. */
export const ASKED = 15e6
// What the encoder gives when it is asked for that, sound included (measured in Chrome on an M-series Mac, WEB-186): 15.7 of every
// camera-like 1080p film tried, also of a poor one; less only where there is little in the picture, 8.1 of the demo's drawn film.
const BITS = 15.7e6, DRAWN = 8.1e6, THIN = 5e6 // a source below this may hold next to nothing: then the figure is the most it can be
const USUAL = 3 // × real time, until this visit has timed an export: a laptop made 3.4 to 6.8
let timed: number | null = null
/** SRV-100: what the last export ran at is known on the next visit too. */
const PACE = 'pacer.pace'
const before = (): number | null => { try { const v = Number(localStorage.getItem(PACE)); return v > 0 ? v : null } catch { return null } }
let made: { of: Session['raw']; and?: Session['raw']; rate: number } | null = null
/** An export of `s` ran at `x` times real time and came to `rate` bytes a second where `asked` bits were asked for: the next one of
 *  this recording (`and`: of these two) will too. `x` null: not a lap's film, whose speed is its own. */
export const took = (x: number | null, s: Session, rate?: number | null, asked = ASKED, and?: Session): void => {
  if (x) { timed = x; try { localStorage.setItem(PACE, x.toFixed(3)) } catch { /* until this page closes */ } }
  if (rate) made = { of: s.raw, and: and?.raw, rate: rate * ASKED / asked }
}

export const size = (b: number): string => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)
export const long = (s: number): string => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`)
/** Where its film begins, on the laps' clock: 0, but for one put beside another logger's file (SRV-41). */
export const filmFrom = (s: Session): number => s.raw.chapterMediaStartS[0] ?? 0
/** The recording's length: its last chapter's end. */
export const footageS = (s: Session): number => {
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw, k = st.length - 1
  return (st[k] ?? 0) + (d[k] ?? 0)
}
/** Whether a recording's own files (`source` bytes) hold so little that its export may come out smaller. */
const isThin = (s: Session, source: number): boolean => 8 * source < THIN * (footageS(s) - filmFrom(s))

/** How many times real time this visit's exports of a lap have run, or the usual. */
/** Whether that is of this machine, or only the usual. */
export const paced = (): boolean => !!(timed ??= before())
export const pace = (): number => (timed ??= before()) ?? USUAL

/** [the line, the bytes] of `seconds` of film. `source`: the bytes of the recording's files; null: the demo. `pair`: a comparison, with the bits it asks for and
 *  the seconds it takes to make; `other`: the second recording in it. */
export function costOf(s: Session, seconds: number, source: number | null, pair?: { asked: number; makeS: number; other?: { session: Session; source: number } }): [string, number] {
  const known = made?.of === s.raw && made.and === pair?.other?.session.raw, bytes = seconds * (known ? made!.rate : (source === null ? DRAWN : BITS) / 8) * ((pair?.asked ?? ASKED) / ASKED)
  const about = !known && source !== null && (isThin(s, source) || (pair?.other && isThin(pair.other.session, pair.other.source))) ? 'at most' : 'about'
  return [`${long(seconds)} of video: ${about} ${size(bytes)}, about ${long(pair?.makeS ?? seconds / pace())} to make.`, bytes]
}

/** SRV-100: an upright clip has a pace of its own on this device: how long the next one of `seconds` takes; null: none was made yet. */
const UPRIGHT = 'pacer.pace.upright'
export const uprightTook = (x: number, filmed: boolean): void => { try { if (filmed) localStorage.setItem(UPRIGHT, x.toFixed(3)) } catch { /* said again the next time */ } }
export const uprightS = (seconds: number): number | null => { try { const x = Number(localStorage.getItem(UPRIGHT)); return x > 0 ? seconds / x : null } catch { return null } }

/** What this browser may still store, where that is where an export goes first; null where a place is picked. */
export const roomNow = async (): Promise<number | null> => {
  if (window.showSaveFilePicker) return null
  const e = await navigator.storage.estimate()
  return (e.quota ?? Infinity) - (e.usage ?? 0)
}
/** WEB-180: said before it starts. `room`: what the browser says it may still store; null: a place picked by hand, whose room no
 *  browser tells a page, so a big file says that much. */
export const roomLine = (bytes: number, room: number | null, fewer = 'export fewer laps'): string =>
  room === null ? (bytes >= 2e9 ? ' Pick a disk with that much free: the browser cannot see how full it is.' : '')
    : bytes > room ? ` This browser has room for about ${size(Math.max(0, room))} more, so it may not fit: free some, or ${fewer}.` : ''
