// 3 Corner kings (community.md §4.3). Nothing is kept: all of it is worked out from the laps the reader may see, public ones alone.
import { api } from '../../social/api'
import { askCorners } from '../../social/askCorners'
import type { LapClock, LapPost, VehicleClass } from '../../social/contracts'
import { ranked } from '../../social/maths'
import { reader, type Reader } from '../reader'
import type { CornerBoard, CornerEntry, CornerFilters } from '../types'

/** GPS timing is coarse: closer than this is a shared place. */
const SHARED_MS = 10
const worked = new Map<string, Promise<Omit<CornerBoard, 'top' | 'around' | 'mine'>[]>>(), rowsOf = new Map<string, CornerEntry[][]>()

async function tables(r: Reader, trackId: string, f: CornerFilters): Promise<{ boards: Omit<CornerBoard, 'top' | 'around' | 'mine'>[]; rows: CornerEntry[][] }> {
  const club = f.clubId ? new Set((await api.club(f.clubId)).people.map((u) => u.id)) : null
  const clocks = (await api.lapClocks(trackId, f.vehicleClass)).filter((c) => { const p = r.lap(c.id); return p && ranked(p) && (!f.conditions || p.conditions === f.conditions) && (!f.since || p.createdAt >= f.since) && (!club || club.has(p.author.id)) })
  const key = `${trackId} ${clocks.map((c) => c.id).join()}`
  if (!worked.has(key)) { if (worked.size > 24) { worked.clear(); rowsOf.clear() } worked.set(key, work(key, clocks, r.track(trackId)?.outline ?? []).catch((e) => { worked.delete(key); throw e })) }
  return { boards: await worked.get(key)!, rows: rowsOf.get(key) ?? [] }
}
async function work(key: string, clocks: LapClock[], outline: [number, number][]): Promise<Omit<CornerBoard, 'top' | 'around' | 'mine'>[]> {
  if (!clocks.length) return []
  const { corners, ms } = await askCorners({ outline, clocks: clocks.map((c) => c.t) })
  rowsOf.set(key, corners.map((_, k) => {
    // The parts are line to C1, C1, C1 to C2, …: a corner's is every second one.
    const best = new Map<string, { lap: LapClock; timeMs: number }>()
    clocks.forEach((lap, i) => { const timeMs = ms[i]![2 * k + 1]!, was = best.get(lap.author.id); if (!was || timeMs < was.timeMs) best.set(lap.author.id, { lap, timeMs }) })
    const all = [...best.values()].sort((a, b) => a.timeMs - b.timeMs || a.lap.createdAt - b.lap.createdAt)
    let rank = 1, from = all[0]?.timeMs ?? 0
    return all.map(({ lap: { t: _, ...lap }, timeMs }, i): CornerEntry => {
      const shared = i > 0 && timeMs - from < SHARED_MS
      if (!shared) { rank = i + 1; from = timeMs }
      return { rank, lap, timeMs, gapMs: timeMs - all[0]!.timeMs, ...(shared ? { shared: true as const } : {}) }
    })
  }))
  return corners.map((c, k) => ({ corner: c.n, enter: c.enter, apex: c.apex, exit: c.exit, drivers: rowsOf.get(key)![k]!.length }))
}

/** Every corner of a track: its three quickest, and the two before and after the reader. */
export async function cornerBoards(trackId: string, f: CornerFilters): Promise<CornerBoard[]> {
  const r = await reader(), { boards, rows } = await tables(r, trackId, f)
  return boards.map((b, k) => {
    const all = rows[k]!, i = all.findIndex((e) => e.lap.author.id === r.id)
    return { ...b, top: all.slice(0, 3), around: i < 0 ? [] : all.slice(Math.max(0, i - 2), i + 3), ...(i < 0 ? {} : { mine: all[i]! }) }
  })
}
/** The whole board of one corner. */
export async function cornerBoard(trackId: string, corner: number, f: CornerFilters): Promise<CornerEntry[]> {
  const { boards, rows } = await tables(await reader(), trackId, f)
  return rows[boards.findIndex((b) => b.corner === corner)] ?? []
}
export interface CornerHeld { trackId: string; trackName: string; vehicleClass: VehicleClass; corner: number; entry: CornerEntry }
/** The corners a driver is quickest in, at every track and in every class they shared a lap in, where somebody else has one too. */
export async function cornersHeld(handle: string): Promise<CornerHeld[]> {
  const r = await reader(), id = r.byHandle(handle)?.id, laps = r.posts.filter((p) => p.author.id === id && ranked(p)), out: CornerHeld[] = []
  for (const p of new Map(laps.map((p): [string, LapPost] => [`${p.track.id}|${p.vehicleClass}`, p])).values()) {
    const { boards, rows } = await tables(r, p.track.id, { vehicleClass: p.vehicleClass })
    boards.forEach((b, k) => { const e = rows[k]!.find((x) => x.rank === 1 && x.lap.author.id === id); if (e && b.drivers > 1) out.push({ trackId: p.track.id, trackName: p.track.name, vehicleClass: p.vehicleClass, corner: b.corner, entry: e }) })
  }
  return out
}
