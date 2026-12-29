// What to do otherwise at a track to be quicker (SRV-103): the corner where the reader's quickest lap there loses the most to the quickest of its class and conditions, and Compare's one thing to try in it. The figures and words are Compare's.
import { lostCorners } from '../compare/say'
import { tryAt } from '../compare/toTry'
import type { LapPost, Track, User } from './contracts'
import { heldTo } from './heldTo'

/** `corner`: where the most is; none where no corner costs more than GPS can tell. `tip`: '' where no one difference stands out there. */
export interface ToFind { by: { id: string; name: string }; corner?: { n: number; lossMs: number; tip: string } }
/** A word instead: it is the quickest there itself; or there is nothing to hold it against. */
export async function toFind(track: Track, post: Omit<LapPost, 'trace'>, me: User): Promise<ToFind | 'first' | 'none'> {
  const { answer: a, by } = await heldTo({ post, isMine: true, mine: [], me, outline: track.outline }, null, null)
  if (by?.is !== 'first') return by?.is === 'next' ? 'first' : 'none'
  const most = lostCorners(a, 0, 1)[0], card = most && a.corners.find((c) => c.part === most.part)
  return { by, ...(most && card ? { corner: { n: card.n, lossMs: most.lossMs, tip: tryAt(a, card, 0, 1) || most.reason } } : {}) }
}
