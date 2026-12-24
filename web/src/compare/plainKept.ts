// The marks put on a video without telemetry (WEB-286), kept in this browser alone: which lap they are for, what the file is called and how large it is,
// and where each place is in it. The file itself is not kept, and a page that is opened anew asks for it again. No backup, post or lap file has these.
import type { LapPost } from '../social/contracts'
import type { PlainMark } from './plain'

export interface Kept { lap: string; name: string; size: number; turn: 0 | 1 | 2 | 3; marks: PlainMark[] }
const KEY = 'pacer.compare.films', MOST = 20
/** One lap, whether it is read from the open recording, my library or a post. */
export const lapId = (p: Pick<LapPost, 'lapTimeS' | 'trace'>): string => `${p.lapTimeS.toFixed(3)} ${Math.round(p.trace.lengthM)}`

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const sound = (v: unknown): v is Kept => {
  const k = v as Kept | null
  return !!k && typeof k.lap === 'string' && typeof k.name === 'string' && num(k.size) && [0, 1, 2, 3].includes(k.turn) && Array.isArray(k.marks) && k.marks.every((m) => m && typeof m.id === 'string' && num(m.at) && num(m.t) && num(m.frame))
}
function read(): Kept[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter(sound) : [] } catch { return [] }
}
export const markedFilms = (): number => new Set(read().filter((k) => k.marks.length).map((k) => `${k.name} ${k.size}`)).size
/** The videos marked for this lap, the last one first. */
export const keptFor = (lap: string): Kept[] => read().filter((k) => k.lap === lap && k.marks.length > 0)
export function keep(k: Kept): void {
  const rest = read().filter((x) => x.lap !== k.lap || x.name !== k.name || x.size !== k.size)
  try { localStorage.setItem(KEY, JSON.stringify((k.marks.length ? [k, ...rest] : rest).slice(0, MOST))) } catch { /* no storage: until the sheet is closed */ }
}
