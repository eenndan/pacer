// Stands in for src/clubs/records.ts in the online build: what a club's people keep is the server's, so every member has the same. It asks again who writes,
// and takes the week and the writer from itself. `touch` says so on this page; the others are told (live.ts).
import type * as own from '../src/clubs/records'
import { touch } from '../src/community/store'
import type { LapPost } from '../src/social/contracts'
import { ask } from './wire'

type Own = typeof own
const say = async (list: string, name: string, ...args: unknown[]): Promise<void> => { await ask(`more/clubs/${name}`, args); touch(list) }

/** The club's, and the reader's copies of friends' laps out of files, which are theirs alone. */
export const postsOf: Own['postsOf'] = async (club, r) => [...await lapsIn(club, r.id), ...r.posts.filter((p) => p.source)]
/** One page asks several times over as it opens: the same answer for a moment. */
let last: { of: string; at: number; laps: Promise<LapPost[]> } | null = null
function lapsIn(club: string, who: string): Promise<LapPost[]> {
  const of = `${who} ${club}`
  if (last?.of !== of || Date.now() - last.at > 5000) { const laps = ask<LapPost[]>('more/clubs/laps', [club]); last = { of, at: Date.now(), laps }; laps.catch(() => (last = null)) }
  return last.laps
}

export const daysIn: Own['daysIn'] = (club) => ask('more/clubs/days', [club])
export const putDay: Own['putDay'] = ({ club, day, title }) => say('club-days', 'planDay', club, { day, title })
export const dropDay: Own['dropDay'] = (id) => say('club-days', 'drop', id)

export const notesIn: Own['notesIn'] = (club) => ask('more/clubs/notes', [club])
export const putNote: Own['putNote'] = ({ club, track, vehicleClass, corner, text }) => say('club-notes', 'pinNote', club, { track, vehicleClass, corner, text })
export const dropNote: Own['dropNote'] = (id) => say('club-notes', 'drop', id)

export const cornerIn: Own['cornerIn'] = async (club, week) => (await ask<own.KeptCorner | null>('more/clubs/corner', [club, week])) ?? undefined
export const putCorner: Own['putCorner'] = (club, _week, x) => say('club-corners', 'chooseCorner', club, x && { track: x.track, vehicleClass: x.vehicleClass, corner: x.corner })

export const coverIn: Own['coverIn'] = (club) => ask('more/clubs/cover', [club])
export const putCover: Own['putCover'] = (club, _by, track) => say('club-covers', 'setCover', club, track)

/** They went with the club. */
export const dropAll: Own['dropAll'] = async () => {}
