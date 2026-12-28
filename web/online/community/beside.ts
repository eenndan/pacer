// Stands in for src/community/api/beside.ts in the online build: the server is asked.
import type * as own from '../../src/community/api/beside'
import { ask } from '../wire'

export const beside = ((...args: unknown[]) => ask('community/beside/beside', args)) as unknown as typeof own.beside
