// WEB-172: the tracks the user saved (studio/track_db.py): a start/finish line and sector lines of his own, by which every later recording
// at that place is timed. One record each in the social store, `circuit:<name>`, beside what is shared but never in it: they have the place.
// The scan worker reads them by itself (worker/saved.ts). What names a track elsewhere (the recordings, the best times) is renamed with it.

import { DETECT_RADIUS_M, equirectMetres, SEED, type TrackSeed } from '../analysis/track'
import { change, get, getAll, type Write } from './db'
import type { PbRecord } from './pbs'
import type { CachedSession, SessionRecord } from './sessions'
import { layouts } from '../social/layouts'
import { plainText } from '../social/outside'

export interface Circuit extends TrackSeed { savedAt: number }
export interface CircuitRec { id: string; circuit: Circuit }
export const CIRCUITS = IDBKeyRange.bound('circuit:', 'circuit:\uffff'), NAME_MAX = 60
const idOf = (name: string): string => `circuit:${name}`
export const builtIn = (name: string): boolean => SEED.some((t) => t.name === name)
/** WEB-187: nothing that nobody sees, by which two names look one, and which a restore would not take (social/backupCheck.ts). */
export const tidyName = (s: string): string => plainText(plainText(s).replace(/\s+/g, ' ').slice(0, NAME_MAX))

/** By name, as the desktop's Tracks dialog lists them. */
export const circuits = (): Promise<Circuit[]> => getAll<CircuitRec>('social', CIRCUITS).then((l) => l.map((r) => r.circuit).sort((a, b) => a.name.localeCompare(b.name)))

/** Says no in words that are shown. */
export class NoTrack extends Error {}

/** track_db.save_track: refused over a track of that name somewhere else; at the same place it takes the older one's. */
export async function saveCircuit(c: TrackSeed, own: (all: SessionRecord[]) => SessionRecord | undefined): Promise<'saved' | 'replaced'> {
  const far = ([lat, lon]: readonly [number, number]): boolean => equirectMetres(lat, lon, c.centroid[0], c.centroid[1]) > DETECT_RADIUS_M
  // WEB-184: a deleted track's recordings and best keep its name: another circuit under it would be judged against them. WEB-187: where they
  // are is what their row says, or else their kept Session; off the store before the change, which cannot wait for it.
  const drove = async (r: SessionRecord): Promise<readonly [number, number] | undefined> => {
    if (r.earth?.start) return r.earth.start[0]
    const raw = r.cached ? (await get<CachedSession>('cache', r.id))?.session.raw : undefined, k = (raw?.lat.length ?? 0) >> 1
    return raw?.lat[k] ? [raw.lat[k]!, raw.lon[k]!] : undefined
  }
  let there: 'here' | 'far' | 'unknown' | '' = ''
  if (!SEED.some((t) => t.name === c.name)) {
    const all = await getAll<SessionRecord>('sessions'), rows = all.filter((r) => r.track === c.name)
    if (rows.length) there = 'unknown'
    else if (await get('pbs', c.name)) there = 'unknown'
    if (rows.includes(own(all)!)) there = 'here'
    for (const r of there === 'unknown' ? rows : []) { const at = await drove(r); if (at) { there = far(at) ? 'far' : 'here'; break } }
  }
  let did: 'saved' | 'replaced' = 'saved'
  await change(['social'], [['social', idOf(c.name)]], (was?: CircuitRec) => {
    const known: TrackSeed | undefined = was?.circuit ?? SEED.find((t) => t.name === c.name)
    if (!known && there === 'unknown') throw new NoTrack(`Your library still goes by “${c.name}”, a track that was deleted, and does not say where that was. Choose another name.`)
    if (known ? far(known.centroid) : there === 'far') throw new NoTrack(`“${c.name}” is already saved for a different circuit. Choose another name.`)
    // SRV-100: one name for two layouts would be one best time for both.
    if (known?.shape && c.shape && layouts(known.shape, c.shape, 'said') === 'other') throw new NoTrack(`“${c.name}” is another layout at this place. Give this one a name of its own, such as “${c.name} short”.`)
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
  await change(['social', 'sessions', 'pbs'], [['social', idOf(old)], ['social', idOf(name)], ['sessions', null], ['pbs', old], ['pbs', name], ['social', `focus:${old}`]], (was?: CircuitRec, taken?: CircuitRec, all: SessionRecord[] = [], pb?: PbRecord, other?: PbRecord, focus?: { id: string; track: string }): Write[] => {
    if (!was) throw new NoTrack(`There is no saved track “${old}” any more.`)
    // One that a recording or a best time still goes by would swallow this one's history, too.
    if (taken || builtIn(name) || other || all.some((r) => r.track === name)) throw new NoTrack(`“${name}” is in use by another track. Choose another name.`)
    return [{ store: 'social', del: was.id }, { store: 'social', put: { id: idOf(name), circuit: { ...was.circuit, name } } },
      ...all.filter((r) => r.track === old).map((r): Write => ({ store: 'sessions', put: { ...r, track: name } })), ...(pb ? [{ store: 'pbs' as const, del: old }, { store: 'pbs' as const, put: { ...pb, track: name } }] : []),
      ...(focus ? [{ store: 'social' as const, del: focus.id }, { store: 'social' as const, put: { ...focus, id: `focus:${name}`, track: name } }] : [])]   // WEB-210: the corners in focus there
  })
  return name
}

/** track_db.remove_track: recordings keep their times and its name; the next one there is not known by it. */
export const removeCircuit = (name: string): Promise<void> => change(['social'], [], () => [{ store: 'social', del: idOf(name) }])
export const putCircuit = (c: Circuit): Promise<void> => change(['social'], [], () => [{ store: 'social', add: { id: idOf(c.name), circuit: c } }])
