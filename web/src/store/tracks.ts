// WEB-172: the tracks the user saved (studio/track_db.py): a start/finish line and sector lines of his own, by which every later recording
// at that place is timed. One record each in the social store, `circuit:<name>`, beside what is shared but never in it: they have the place.
// The scan worker reads them by itself (worker/saved.ts). What names a track elsewhere (the recordings, the best times) is renamed with it.

import { DETECT_RADIUS_M, equirectMetres, SEED, type TrackSeed } from '../analysis/track'
import { change, getAll, type Write } from './db'
import type { PbRecord } from './pbs'
import type { SessionRecord } from './sessions'

export interface Circuit extends TrackSeed { savedAt: number }
export interface CircuitRec { id: string; circuit: Circuit }
export const CIRCUITS = IDBKeyRange.bound('circuit:', 'circuit:\uffff'), NAME_MAX = 60
const idOf = (name: string): string => `circuit:${name}`
export const builtIn = (name: string): boolean => SEED.some((t) => t.name === name)
export const tidyName = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)

/** By name, as the desktop's Tracks dialog lists them. */
export const circuits = (): Promise<Circuit[]> => getAll<CircuitRec>('social', CIRCUITS).then((l) => l.map((r) => r.circuit).sort((a, b) => a.name.localeCompare(b.name)))

/** Says no in words that are shown. */
export class NoTrack extends Error {}

/** track_db.save_track: refused over a track of that name somewhere else; at the same place it takes the older one's. */
export async function saveCircuit(c: TrackSeed): Promise<'saved' | 'replaced'> {
  let did: 'saved' | 'replaced' = 'saved'
  await change(['social', 'sessions'], [['social', idOf(c.name)], ['sessions', null]], (was?: CircuitRec, all: SessionRecord[] = []) => {
    const there: TrackSeed | undefined = was?.circuit ?? SEED.find((t) => t.name === c.name)
    const far = ([lat, lon]: readonly [number, number]): boolean => equirectMetres(lat, lon, c.centroid[0], c.centroid[1]) > DETECT_RADIUS_M
    // WEB-184: a deleted track's recordings and best keep its name: another circuit under it would be judged against them.
    if (there ? far(there.centroid) : all.some((r) => r.track === c.name && r.earth?.start && far(r.earth.start[0]))) throw new NoTrack(`“${c.name}” is already saved for a different circuit. Choose another name.`)
    if (was) did = 'replaced'
    return [{ store: 'social', put: { id: idOf(c.name), circuit: { ...c, savedAt: Date.now() } } satisfies CircuitRec }]
  })
  return did
}

/** track_db.rename_track, and what the library and the best times are listed under with it. */
export async function renameCircuit(old: string, typed: string): Promise<string> {
  const name = tidyName(typed)
  if (!name) throw new NoTrack('A track name cannot be blank.')
  if (name === old) return name
  if (builtIn(old)) throw new NoTrack(`“${old}” is a track Pacer knows by itself: it keeps its name.`)
  await change(['social', 'sessions', 'pbs'], [['social', idOf(old)], ['social', idOf(name)], ['sessions', null], ['pbs', old], ['pbs', name]], (was?: CircuitRec, taken?: CircuitRec, all: SessionRecord[] = [], pb?: PbRecord, other?: PbRecord): Write[] => {
    if (!was) throw new NoTrack(`There is no saved track “${old}” any more.`)
    // One that a recording or a best time still goes by would swallow this one's history, too.
    if (taken || builtIn(name) || other || all.some((r) => r.track === name)) throw new NoTrack(`“${name}” is in use by another track. Choose another name.`)
    return [{ store: 'social', del: was.id }, { store: 'social', put: { id: idOf(name), circuit: { ...was.circuit, name } } },
      ...all.filter((r) => r.track === old).map((r): Write => ({ store: 'sessions', put: { ...r, track: name } })), ...(pb ? [{ store: 'pbs' as const, del: old }, { store: 'pbs' as const, put: { ...pb, track: name } }] : [])]
  })
  return name
}

/** track_db.remove_track: recordings keep their times and its name; the next one there is not known by it. */
export const removeCircuit = (name: string): Promise<void> => change(['social'], [], () => [{ store: 'social', del: idOf(name) }])
export const putCircuit = (c: Circuit): Promise<void> => change(['social'], [], () => [{ store: 'social', add: { id: idOf(c.name), circuit: c } }])
