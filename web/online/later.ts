// Stands in for src/social/later.ts in the online build: a sample whose days go by is not in it. A backup of the app that has one is read past it (src/social/backup.ts).
import type { Clock } from '../src/social/sampleEpoch'

export const readClock = (_: unknown): Clock | null => null
export const joinClock = (_file: Clock, _days: Clock, _now: number): void => {}
