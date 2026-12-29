import type { Session } from '../contracts'
/** The corner of a recording at a place of the lap, a part of it. Pure. */
export const numberAt = (c: NonNullable<Session['corners']>, f: number): number | undefined => c.list.find((x) => f * c.refDistM >= x.startDist - 5 && f * c.refDistM <= x.endDist + 5)?.n
