// Of what is long where many drive, as much as a page shows (SRV-81). Here everything is in this browser and is cut; online the server is asked for that much (web/online/boardFew.ts).
import { api } from '../social/api'
import type { Regular, Track, User, UserProfile } from '../social/contracts'
import { score } from '../social/score'
import { cut } from './cut'
import { daysOf } from '../clubs/rules'
import { firstOf, nearBy, OTHERS, placeOf } from './layout'
import type { Found, Here, VersusPage } from './rows'

const PAIRS = 12, NAMES = 6
/** Two drivers at the tracks they share, a page at a time; the score is of all of them. */
export async function versusPage(a: string, b: string, cursor: string | null): Promise<VersusPage> {
  const { tracks, ...who } = await api.versus(a, b)
  return { ...who, total: tracks.length, won: score(tracks), ...cut(tracks, cursor, PAIRS) }
}
/** The first few drivers and tracks of that name, and how many there are. */
export async function found(text: string): Promise<Found> {
  const { drivers, tracks } = await api.search(text)
  return { drivers: drivers.slice(0, NAMES), tracks: tracks.slice(0, NAMES), total: drivers.length + tracks.length }
}
/** Drivers alone; an empty text has everybody. */
export const drivers = async (text: string): Promise<UserProfile[]> => (await api.search(text)).drivers
/** And no more than who they are. */
export const people = async (text: string): Promise<User[]> => (await drivers(text)).map((d) => d.user)
/** Who drives there most. */
export const regulars = async (track: string): Promise<Regular[]> => (await api.regulars(track)).slice(0, NAMES)
/** The clubs at home there or with a day planned there, and the other layouts of the place. What a club tells its people is only online. */
export async function here({ id, name, country }: Track): Promise<Here> {
  const [clubs, tracks, { daysIn }] = await Promise.all([api.clubs(), api.tracks(), import('../clubs/records')]), place = placeOf(name)
  const all = await Promise.all(clubs.filter((c) => !c.hidden).map(async (club) => ({ club, days: daysOf(id, await daysIn(club.id)).map((on) => ({ on })) })))
  return { clubs: all.filter((k) => k.days.length || k.club.homeTrack?.id === id).sort((a, b) => Number(!!b.days.length) - Number(!!a.days.length) || Number(b.club.member) - Number(a.club.member) || b.club.members - a.club.members).slice(0, 3),
    others: !place ? [] : tracks.filter((t) => t.id !== id && nearBy(t.country, country) && firstOf(t.name) === firstOf(name) && placeOf(t.name) === place).slice(0, OTHERS) }
}
