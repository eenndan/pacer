// Stands in for src/community/api/reviews.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import { REVIEWS } from '../../src/community/api/reviews'
import type * as own from '../../src/community/api/reviews'
import { touch } from '../../src/community/store'
import { lend } from '../laid'
import { ask } from '../wire'

export * from '../../src/community/api/reviews'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/reviews/${name}`, args)) as unknown as (typeof own)[K]
/** This page's lists ask again at once; the others' hear of it from the server. */
const w = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/reviews/${name}`, args).then((v) => { touch(...REVIEWS); return v })) as unknown as (typeof own)[K]
export const reviews = q('reviews')
export const reviewRequest = q('reviewRequest')
export const askReview = w('askReview')
export const closeReview = w('closeReview')
const answer = w('sendReview')
export const sendReview: typeof own.sendReview = async (id, d) => { const v = await answer(id, d); if (d.spoken) lend(d.spoken.b, d.spoken.a); return v }
export const changeReview = w('changeReview')
export const reviewLap = w('reviewLap')
export const noteDone = w('noteDone')
export const markHelped = w('markHelped')
export const helped = q('helped')
/** Answers with how to bring it back, for a few minutes (server: `more/undo`). */
export const removeReview: typeof own.removeReview = async (id) => {
  await ask('more/undo/removeReview', [id])
  touch(...REVIEWS)
  return async () => { await ask('more/undo/restoreReview', [id]); touch(...REVIEWS) }
}
