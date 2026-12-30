// 3 Corner kings (community.md §4.3): who is quickest through each corner of a track, in a class. Nothing is kept but what was lost
// (`~corner-lost`): all of it is worked out from the laps, matched to the track corner by corner as the comparison does it (compare/work.ts),
// so a corner's time here is the one a comparison of the two laps prints.
import { together } from '../../compare/together'
import { partLevel } from '../../compare/types'
import { api } from '../../social/api'
import type { ActivityItem, LapPost, LapTelemetry, Track, VehicleClass } from '../../social/contracts'
import { breath } from '../../social/localApi'
import { ranked, refOf } from '../../social/maths'
import { lapsOf, outlineOf, reader, type Reader, withOwn } from '../reader'
import { collection } from '../store'
import type { CornerBoard, CornerEntry, CornerFilters } from '../types'

export interface TrackCorner { n: number; enter: number; apex: number; exit: number; left: boolean; turnDeg: number }
/** `ms[i]`: lap i through each part of the track: the line to C1, C1, C1 to C2 … to the line, in whole milliseconds. `level[i]`: what it asks for there (compare/types.ts). Only laps that were matched by place (WEB-320): `laps` are those. */
export interface CornerTimes { corners: TrackCorner[]; laps: LapPost[]; ms: number[][]; level: number[][] }

/** So many of a driver's laps are looked at, the quickest first, once there are many. */
const EACH = 8, MANY = 80, AT_ONCE = 12, FEW = 4
/** Online each driver's best alone is asked, so many drivers. */
export const BEST = 30
/** Under this, ms, two share a corner (types.ts CornerEntry.shared). */
const SHARED_MS = 10

const kept = new Map<string, Promise<Times>>()

/** The ranked laps of a class at a track that the reader may see, the quickest first. */
function lapsAt(r: Reader, trackId: string, cls: VehicleClass): LapPost[] {
  const all = r.posts.filter((p) => p.track.id === trackId && p.vehicleClass === cls && ranked(p)).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt), n = new Map<string, number>()
  return all.length <= MANY ? all : all.filter((p) => { const k = (n.get(p.author.id) ?? 0) + 1; n.set(p.author.id, k); return k <= EACH })
}
/** Each of them through every part of the track. `behind`: nobody waits for it, so it takes the page's thread for a moment at a time (WEB-257). */
export async function cornerTimes(track: Pick<Track, 'id'>, vehicleClass: VehicleClass, r?: Reader, behind = false): Promise<CornerTimes> {
  const from = import.meta.env.VITE_ONLINE ? await reader({ track: track.id, vehicleClass, best: BEST }) : r ?? (await reader())
  return timesOf(track, lapsAt(from, track.id, vehicleClass), vehicleClass, from.id, behind)
}
/** The same for these laps, the quickest first: the first says where the corners are. All of one track. `by`: whose note it is kept in; without, in none. */
export async function timesOf(track: Pick<Track, 'id'>, laps: LapPost[], vehicleClass: string, by?: string, behind = false): Promise<CornerTimes> {
  if (!laps.length) return { corners: [], laps, ms: [], level: [] }
  const id = `${track.id} ${vehicleClass}`, key = `${id} ${laps.map((p) => `${p.id} ${p.lapTimeS}`).join(' ')}`
  let p = kept.get(key)
  if (!p) {
    p = by === undefined ? work(track, laps, behind) : noted(id, `${BUILD} ${key}`, by, () => work(track, laps, behind))
    kept.set(key, p)
    p.catch(() => kept.delete(key))
    if (kept.size > 12) kept.delete(kept.keys().next().value!)
  }
  const { corners, ms, level, on } = await p
  return { corners, ms, level, laps: on.map((id) => laps.find((l) => l.id === id)!) }
}
/** What was worked out last, in this browser's own notes (WEB-257): with a season of laps each page worked all of it out again. Good for the very laps, and for
 *  this build: the address of this file has its hash, and with it that of all it is made with, the sample's laps and the worker's sums. */
type Times = Omit<CornerTimes, 'laps'> & { on: string[] }
const times = collection<Times & { id: string; by: string; of: string }>('~corner-times'), BUILD = import.meta.url.replace(/[?#].*/, '').split('/').pop()
async function noted(id: string, of: string, by: string, work: () => Promise<Times>): Promise<Times> {
  if (import.meta.env.DEV) return work()   // there the address says nothing of what is in it
  const was = await times.get(id)
  if (was?.of === of) return was
  const made = await work()
  void times.put({ id, by, of, ...made }).catch(() => {})
  return made
}
async function work(track: Pick<Track, 'id'>, laps: LapPost[], behind: boolean): Promise<Times> {
  const [first, ...rest] = await (behind && !import.meta.env.VITE_ONLINE ? oneByOne(laps) : Promise.all(laps.map((p) => api.telemetry(p.id)))), outline = await outlineOf(track.id), step = behind ? FEW : AT_ONCE, ms: number[][] = [], level: number[][] = [], on: string[] = []
  let corners: TrackCorner[] = []
  // The record lap is in every question, so all of them are measured on the same corners; where most do not lie on it, the first they do lie on.
  let ref = first!
  for (let i = 0; i === 0 || i < rest.length; i += step) {
    if (behind) await breath()
    const got = await together([ref, ...rest.slice(i, i + step)], outline, i > 0), ids = [null, ...laps.slice(1 + i, 1 + i + step)].map((p) => p?.id)
    if (!i) ids[0] = laps[0]!.id
    if (!got) break
    const { w } = got
    if (!i) { corners = w.corners.map(({ n, enter, apex, exit, left, turnDeg }) => ({ n, enter, apex, exit, left, turnDeg })); ref = [first!, ...rest][got.on[0]!]! }
    got.on.forEach((at, k) => { if (i && !k) return; on.push(ids[at]!); ms.push(w.parts.map((x) => x.ms[k]!)); level.push(w.parts.map((x) => x.level[k]!)) })
  }
  return { corners, ms: corners.length ? ms : [], level, on }
}

async function oneByOne(laps: readonly LapPost[]): Promise<LapTelemetry[]> {
  const out: LapTelemetry[] = []
  for (const p of laps) { await breath(); out.push(await api.telemetry(p.id)) }
  return out
}

/** Each driver's quickest time through corner `k`, ranked. */
function ranking(t: CornerTimes, k: number, of: readonly number[]): CornerEntry[] {
  const best = new Map<string, number>(), at = 2 * k + 1, ms = (i: number) => t.ms[i]![at]!
  for (const i of of) {
    const who = t.laps[i]!.author.id, had = best.get(who)
    if (had === undefined || ms(i) < ms(had) || (ms(i) === ms(had) && t.laps[i]!.createdAt < t.laps[had]!.createdAt)) best.set(who, i)
  }
  const rows = [...best.values()].sort((a, b) => ms(a) - ms(b) || t.laps[a]!.createdAt - t.laps[b]!.createdAt)
  let rank = 0, first = 0
  return rows.map((i, j): CornerEntry => {
    // Shared with the first of its place: a row of near ones is not one place from end to end.
    const shared = j > 0 && ms(i) - ms(first) < SHARED_MS
    if (!shared) { rank = j + 1; first = i }
    return { rank, lap: refOf(t.laps[i]!), timeMs: ms(i), gapMs: ms(i) - ms(rows[0]!), onwardMs: t.ms[i]![at + 1]!, levelMs: t.level[i]![at]!, ...(shared ? { shared: true } : {}) }
  })
}

const trackOf = async (id: string): Promise<Track> => (await api.track(id)).track

export async function cornerBoards(trackId: string, f: CornerFilters): Promise<CornerBoard[]> {
  const [track, r] = await Promise.all([trackOf(trackId), withOwn()]), t = await cornerTimes(track, f.vehicleClass, r)
  const club = f.clubId ? new Set((await api.club(f.clubId)).people.map((u) => u.id)) : null
  const of = t.laps.flatMap((p, i) => ((!f.conditions || p.conditions === f.conditions) && (!f.since || p.createdAt >= f.since) && (!club || club.has(p.author.id)) ? [i] : []))
  if (r.me) void noteLost(r, [t]).catch(console.error)
  return !t.ms.length || !of.length ? [] : t.corners.map((c, k): CornerBoard => {
    const all = ranking(t, k, of), me = all.findIndex((e) => e.lap.author.id === r.me?.id)
    return { corner: c.n, enter: c.enter, apex: c.apex, exit: c.exit, drivers: all.length, top: all.slice(0, 3), around: me < 0 ? [] : all.slice(Math.max(0, me - 2), me + 3), ...(me < 0 ? {} : { mine: all[me]! }) }
  })
}

/** The corners a driver holds, at every track in the class they drive there. */
export async function cornersHeld(handle: string): Promise<{ trackId: string; trackName: string; vehicleClass: VehicleClass; corner: number; entry: CornerEntry }[]> {
  const r = import.meta.env.VITE_ONLINE ? await reader({ handle }) : await reader(), who = r.byHandle(handle)
  if (!who || r.blocked(who.id)) return []
  const all = await Promise.all(placesOf(r, who.id).map(async ([trackId, cls]) => {
    const track = r.track(trackId)
    if (!track) return []
    const t = await cornerTimes(track, cls, r, true), every = t.laps.map((_, i) => i)
    return !t.ms.length || new Set(t.laps.map((p) => p.author.id)).size < 2 ? [] : t.corners.flatMap((c, k) => {
      const entry = ranking(t, k, every).find((e) => e.lap.author.id === who.id)
      return entry?.rank === 1 ? [{ trackId, trackName: track.name, vehicleClass: cls, corner: c.n, entry }] : []
    })
  }))
  return all.flat()
}
/** Where, and in which classes, somebody has a lap that ranks. */
const placesOf = (r: Reader, id: string): [string, VehicleClass][] => {
  const all = [...new Map(r.posts.filter((p) => p.author.id === id && ranked(p)).map((p) => [`${p.track.id} ${p.vehicleClass}`, [p.track.id, p.vehicleClass] as [string, VehicleClass]])).values()]
  // Each asks the server for thirty laps and their telemetry: only where they shared last.
  return import.meta.env.VITE_ONLINE ? all.slice(0, 4) : all
}

// ---- a corner lost ------------------------------------------------------------------------------------

/** `by` took corner `n` with its lap; `lap` is the one of the reader's that held it. */
interface Lost { id: string; reader: string; n: number; lap: string; by: string; ms: number; at: number }
/** This browser's own note of what was worked out, so that Activity need not: ids alone, looked up when read. */
const lost = collection<Lost>('~corner-lost')

/** The laps in the order they were shared: each time somebody else's took a corner the reader held, by more than two people's laps
 *  can be told apart (types.ts partLevel). */
function lossesOf(t: CornerTimes, me: string): Lost[] {
  const order = t.laps.map((_, i) => i).sort((a, b) => t.laps[a]!.createdAt - t.laps[b]!.createdAt), out: Lost[] = []
  t.corners.forEach((c, k) => {
    const ms = (i: number) => t.ms[i]![2 * k + 1]!
    let held = -1
    for (const i of order) {
      const own = t.laps[i]!.author.id === me, holds = held >= 0 && t.laps[held]!.author.id === me
      if (held >= 0 && ms(i) >= ms(held)) continue
      // Not told while it is level: the reader's lap stays the one to beat until somebody is clear of it.
      if (holds && !own && ms(held) - ms(i) < partLevel({ level: [t.level[held]![2 * k + 1]!, t.level[i]![2 * k + 1]!] })) continue
      if (holds && !own) out.push({ id: `${me} ${t.laps[held]!.id} ${t.laps[i]!.id} ${c.n}`, reader: me, n: c.n, lap: t.laps[held]!.id, by: t.laps[i]!.id, ms: ms(held) - ms(i), at: t.laps[i]!.createdAt })
      held = i
    }
  })
  return out
}
async function noteLost(r: Reader, times: readonly CornerTimes[]): Promise<void> {
  if (!r.me) return
  const all = times.flatMap((t) => (t.ms.length ? lossesOf(t, r.id) : [])), had = new Set((await lost.list()).map((l) => l.id)), fresh = all.filter((l) => !had.has(l.id))
  if (fresh.length) await lost.put(...fresh)
}

let looked = '', busy = false
/** The reader's tracks looked through for corners lost, once for each set of laps, when the page has nothing else to do. */
function lookLater(r: Reader): void {
  // Online others' new laps are not among these: now and then it is looked again.
  const key = `${r.id} ${r.posts.length} ${r.posts[0]?.id}${import.meta.env.VITE_ONLINE ? ` ${Math.floor(Date.now() / 12e4)}` : ''}`
  if (busy || key === looked) return
  busy = true
  const idle = globalThis.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200))
  setTimeout(() => idle(() => void (async () => {
    for (const [trackId, cls] of placesOf(r, r.id)) { const track = r.track(trackId); if (track) await noteLost(r, [await cornerTimes(track, cls, r, true)]) }
    looked = key
    // One of them was deleted meanwhile: nothing is wrong, and with the laps there are now it is looked again.
  })().catch((e) => { if ((e as { code?: string }).code !== 'not-found') console.error(e) }).finally(() => (busy = false))), 4000)
}

/** For Activity: the corners the reader lost, one item for a lap that took some. Quick: what is not worked out yet comes next time. */
export async function cornersLost(): Promise<ActivityItem[]> {
  const r = await withOwn()
  if (!r.me || !r.posts.some((p) => p.author.id === r.id && ranked(p))) return []
  lookLater(r)
  const by = new Map<string, Lost[]>(), all = (await lost.list()).filter((l) => l.reader === r.id)
  // The laps that took them are others': the last of them are asked for once.
  if (import.meta.env.VITE_ONLINE) await lapsOf([...new Set(all.sort((a, b) => b.at - a.at).map((l) => l.by))].filter((id) => !r.lap(id)).slice(0, 20))
  for (const l of all) if (r.lap(l.lap) && r.lap(l.by) && !r.muted(r.lap(l.by)!.author.id)) by.set(l.by, [...(by.get(l.by) ?? []), l])
  return [...by.values()].map((all): ActivityItem => {
    const [l] = all.sort((a, b) => b.ms - a.ms), mine = r.lap(l!.lap)!, theirs = r.lap(l!.by)!, names = all.map((x) => x.n).sort((a, b) => a - b).map((n) => `C${n}`)
    return { id: `corner ${l!.by}`, kind: 'corner-lost', at: l!.at, who: theirs.author, lap: { id: mine.id, trackName: mine.track.name, vehicleClass: mine.vehicleClass, lapTimeS: mine.lapTimeS },
      by: { id: theirs.id, lapTimeS: theirs.lapTimeS }, text: names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!,
      open: { kind: 'compare', a: mine.id, b: theirs.id }, corner: { n: l!.n, ms: l!.ms }, ...(r.sample(theirs.author.id) ? { sample: true } : {}) }
  })
}

