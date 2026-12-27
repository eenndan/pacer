// Stands in for src/clubs/records.ts in the online build: what a club's people keep is the server's, so every member has the same. It asks again who writes,
// and takes the week and the writer from itself. `touch` says so on this page; the others are told (live.ts).
import type * as own from '../src/clubs/records'
import { touch } from '../src/community/store'
import { ask } from './wire'

type Own = typeof own
const say = async (list: string, name: string, ...args: unknown[]): Promise<void> => { await ask(`more/clubs/${name}`, args); touch(list) }

export const daysIn: Own['daysIn'] = (club) => ask('more/clubs/days', [club])
export const putDay: Own['putDay'] = ({ club, day, title, time }, key) => say('club-days', 'planDay', club, { day, title, time }, key)
export const dropDay: Own['dropDay'] = (id) => say('club-days', 'drop', id)

export const comingIn: Own['comingIn'] = (club) => ask('more/clubs/coming', [club])
export const come: Own['come'] = (day, _by, yes) => say('club-days', 'come', day, yes)

export const wordsIn: Own['wordsIn'] = (club) => ask('more/clubs/words', [club])
export const putWord: Own['putWord'] = ({ club, text }, key) => say('club-words', 'tellAll', club, text, key)
export const dropWord: Own['dropWord'] = (id) => say('club-words', 'drop', id)

export const notesIn: Own['notesIn'] = (club) => ask('more/clubs/notes', [club])
export const putNote: Own['putNote'] = ({ club, track, vehicleClass, corner, text }, key) => say('club-notes', 'pinNote', club, { track, vehicleClass, corner, text }, key)
export const dropNote: Own['dropNote'] = (id) => say('club-notes', 'drop', id)

export const cornerIn: Own['cornerIn'] = async (club, week) => (await ask<own.KeptCorner | null>('more/clubs/corner', [club, week])) ?? undefined
export const putCorner: Own['putCorner'] = (club, _week, x) => say('club-corners', 'chooseCorner', club, x && { track: x.track, vehicleClass: x.vehicleClass, corner: x.corner })

export const coverIn: Own['coverIn'] = (club) => ask('more/clubs/cover', [club])
export const putCover: Own['putCover'] = (club, _by, track) => say('club-covers', 'setCover', club, track)

/** They went with the club. */
export const dropAll: Own['dropAll'] = async () => {}
