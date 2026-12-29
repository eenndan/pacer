// Stands in for src/community/api/duels.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/duels'
import { ask } from '../wire'

export * from '../../src/community/api/duels'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/duels/${name}`, args)) as unknown as (typeof own)[K]
export const duels = q('duels')
export const duel = q('duel')
export const askDuel = q('askDuel')
export const answerDuel = q('answerDuel')
export const dropDuel = q('dropDuel')
export const grounds = q('grounds')
export const duelTalk = q('duelTalk')
export const sayInDuel = q('sayInDuel')
export const unsayInDuel = q('unsayInDuel')
