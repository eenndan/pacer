// A track's direction and its usual times (SRV-103). Pure; check.mjs holds it.
/** Which way round a closed line goes, y up; '' where it does not go round once: a figure of eight. */
export function turnsOf(line: readonly (readonly [number, number])[]): '' | 'clockwise' | 'anticlockwise' {
  const p = line.filter(([x, y], i) => { const b = line[(i || line.length) - 1]!; return x !== b[0] || y !== b[1] }), n = p.length
  let turn = 0, area = 0
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!, c = p[(i + 2) % n]!, d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
    turn += Math.atan2(Math.sin(d), Math.cos(d))
    area += a[0] * b[1] - b[0] * a[1]
  }
  const round = Math.round(turn / (2 * Math.PI))
  return Math.abs(round) !== 1 || round * area <= 0 ? '' : round > 0 ? 'anticlockwise' : 'clockwise'
}
/** Of so many drivers (`of`) the middle ones (`n`), without the quickest and the slowest quarter, and between which times their best laps are. */
export interface Middle { from: number; to: number; n: number; of: number }
/** `times`: the quickest first. Of fewer than four there is no middle. */
export function middleOf(times: readonly number[]): Middle | null {
  const of = times.length, off = Math.floor(of / 4)
  return of < 4 ? null : { from: times[off]!, to: times[of - 1 - off]!, n: of - 2 * off, of }
}
