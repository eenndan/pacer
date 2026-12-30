import type { Lap, Session } from '../contracts'
/** SRV-103: whether a lap was driven in the same weather and on the same road as the best one, where the day changed meanwhile (alike.ts): only then is it of a usual lap. */
export const likeBest = (s: Pick<Session, 'days'>, l: Pick<Lap, 'n'>): boolean => !s.days || s.days.of.includes(l.n)
