// Stands in for src/community/scenes.ts in the online build: nobody here is invented, so nobody plays a part.
import type { Moment } from '../src/community/scenes'

export * from '../src/community/scenes'
export const play = async (): Promise<Moment<never>[]> => []
export const worldOf = (): Promise<never> => Promise.reject(new Error('There is no sample here.'))
export const soonest = (): void => {}
