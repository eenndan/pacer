// SRV-100: how long is left, as it is said while a film is made: "36 s left" became "4 min left" and "6 min left", and nobody believed it after that. It never rises. It begins with some
// in hand; where the machine gets slower it stands for a while, and where it gets much slower no figure is said at all. Pure: `now` is handed in.
/** Of what is done, in the unit of `total`, at `now` ms: the seconds left; NaN: not known yet; Infinity: longer than was said. */
export function etaOf(total: number): (done: number, now: number) => number {
  const seen: [number, number][] = []
  let first: [number, number] | null = null, said = NaN, since = 0
  return (done, now) => {
    if (done <= 0) return NaN
    first ??= [done, now]
    seen.push([done, now])
    while (seen.length > 2 && now - seen[1]![1] > 4000) seen.shift()
    if (done < 0.05 * total || now - first[1] < 1500) return NaN
    const rate = ([d, t]: [number, number]): number => ((done - d) * 1000) / Math.max(1, now - t), pace = (rate(first) + rate(seen[0]!)) / 2, part = Math.min(1, done / total)
    const is = Math.max(0, total - done) / Math.max(1e-9, pace), safe = is * (1.15 - 0.15 * part)
    if (!(said <= safe)) { said = safe; since = 0 }   // the first time, or sooner than was said
    if (is <= said * 1.5 + 5) since = 0
    else since ||= now
    return since && now - since > 4000 ? Infinity : said
  }
}
/** Rounded up, for a second more or less is known by nobody. */
export const left = (s: number): string => (Number.isNaN(s) ? 'working out how long' : s === Infinity ? 'takes longer than it looked' : s > 90 ? `about ${Math.ceil(s / 60)} min left` : s > 8 ? `about ${Math.ceil(s / 10) * 10} s left` : 'a few seconds left')
