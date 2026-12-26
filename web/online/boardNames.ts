// Stands in for src/boards/names.ts in the online build.
import type * as own from '../src/boards/names'
import { ask } from './wire'

export type { Named } from '../src/boards/names'
export const trackNames: typeof own.trackNames = () => ask('more/boards/names')
