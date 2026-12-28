// One's own requests for a review, further than the first eight: what was asked in autumn is still about that corner.
import { reviews } from '../community/api/reviews'
import type { ReviewRequest } from '../community/types'

const PAGES = 4
export async function readMine(): Promise<ReviewRequest[]> {
  const out: ReviewRequest[] = []
  for (let at: string | null = null, n = 0; n < PAGES; n++) { const p: Awaited<ReturnType<typeof reviews>> = await reviews('mine', at); out.push(...p.items); if (!(at = p.next)) break }
  return out
}
