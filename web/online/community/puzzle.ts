// Stands in for src/community/api/puzzle.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/puzzle'
import { ask } from '../wire'

export * from '../../src/community/api/puzzle'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/puzzle/${name}`, args)) as unknown as (typeof own)[K]
export const waiting = q('waiting')
export const puzzle = q('puzzle')
export const guess = q('guess')
export const puzzleDays = q('puzzleDays')
