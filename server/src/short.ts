// The long columns of a lap as the store keeps them (SRV-99; docs/research/many-drivers.md): its trace, the clock of its film and the clock of its telemetry. As numbers in JSON they were 9 of
// the 12 KB a lap takes of a database that holds 10 GB and no more; written as lines.ts writes a line on its way to the page they are 2. Both ways of writing are read, for ever: a row is
// written long, as it always was, and made short by the clean-up (domains/laps/shorten.ts), and one that would not come out letter for letter as it went in stays long.
import type { LapTrace } from '../../web/src/social/contracts'
import { columnFrom, columnOf, packed, unpacked } from './lines.ts'

/** Whole steps: a telemetry's clock is in ms, a film's in tenths of one (web/src/social/clipTimes.ts). */
const MS = 1000, FILM = 1e4

export function traceIn<T extends LapTrace = LapTrace>(text: string): T {
  const o = JSON.parse(text) as T & { line?: unknown }
  return typeof o.line === 'string' && !('t' in o) ? unpacked(o as { line: string }) as T : o
}
/** As it went in, for an answer that is put together of texts. */
export const traceText = (text: string): string => JSON.stringify(traceIn(text))
/** A list begins with `[`, a short one with how many there are. */
const listIn = (text: string, step: number): number[] => (text.startsWith('[') ? JSON.parse(text) as number[] : columnFrom(text, step))
export const filmClockIn = (text: string): number[] => listIn(text, FILM)
/** The steps between, in ms. */
export function stepsIn(text: string): number[] { return text.startsWith('[') ? JSON.parse(text) as number[] : columnFrom(text, MS).map((s, i, t) => Math.round(1000 * s) - (i ? Math.round(1000 * t[i - 1]!) : 0)) }

/** Null: it stays as it is, also where it cannot even be read, or the clean-up would stop at that one for ever. */
function shorter(was: string, write: (v: unknown) => string | null, back: (s: string) => unknown): string | null {
  try { const s = write(JSON.parse(was)); return s !== null && s.length < was.length && JSON.stringify(back(s)) === was ? s : null } catch { return null }
}
export const traceShort = (text: string): string | null => shorter(text, (o) => ('line' in (o as object) ? null : JSON.stringify(packed(o as object))), traceIn)
const list = (text: string, step: number, back: (s: string) => number[], of = (v: number[]): number[] => v): string | null => (text.startsWith('[') ? shorter(text, (v) => ((v as number[]).length ? columnOf(of(v as number[]), step) : null), back) : null)
export const filmClockShort = (text: string): string | null => list(text, FILM, filmClockIn)
export const stepsShort = (text: string): string | null => list(text, MS, stepsIn, (v) => { let ms = 0; return v.map((s) => (ms += s) / 1000) })
