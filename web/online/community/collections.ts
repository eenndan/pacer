// Stands in for src/community/api/collections.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/collections'
import { ask } from '../wire'

export * from '../../src/community/api/collections'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/collections/${name}`, args)) as unknown as (typeof own)[K]
export const collections = q('collections')
export const collectionOf = q('collectionOf')
export const putCollection = q('putCollection')
export const removeCollection = q('removeCollection')
export const collect = q('collect')
