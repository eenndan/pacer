// Stands in for src/community/api/collections.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import { COLLECTIONS } from '../../src/community/api/collections'
import type * as own from '../../src/community/api/collections'
import { touch } from '../../src/community/store'
import { ask } from '../wire'

export * from '../../src/community/api/collections'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/collections/${name}`, args)) as unknown as (typeof own)[K]
/** This page's lists ask again at once; the others' hear of it from the server. */
const w = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/collections/${name}`, args).then((v) => { touch(...COLLECTIONS); return v })) as unknown as (typeof own)[K]
export const collections = q('collections')
export const shelf = q('shelf')
export const collectionOf = q('collectionOf')
export const putCollection = w('putCollection')
export const removeCollection = w('removeCollection')
export const collect = w('collect')
export const orderLaps = w('orderLaps')
export const looked = w('looked')
