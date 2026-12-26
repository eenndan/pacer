// Stands in for src/community/api/places.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/places'
import { ask } from '../wire'

export * from '../../src/community/api/places'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/places/${name}`, args)) as unknown as (typeof own)[K]
export const placeReactions = q('placeReactions')
export const reactAt = q('reactAt')
export const commentsAt = q('commentsAt')
export const threadAt = q('threadAt')
export const gistAt = q('gistAt')
export const commentAt = q('commentAt')
export const reactToComment = q('reactToComment')
export const markAnswered = q('markAnswered')
