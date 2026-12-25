// Whose second is drawn next (clip.worker.ts), among the laps one worker has. Pure: turns_check.ts.

export interface Turn {
  /** Somebody looks at it, or it is the next to be looked at. */
  watched: number
  /** Where a <video> stands with nothing to show, or nearly: the seconds it asked for, by their first frame. */
  aims: readonly number[]
  /** The place asked for last. */
  at: number
  /** By a <video> that is to play, not by one that stands ready for later. */
  plays: boolean
  next: number
  total: number
  /** The frames there are, by number. */
  chunks: readonly unknown[]
}

/** The first frame of the first second from `k` on that is not drawn; -1: all of them are. */
export function hole(j: Turn, k: number, gop: number): number {
  for (let q = Math.floor(k / gop) * gop; q < j.total; q += gop) if (!j.chunks[q]) return q
  return -1
}
/** How many frames there are to play from where it stands. */
const ahead = (j: Turn, gop: number): number => { const h = hole(j, j.at, gop); return h < 0 ? Infinity : h - j.at }

/** Watched before not. Of two watched, one whose <video> waits; then one that is to play; then the one with less to play from where it stands. It was the one with less drawn of
 *  all (WEB-350): a lap with 17 s drawn elsewhere stood still where it had none until the lap after it, which nobody saw yet, had its 17 s too. */
export const nextOf = <T extends Turn>(jobs: readonly T[], gop: number): T | undefined =>
  [...jobs].sort((a, b) => Math.sign(b.watched) - Math.sign(a.watched) || (a.watched ? Math.sign(b.aims.length) - Math.sign(a.aims.length) || Number(b.plays) - Number(a.plays) || (ahead(a, gop) < ahead(b, gop) ? -1 : ahead(a, gop) > ahead(b, gop) ? 1 : 0) : b.next - a.next))[0]
