// When a club drives next, in one sentence for an invitation (SRV-98): an invited friend came for exactly that, and the club's page tells it to its drivers alone. It is written into the words that
// a member sends, who reads them first and can take it out: the page opens to nobody, and the link carries nothing that would have to be taken back.
import type { ClubPosts } from '../src/community/types'
import type { RaceHeads } from '../src/clubs/race'
import { meetOf } from '../src/clubs/rules'
import { isoOf, over } from '../src/days/when'
import { LANG } from '../src/kit/lang'
import { ask } from './wire'

/** Its name as somebody signed out is told it, or none: the club's people know of a track that only one of them drove, and it goes no further. */
const known = (id: string): Promise<string | undefined> => fetch('/api/social/track', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: id }) }).then((r) => r.json()).then((r: { value?: { track: { name: string } } }) => r.value?.track.name, () => undefined)

/** Null: there is no such day. What did not come is left out, and the rest is said. */
export async function nextDay(club: string): Promise<string | null> {
  const today = isoOf(Date.now()), or = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null)
  const [posts, races, days] = await Promise.all([or(ask<ClubPosts>('more/clubs/posts', [club])), or(ask<RaceHeads>('more/races/of', [club, null, today])), or(ask<{ day: string }[]>('more/clubs/days', [club]))])
  // Of one date what is asked about comes first: its hour and who comes are that day's and not a race's beside it.
  const all: { on: string; at?: string | null; id?: string; race?: string; come?: number }[] = [
    ...[...posts?.ahead ?? [], ...posts?.items ?? []].flatMap(({ day: d }) => (d && !over(d.on, d.at) ? [{ on: d.on, at: d.at, id: d.track?.id, come: d.yes }] : [])),
    ...[...races?.ahead ?? [], ...races?.items ?? []].flatMap((r) => (r.on >= today && !r.final ? [{ on: r.on, race: r.title }] : [])),
    ...(days ?? []).flatMap((d) => { const m = meetOf(d.day); return m && m.to >= today ? [{ on: m.from < today ? today : m.from, id: m.track }] : [] })]
  const n = all.sort((a, b) => a.on.localeCompare(b.on))[0]
  if (!n) return null
  const at = new Date(`${n.on}T12:00:00`), track = n.id && await known(n.id), day = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long', ...(at.getTime() - Date.now() > 180 * 864e5 ? { year: 'numeric' } : {}) }).format(at)
  return `${n.race ? `The next race, ${n.race}, is` : 'We drive next'} on ${day}${n.at ? `, ${n.at}` : ''}${track ? `, at ${track}` : ''}.${n.come ? ` ${n.come} ${n.come === 1 ? 'comes' : 'come'} so far.` : ''}`
}
