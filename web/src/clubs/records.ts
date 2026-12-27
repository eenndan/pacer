// What a club's people keep beside its laps (WEB-256): in this browser; the online build asks the server for the same (web/online/clubs.ts), so that every
// member has it. Small records that name ids; who may write one, and who sees whose, is data.ts's.
import { collection, newId } from '../community/store'
import type { ClubComing } from '../community/types'
import type { User, VehicleClass } from '../social/contracts'

interface Base { id: string; by: string; at: number; /** From a server: whoever that is, for one with no lap is in none of what the page has read. */ who?: User }
export interface KeptDay extends Base { club: string; day: string; title?: string; /** "09:30". */ time?: string; /** So many were told of it. */ told?: number }
export interface KeptWord extends Base { club: string; text: string; told?: number }
interface KeptComing extends Base { day: string; yes: boolean }
export interface KeptCorner extends Base { club: string; week: number; track: string; vehicleClass: VehicleClass; corner: number }
export interface KeptNote extends Base { club: string; track: string; vehicleClass: VehicleClass; corner: number; text: string }
interface KeptCover extends Base { track: string }
const days = collection<KeptDay>('club-days'), corners = collection<KeptCorner>('club-corners'), notes = collection<KeptNote>('club-notes'), covers = collection<KeptCover>('club-covers'), words = collection<KeptWord>('club-words'), coming = collection<KeptComing>('club-coming')

export const daysIn = async (club: string): Promise<KeptDay[]> => (await days.list()).filter((d) => d.club === club)
export const putDay = (d: Omit<KeptDay, 'id' | 'at'>, key?: string): Promise<void> => days.put({ id: newId('cd', key), at: Date.now(), ...d })
export const dropDay = (id: string): Promise<void> => days.remove(id)

/** Who comes, by the day's id. In this browser there is only the reader's own answer. */
export const comingIn = async (club: string): Promise<Record<string, ClubComing>> => { const [d, all] = await Promise.all([daysIn(club), coming.list()]); return Object.fromEntries(d.map((x) => { const own = all.find((g) => g.day === x.id); return [x.id, { yes: [], nos: own?.yes === false ? 1 : 0, ...(own ? { me: own.yes } : {}) }] })) }
export const come = (day: string, by: string, yes: boolean | null): Promise<void> => (yes === null ? coming.remove(`${day}|${by}`) : coming.put({ id: `${day}|${by}`, by, at: Date.now(), day, yes }))

/** What its maker says to everybody in it, the newest first. */
export const wordsIn = async (club: string): Promise<KeptWord[]> => (await words.list()).filter((w) => w.club === club).sort((a, b) => b.at - a.at)
export const putWord = (w: Omit<KeptWord, 'id' | 'at'>, key?: string): Promise<void> => words.put({ id: newId('cw', key), at: Date.now(), ...w })
export const dropWord = (id: string): Promise<void> => words.remove(id)

export const notesIn = async (club: string): Promise<KeptNote[]> => (await notes.list()).filter((n) => n.club === club)
export const putNote = (n: Omit<KeptNote, 'id' | 'at'>, key?: string): Promise<void> => notes.put({ id: newId('cn', key), at: Date.now(), ...n })
export const dropNote = (id: string): Promise<void> => notes.remove(id)

export const cornerIn = (club: string, week: number): Promise<KeptCorner | undefined> => corners.get(`${club}|${week}`)
export const putCorner = (club: string, week: number, x: Pick<KeptCorner, 'by' | 'track' | 'vehicleClass' | 'corner'> | null): Promise<void> => (x ? corners.put({ id: `${club}|${week}`, at: Date.now(), club, week, ...x }) : corners.remove(`${club}|${week}`))

export const coverIn = async (club: string): Promise<string | null> => (await covers.get(club))?.track ?? null
export const putCover = (club: string, by: string, track: string): Promise<void> => covers.put({ id: club, by, at: Date.now(), track })

/** All that `by` kept of it: the club is closed. */
export async function dropAll(club: string, by: string): Promise<void> {
  const [d, n, c, w, g] = await Promise.all([daysIn(club), notesIn(club), corners.list(), wordsIn(club), coming.list()]), ids = (all: readonly Base[]) => all.filter((x) => x.by === by).map((x) => x.id)
  await Promise.all([days.remove(...ids(d)), words.remove(...ids(w)), coming.remove(...ids(g.filter((x) => d.some((y) => y.id === x.day)))), notes.remove(...ids(n)), corners.remove(...ids(c.filter((x) => x.club === club))), covers.remove(club)])
}
