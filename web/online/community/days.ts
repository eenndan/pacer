// Stands in for src/community/api/days.ts in the online build: what the server answers is asked of it. The server knows no clock but its own, so the reader's
// midnights go along, and a day that is only found is called what the reader's calendar calls it.
import type * as own from '../../src/community/api/days'
import type { DayCard, DayNear, DayPage } from '../../src/community/types'
import { isoOf, starts } from '../../src/days/when'
import { ask } from '../wire'

export const DAYS = ['days'] as const
const q = <T>(name: string, ...args: unknown[]): Promise<T> => ask<T>(`community/days/${name}`, args)
const named = <T extends DayCard>(d: T): T => (d.made ? d : { ...d, date: isoOf(d.from) })
export const days: typeof own.days = async () => (await q<DayCard[]>('days', starts())).map(named)
export const day: typeof own.day = async (id, key) => named(await q<DayPage>('day', id, key))
export const dayNear: typeof own.dayNear = async (at = {}) => { const d = await q<DayNear | null>('dayNear', starts(), at); return d && named(d) }
export const makeDay: typeof own.makeDay = (trackId, from, to) => q('makeDay', { trackId, from, to, date: isoOf(from) })
export const joinDay: typeof own.joinDay = (id, yes = true, key) => q('joinDay', id, yes, key)
export const askToDay: typeof own.askToDay = (id, handles) => q('askToDay', id, handles)
export const dayLink: typeof own.dayLink = (id) => q('dayLink', id)
export const putInDay: typeof own.putInDay = (id, lap, on) => q('putInDay', id, lap, on)
export const dayTalk: typeof own.dayTalk = (id) => q('dayTalk', id)
export const sayInDay: typeof own.sayInDay = (id, text, key) => q('sayInDay', id, text, key)
export const unsayInDay: typeof own.unsayInDay = (word) => q('unsayInDay', word)
/** Activity has it from the server. */
export const dayNews: typeof own.dayNews = async () => []
