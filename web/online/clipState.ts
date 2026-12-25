// Stands in for src/social/clipState.ts: a video on its way to the server is still being made, for whoever looks at its lap.
import * as own from '../src/social/clipState'
import { on, sending } from './sends'

export * from '../src/social/clipState'
export const isMaking = (id: string): boolean => own.isMaking(id) || !!sending(id)
export const fractionOf = (id: string): number | null => sending(id)?.fraction ?? own.fractionOf(id)
export const anyMaking = (): boolean => own.anyMaking() || on.size > 0
