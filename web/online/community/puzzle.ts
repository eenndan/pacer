// Stands in for src/community/api/puzzle.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/puzzle'
import { touch } from '../../src/community/store'
import { who } from '../seen'
import { ask } from '../wire'

export * from '../../src/community/api/puzzle'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/puzzle/${name}`, args)) as unknown as (typeof own)[K]
/** This page's lists ask again at once; the others' hear of it from the server. */
const w = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/puzzle/${name}`, args).then((v) => { touch(...['guesses']); return v })) as unknown as (typeof own)[K]
export const waiting = q('waiting')
export const puzzle = q('puzzle')
/** Signed out it is told as well, and kept nowhere: "Show the answer" asked for an address (SRV-101). */
export const guess: (typeof own)['guess'] = (id, g) => (who() ? w('guess')(id, g) : ask('community/puzzle/answer', [id, g]))
export const puzzleDays = q('puzzleDays')
