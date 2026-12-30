// What a lap can be compared with (WEB-98, WEB-100): the record of its class at its track (WEB-121: the one Home's
// card and the Records page name; a rental against a shifter says nothing), one of the user's own shared laps there, or a lap of the open recording, never shared. The lap's page and its analysis (WEB-102) share it.

import { useMemo } from 'preact/hooks'
import { store } from '../app/store'
import type { Aligned } from '../compare/types'
import type { Lap, Session } from '../contracts'
import { boardNear } from '../boards/places'
import { api } from './api'
import { driver, knownLap, postOf, sawLap } from './kept'
import type { LapPost, LapStanding, LapTelemetry, Track, User, UserProfile } from './contracts'
import { telemetryOfLap, traceOfLap } from './fromSession'
import { sectorsOf } from './maths'
import { lapOf, trackOf } from './mine'
import { day, useAsync } from './ui'

export type Ref = Pick<LapPost, 'id' | 'lapTimeS' | 'sectorsS' | 'trace'> & { label: string; post?: LapPost; open?: [Session, Lap]; /** Set where `trace` was laid on the page's lap (`laidOn`): that lap's samples as fractions of this one, which its clip's times are read by. */ warp?: number[] }
/** The other lap place by place on the page's own (WEB-205): what is drawn, read and played beside it. */
export const laidOn = (r: Ref, { lap, warp }: Aligned): Ref => ({ ...r, trace: lap, warp })

/** The open recording's laps, quickest first; `sure`: it was shared to this track, or is known by its name. */
async function openLaps(post: LapPost): Promise<{ laps: Ref[]; sure: boolean }> {
  const { session: s } = store.get()
  if (!s || s.videoOnly) return { laps: [], sure: false }
  const [track, from] = await Promise.all([trackOf(s), lapOf(s, post)])
  const laps = s.laps.filter((l) => l.valid && l !== from).sort((a, b) => a.timeS - b.timeS).flatMap((l): Ref[] => {
    const trace = traceOfLap(s, l)
    return trace ? [{ id: `open-${l.n}`, lapTimeS: Math.round(l.timeS * 1000) / 1000, sectorsS: sectorsOf(trace), trace, label: `Lap ${l.n}`, open: [s, l] }] : []
  })
  return { laps, sure: track === post.track.id || s.track.name === post.track.name }
}

export interface Refs {
  post: LapPost
  /** The track's, which its corners are numbered on (cornerWork.ts). */
  outline: Track['outline']
  /** Of the lap's class there. */
  record: Ref | null
  /** The lap is the quickest of any class there. */
  first: boolean
  mine: Ref[]
  open: { laps: Ref[]; sure: boolean }
  isMine: boolean
  /** The challenges it counts in (WEB-126). */
  counts: LapStanding[]
  me: User | null
  /** Its driver, where that is somebody else (WEB-178: followed from the lap's page). */
  who: UserProfile | null
}

const refOf = (p: LapPost, label: string): Ref => ({ id: p.id, lapTimeS: p.lapTimeS, sectorsS: p.sectorsS, trace: p.trace, label, post: p })

/** `first` has the lap itself, two rounds of questions before the rest; `most` all but the lap that holds the record, one round before: what is pressed under the picture needs no more (SRV-99). */
export async function loadRefs(id: string, first?: (post: LapPost) => void, most?: (d: Refs) => void): Promise<Refs> {
  // From a list one knows the lap already: it is shown as it was there, and what goes by its track is asked beside its newest and not after it (SRV-96).
  const had = first && knownLap(id), rest = (p: LapPost) => Promise.all([api.track(p.track.id), api.recordBook(p.track.id), api.myLaps(p.track.id), api.me(), openLaps(p), api.challengesOf(id).catch(() => []), driver(p.author.handle).catch(() => null)])
  if (had) first(had)
  const asked = had && rest(had)
  asked?.catch(() => {})   // the lap's own answer says what is wrong
  const post = await postOf(id)
  sawLap(post)
  first?.(post)
  const [track, book, shared, me, open, counts, who] = await (asked && post.track.id === had!.track.id ? asked : rest(post))
  const d: Refs = { post, outline: track.track.outline, record: null, first: track.record?.id === post.id, open, me, counts, isMine: me?.id === post.author.id, who: me?.id === post.author.id ? null : who,
    mine: shared.filter((p) => p.id !== post.id).map((p) => refOf(p, day(p.createdAt))) }
  const best = book[0]?.classes.find((c) => c.vehicleClass === post.vehicleClass)?.lap
  if (!best || best.id === post.id) return { ...d, record: best ? refOf(post, post.author.name) : null }
  most?.(d)
  // To whoever has the page already it is one lap less to be held to, and no fault of this one.
  const record = await api.post(best.id).catch((e: unknown) => { if (most) return null; throw e })
  return { ...d, record: record && refOf(record, record.author.name) }
}

/** A lap of somebody else's that the address names (WEB-112, from two drivers head to head): any lap of the same track.
 *  `wait`: it is asked for and not here yet, so nothing is drawn against the record meanwhile. */
export function useOther(d: Refs | null, vs: string | null): { other: Ref | null; wait: boolean } {
  const id = d && vs && vs !== d.post.id && vs !== d.record?.id && !vs.startsWith('open-') && !d.mine.some((p) => p.id === vs) ? vs : null
  const got = useAsync(async () => ({ id, other: id ? await api.post(id).catch(() => null) : null }), [id])
  const post = got.data?.id === id ? got.data.other : null
  const other = useMemo(() => (post && post.track.id === d!.post.track.id ? refOf(post, post.author.name) : null), [post])
  return { other, wait: !!id && got.data?.id !== id }
}

/** For a reader with no lap there (WEB-178): the record of its class, or beside the record itself the next driver's best. */
export async function bestBeside(d: Refs): Promise<Ref | null> {
  if (d.record && d.record.id !== d.post.id) return d.record
  const next = (await boardNear(d.post.track.id, { vehicleClass: d.post.vehicleClass }, { first: 2, bare: true })).rows.find((e) => e.post.author.id !== d.post.author.id)
  return next ? refOf(await api.post(next.post.id), next.post.author.name) : null
}

/** The one the address names, among the user's own and the open recording's; and what is shown: it, or else
 *  the record (an address naming any other: that recording is closed, say). */
export function chosen(d: Refs | null, vs: string | null, other: Ref | null): { picked: Ref | null; vs: Ref | null } {
  const picked = d && vs ? [...d.mine, ...d.open.laps].find((p) => p.id === vs) ?? null : null
  return { picked, vs: picked ?? other ?? (d?.record && d.record.id !== d.post.id ? d.record : null) }
}

export const telemetryOf = async (r: Ref): Promise<LapTelemetry> => (r.open ? telemetryOfLap(...r.open) : null) ?? (r.post ? api.telemetry(r.id) : r.trace)
