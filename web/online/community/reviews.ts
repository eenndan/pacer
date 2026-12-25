// Stands in for src/community/api/reviews.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/reviews'
import { ask } from '../wire'

export * from '../../src/community/api/reviews'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/reviews/${name}`, args)) as unknown as (typeof own)[K]
export const reviews = q('reviews')
export const reviewRequest = q('reviewRequest')
export const askReview = q('askReview')
export const closeReview = q('closeReview')
export const sendReview = q('sendReview')
export const noteDone = q('noteDone')
export const markHelped = q('markHelped')
export const helped = q('helped')
