// A pane's Δ as compare prints it (WEB-37); a file of its own so that check.mjs can read it (WEB-155).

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
