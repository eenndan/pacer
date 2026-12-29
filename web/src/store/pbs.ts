// Personal bests per track (WEB-20): the best clean lap ever, with its date and session id.
// Only NAMED tracks keep a PB: an unknown track's line is a heuristic that can move between
// two sessions of the same circuit, so a "PB" there could compare different laps.
// WEB-113.17: beside it, one small row per recording timed there, which is what the report's lap card
// reads its "NEW PB" from (pbMark.ts). A chunk of its own, fetched when a session has been kept.

import type { Session } from '../contracts'
import { store } from '../app/store'
import { openMsOf } from '../analysis/open'
import { degraded } from '../analysis/timing'
import { change, get, getAll } from './db'
import type { CachedSession, SessionRecord } from './sessions'

/** One recording's best at its track, as a later one is judged against it (studio/library.py's row). */
export interface PbRow {
  key: string
  timeS: number
  /** The first kept fix's GPS clock (epoch ms); 0: it has none, or only an older build saw it. */
  startMs: number
  /** Which way round the laps ran (focus.lap_rotation): 1 anticlockwise, −1 clockwise, 0 unknown. */
  way: number
  laps: number
  /** WEB-165: the files it was timed from, where they are known. */
  files?: string[]
  /** SRV-34: how far that time is known, ms (analysis/open.ts); absent: no more than any clock leaves open, or an older build's row. */
  openMs?: number
}

export interface PbRecord {
  track: string
  timeS: number
  date: number
  sessionId: string
  /** WEB-113.17: every recording timed at the track in this browser; absent on an older build's record. */
  rows?: PbRow[]
}

/** What the summary strip prints: a badge, or the standing PB and how far off it this session is. */
export type PbView = { kind: 'pb' } | { kind: 'behind'; bestS: number; gapS: number }

/** The session's best clean lap, null when it has none. */
export function cleanBest(session: Session): number | null {
  let best: number | null = null
  for (const l of session.laps) if (l.clean && l.valid && (best === null || l.timeS < best)) best = l.timeS
  return best
}

/** The session's row; null where its best may not stand as one (library.is_trustworthy, pb_moment_for). */
export function rowOf(s: Session): PbRow | null {
  const timeS = cleanBest(s)
  if (timeS === null || !s.track.name || s.track.provisional || !s.timing || degraded(s.timing)) return null
  const best = s.laps.find((l) => l.clean && l.valid && l.timeS === timeS), openMs = best ? openMsOf(s, best) : 0
  const turn = (s.corners?.list ?? []).reduce((a, c) => a + (c.direction === 'left' ? c.turnDeg : -c.turnDeg), 0)
  return { key: s.key, timeS, startMs: s.stats?.report?.wall ?? 0, way: Math.abs(turn) < 180 ? 0 : Math.sign(turn), laps: s.laps.filter((l) => l.valid).length, ...(s.raw?.chapterNames ? { files: s.raw?.chapterNames } : {}), ...(openMs ? { openMs } : {}) }
}

/** Two rows of one recording: the same GoPro number, started within 6 h (another chapter of it opened
 *  alone; a card's numbers come round again on another day). A row with no clock counts by its number. */
export const sameRecording = (a: PbRow, b: PbRow): boolean =>
  a.key === b.key && (!a.startMs || !b.startMs || Math.abs(a.startMs - b.startMs) <= 6 * 3600e3)

/** Rows for the sessions an older build kept at this track, once: from their cached Sessions, and the
 *  standing PB's own even where its Session is gone (with no clock then: it dates nothing). */
async function seed(prior: PbRecord, mineId: string): Promise<PbRow[]> {
  const rows: PbRow[] = []
  for (const r of await getAll<SessionRecord>('sessions')) {
    if (r.track !== prior.track || r.id === mineId || r.driver) continue
    const row = r.cached && rowOf((await get<CachedSession>('cache', r.id))?.session ?? ({ laps: [] } as unknown as Session))
    if (row) rows.push(row)
  }
  if (prior.sessionId !== mineId && !rows.some((r) => r.timeS === prior.timeS)) {
    rows.push({ key: prior.sessionId.split(':')[0]!, timeS: prior.timeS, startMs: 0, way: 0, laps: 0 })
  }
  return rows
}

/** What a session changes at its track: what the strip says of it, and the record as it is then (undefined: nothing is left of it). `was`: the
 *  rows there are; `kept`: the recordings, for the date of one whose best comes to stand. */
export function decide(session: Session, sessionId: string, date: number, prior: PbRecord | undefined, was: PbRow[], kept: SessionRecord[]): [PbView | null, PbRecord | undefined] {
  const track = session.track.name!, mineRow = rowOf(session), mine = mineRow?.timeS ?? null   // of an estimated clock it is no best
  // this open's row in place of the one an earlier open of the same files left
  // library.upsert (WEB-165): some of its chapters opened alone do not displace what all of them measured. WEB-172: whichever they are.
  const files = session.raw?.chapterNames, wall = session.stats?.report?.wall ?? 0, within = (a?: string[], b?: string[]) => !!a && !!b && a.every((f) => b.includes(f))
  const own = (r: PbRow) => r.key === session.key && (!r.startMs || r.startMs === wall || (sameRecording(r, { ...r, startMs: wall }) && (within(files, r.files) || within(r.files, files))))
  const whole = files && was.find((r) => own(r) && r.files && r.files.length > files.length && files.every((f) => r.files!.includes(f)))
  const rows = was.filter((r) => !own(r)), row = whole ?? mineRow
  // The best of the others: the standing one, unless it is this session's own from before; or a quicker recording it does not know.
  // WEB-172: or one that some of its chapters set, whose own row went when all of them were opened.
  const mineBefore = prior && (prior.sessionId === sessionId || (was.some((r) => own(r) && r.timeS === prior.timeS) && !kept.some((k) => k.id === prior.sessionId)))
  let best = prior && !mineBefore ? { timeS: prior.timeS, date: prior.date, sessionId: prior.sessionId } : null
  for (const r of rows) if (!best || r.timeS < best.timeS) {
    const rec = kept.find((k) => k.key === r.key && k.track === track && k.id !== sessionId && k.fastestS === r.timeS) ?? kept.find((k) => k.key === r.key && k.id !== sessionId)
    best = { timeS: r.timeS, date: rec?.date ?? r.startMs, sessionId: rec?.id ?? `${r.key}:` }
  }
  const view: PbView | null = mine === null ? null : !best || mine < best.timeS ? { kind: 'pb' } : { kind: 'behind', bestS: best.timeS, gapS: mine - best.timeS }
  // Cut anew it may have no clean lap: what it had is no best any more, and the next one of the others stands.
  const timeS = whole?.timeS ?? mine, top = timeS !== null && (!best || timeS < best.timeS) ? { timeS, date, sessionId } : best
  return [view, top ? { track, ...top, rows: [...rows, ...(row ? [row] : [])] } : undefined]
}

/** SRV-100: what this recording had at the track is no best of one's own there: read again it is of no track that is known, or somebody else drove it. */
export const leavePb = (r: SessionRecord, track: string): Promise<void> =>
  change(['pbs', 'sessions'], [['pbs', track], ['sessions', null]], (prior: PbRecord | undefined, kept: SessionRecord[]) => {
    if (!prior) return []
    const [, top] = decide({ key: r.key, laps: [], track: { name: track }, raw: { chapterNames: r.chapters.map((c) => c.name) }, stats: { report: { wall: r.wall } } } as unknown as Session, r.id, r.date, prior, prior.rows ?? [], kept)
    return [top ? { store: 'pbs', put: top } : { store: 'pbs', del: track }]
  })

export async function updatePb(session: Session, sessionId: string, date: number): Promise<PbView | null> {
  const track = session.track.name
  if (!track || session.track.provisional) return null
  const before = await get<PbRecord>('pbs', track)
  // Off the cached Sessions, a few MB each: read before the change, which cannot wait for them.
  const seeded = before && !before.rows ? await seed(before, sessionId) : []
  let view: PbView | null = null, now: string | null | undefined
  // WEB-134: read again with the change, so two tabs lose neither a row nor the best.
  await change(['pbs', 'sessions'], [['pbs', track], ['sessions', null]], (prior: PbRecord | undefined, kept: SessionRecord[]) => {
    const rec = kept.find((r) => r.id === sessionId)
    now = rec?.track
    if (now && now !== track) return []
    const [says, top] = decide(rec?.driver ? { ...session, laps: [] } : session, sessionId, date, prior, prior?.rows ?? seeded, kept)
    view = says
    return top ? [{ store: 'pbs', put: top }] : prior ? [{ store: 'pbs', del: track }] : []
  })
  // WEB-187: renamed in another tab since it was opened here (renameCircuit): it goes by that name, and so does its best.
  if (now && now !== track) {
    session.track = { ...session.track, name: now }
    return updatePb(session, sessionId, date)
  }
  return view
}

/** SRV-38: the record with how far `me`'s time is known as `me` has it; null where there is nothing to change. Only the row of these very files, start and
 *  time is `me`'s: one of another recording, of more of its chapters or of an earlier line keeps what it was told of. Times and dates stay. */
export function knownBetter(prior: PbRecord | undefined, me: PbRow | null): PbRecord | null {
  const same = (r: PbRow) => !!me && r.key === me.key && r.startMs === me.startMs && r.timeS === me.timeS && r.files?.join('/') === me.files?.join('/')
  if (!prior?.rows?.some((r) => same(r) && r.openMs !== me!.openMs)) return null
  const known = ({ openMs: _, ...r }: PbRow): PbRow => (me!.openMs ? { ...r, openMs: me!.openMs } : r)
  return { ...prior, rows: prior.rows.map((r) => (same(r) ? known(r) : r)) }
}
/** Once the page has the crossings without the drift (Session.steady), after a best was kept: of one kept later `updatePb` knows it already. */
export async function updateOpen(session: Session): Promise<void> {
  const track = session.track.name, me = rowOf(session)
  if (track && me) await change(['pbs'], [['pbs', track]], (prior?: PbRecord) => { const put = knownBetter(prior, me); return put ? [{ store: 'pbs', put }] : [] })
}

/** SRV-100: these were driven by `name`; '': by oneself. What they had for a best goes, or comes back. A name that is known is written as it was. */
export async function droveBy(recs: readonly SessionRecord[], name: string): Promise<void> {
  const ids = recs.map((r) => r.id), who = name.replace(/\s+/g, ' ').trim().slice(0, 40)
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => { const driver = (all.find((r) => r.driver?.toLowerCase() === who.toLowerCase())?.driver ?? who) || undefined; return all.filter((r) => ids.includes(r.id)).map((r) => ({ store: 'sessions', put: { ...r, driver } })) })
  for (const r of recs) if (r.track) { if (who) await leavePb(r, r.track); else { const c = await get<CachedSession>('cache', r.id); if (c) await updatePb(c.session, r.id, r.date) } }
  const { session, demo } = store.get()
  if (session && !demo) void import('../app/boot').then((m) => m.keepNow(session))   // its head has the best of before
  dispatchEvent(new Event('pacer-kept'))
}
