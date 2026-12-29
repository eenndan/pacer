// Of what is long where many drive, as much as a page shows (SRV-81). Here everything is in this browser and is cut; online the server is asked for that much (web/online/boardFew.ts).
import { api } from '../social/api'
import type { Regular, Track, User, UserProfile } from '../social/contracts'
import { score } from '../social/score'
import { cut } from './cut'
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
/** The clubs at home there, and the other layouts of the place. Days are told online alone, where others are who could come. */
export async function here({ id, name, country }: Track): Promise<Here> {
  const [clubs, tracks] = await Promise.all([api.clubs(), api.tracks()]), place = placeOf(name)
  return { clubs: clubs.filter((c) => !c.hidden && c.homeTrack?.id === id).sort((a, b) => Number(b.member) - Number(a.member) || b.members - a.members).slice(0, 3).map((club) => ({ club })),
    others: !place ? [] : tracks.filter((t) => t.id !== id && nearBy(t.country, country) && firstOf(t.name) === firstOf(name) && placeOf(t.name) === place).slice(0, OTHERS) }
}
