// 6 Reviews (community.md §4.6). Collections: `review-asks`, `reviews`, `review-marks`.
import type { Page, Review, ReviewAsk, ReviewBox, ReviewDraft, ReviewRequest } from '../types'
import { soon } from './stub'

/** open: that the reader may answer; asked: of the reader by name; mine. Newest first. */
export const reviews = (_box: ReviewBox, _cursor?: string | null): Promise<Page<ReviewRequest>> => Promise.resolve({ items: [], next: null })
export const reviewRequest = (_id: string): Promise<ReviewRequest> => soon()
export const askReview = (_d: ReviewAsk): Promise<ReviewRequest> => soon()
export const closeReview = (_id: string): Promise<void> => soon()
export const sendReview = (_requestId: string, _r: ReviewDraft): Promise<Review> => soon()
export const noteDone = (_noteId: string, _on = true): Promise<void> => soon()
export const markHelped = (_reviewId: string, _on = true): Promise<void> => soon()
/** How many drivers said that this one helped them. */
export const helped = (_handle: string): Promise<number> => Promise.resolve(0)
