// A pane's Δ as compare prints it (WEB-37), and the big one between the two videos (WEB-171); a file of its own so that check.mjs
// can read it (WEB-155).

/** theme.DELTA_EVEN_EPS_S: a Δ inside it prints 0.00, uncoloured, with no arrow. */
const EVEN_S = 0.005
/** theme.format_delta_run: "Δ +0.31 s ▼", "Δ −0.12 s ▲", "Δ 0.00 s", "Δ —"; the class colours it
 *  (none for a flagged pair, whose gap is no verdict: then no arrow either). */
export function badge(d: number | null, flagged: boolean): { text: string; cls: string } {
  if (d === null || !Number.isFinite(d)) return { text: 'Δ —', cls: '' }
  if (Math.abs(d) < EVEN_S) return { text: 'Δ 0.00 s', cls: '' }
  const v = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`
  if (flagged) return { text: `Δ ${v} s`, cls: '' }
  return d < 0 ? { text: `Δ ${v} s ▲`, cls: 'ahead' } : { text: `Δ ${v} s ▼`, cls: 'behind' }
}

/** CompareController._set_seam: pane A's Δ, big, between the two videos. No verdict under the timing step, decided on the printed
 *  value (at a pass `neutral` has that stretch's own step in it already). `name`: what it is against, at a pass. */
export function seam(d: number | null, neutral: boolean, name = 'Δ'): { text: string; cls: string } {
  const { text, cls } = badge(d, neutral || (d !== null && Number(Math.abs(d).toFixed(2)) < 0.07))
  return { text: name + text.slice(1), cls }
}
/** What stands beside it at a pass (central_view.HERO_CORNER_TAG). */
export const sinceEntry = (stretch: string): string => `since ${stretch} entry`
/** CompareController._sync_seam_pair, the lines after the transport's: lap `a` against `other`. */
export const seamTip = (a: number, other: string, flagged: boolean): string => `The Δ is lap ${a} against ${other} at the same place on track: − is ahead. ` +
  (flagged ? 'A ⚠ lap is not counted in your bests, so its gap stays neutral: never a gain or a loss.'
    : 'Coloured only beyond timing precision (±0.07 s); inside it the two laps are level and the number stays neutral.')
