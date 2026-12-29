// One's own requests for a review, further than the first eight: what was asked in autumn is still about that corner.
import { reviews } from '../community/api/reviews'
import type { ReviewRequest } from '../community/types'

const PAGES = 4
/** `cut`: there are more of them, further back. */
export const readMine = (cut?: () => void): Promise<ReviewRequest[]> => read('mine', cut)
/** Those that name the reader, the answered ones too. */
export const readAsked = (): Promise<ReviewRequest[]> => read('asked')
async function read(box: 'mine' | 'asked', cut?: () => void): Promise<ReviewRequest[]> {
  const out: ReviewRequest[] = []
  for (let at: string | null = null, n = 0; n < PAGES; n++) { const p: Awaited<ReturnType<typeof reviews>> = await reviews(box, at); out.push(...p.items); if (!(at = p.next)) break; if (n === PAGES - 1) cut?.() }
  return out
}
