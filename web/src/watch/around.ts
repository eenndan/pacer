// What Watch knows of a lap once the reader rests on it (WEB-214): its corners, the lap it is held against, who drove it.
import { levelFor } from '../compare/level'
import { askCorners } from '../social/askCorners'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import { driver } from '../social/kept'
import type { LapPost, Track, UserProfile } from '../social/contracts'
import type { Compared, Corner } from '../social/learn'
import { type Ref, type Refs, loadRefs, telemetryOf } from '../social/refs'
import type { Against, Rival } from '../social/watchHud'

export interface Around { id: string; refs: Refs; who: UserProfile | null; rival: Rival; corners: readonly Corner[] }

/** The reader's best of its class there, else the record; 'own': it is the record, and they have none. */
function rivalOf(r: Refs): { ref: Ref; name: string; short: string } | 'own' | null {
  const mine = r.mine.filter((p) => p.post?.vehicleClass === r.post.vehicleClass).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
  if (mine) return { ref: mine, name: 'your best', short: 'your best' }
  if (r.record && r.record.id !== r.post.id) return { ref: r.record, name: 'the class record', short: 'the record' }
  return r.record ? 'own' : null
}

/** Told twice: who it is at once, then the corners and the other lap's clock, which take a worker. */
export async function loadAround(post: LapPost, tell: (a: Around) => void): Promise<void> {
  const [refs, who] = await Promise.all([loadRefs(post.id), driver(post.author.handle)]), vs = rivalOf(refs)
  const first: Around = { id: post.id, refs, who, rival: vs === 'own' || !vs ? vs : undefined, corners: [] }
  tell(first)
  const [a, b] = await Promise.all([api.telemetry(post.id), vs && vs !== 'own' ? telemetryOf(vs.ref) : null])
  const { corners, b: laid } = await askCorners({ a, b, outline: refs.outline })
  tell({ ...first, corners, rival: laid && vs && vs !== 'own' ? { id: vs.ref.id, name: vs.name, short: vs.short, lapTimeS: vs.ref.lapTimeS, ...levelFor(post, vs.ref), t: laid.lap.t, speed: laid.lap.speed } : first.rival })
}

export interface Two { a: LapPost; b: LapPost; against: Against; warp: readonly number[]; corners: readonly Corner[]; compared: Compared; outline: Track['outline'] }
/** A lap and the one to learn from: the reader's own best where they have one, else the driver just ahead of it, else the one just behind. */
export async function loadTwo(a: LapPost): Promise<Two | null> {
  const [{ rows: board }, mine, page] = await Promise.all([boardNear(a.track.id, { vehicleClass: a.vehicleClass }, { first: 2, timeS: a.lapTimeS }), api.myLaps(a.track.id), api.track(a.track.id)])
  const own = mine.filter((p) => p.vehicleClass === a.vehicleClass && p.id !== a.id).sort((p, q) => p.lapTimeS - q.lapTimeS)[0]
  const others = board.map((e) => e.post).filter((p) => p.author.id !== a.author.id), ahead = others.filter((p) => p.lapTimeS < a.lapTimeS)
  const other = (a.mine ? null : own) ?? ahead[ahead.length - 1] ?? others[0]
  if (!other) return null
  const [pa, pb, ta, tb] = await Promise.all([api.post(a.id), api.post(other.id), api.telemetry(a.id), api.telemetry(other.id)])
  const said = await askCorners({ a: ta, b: tb, outline: page.track.outline })
  if (!said.b || !said.compared) return null
  return { a: pa, b: pb, warp: said.b.warp, corners: said.corners, compared: said.compared, outline: page.track.outline,
    against: { id: pb.id, name: pb.author.name, short: pb.mine ? 'You' : pb.author.name, lapTimeS: pb.lapTimeS, ...levelFor(pa, pb), t: said.b.lap.t, speed: said.b.lap.speed } }
}

/** What is watched, one screen each: laps, and after every fifth a comparison of one of those five. */
export type Row = { kind: 'lap'; key: string; post: LapPost } | { kind: 'two'; key: string; post: LapPost }
const EVERY = 5
export function rowsOf(items: readonly LapPost[]): Row[] {
  const rows: Row[] = [], met = new Set<string>()
  items.forEach((post, i) => {
    rows.push({ kind: 'lap', key: post.id, post })
    if ((i + 1) % EVERY) return
    // One with a video, the closest to its record, at a track not compared yet where there is one.
    const five = items.slice(i + 1 - EVERY, i + 1).filter((p) => !p.source && p.toRecordS != null), place = (p: LapPost) => `${p.track.id} ${p.vehicleClass}`
    const pick = five.sort((a, b) => Number(met.has(place(a))) - Number(met.has(place(b))) || Number(b.media?.state === 'ready') - Number(a.media?.state === 'ready') || a.toRecordS! - b.toRecordS!)[0]
    if (!pick) return
    met.add(place(pick))
    rows.push({ kind: 'two', key: `two ${pick.id}`, post: pick })
  })
  return rows
}
/** For you: those with a video first, and not one driver twice running where that can be helped. */
export function forYou(page: readonly LapPost[]): LapPost[] {
  const left = [...page].sort((a, b) => Number(b.media?.state === 'ready') - Number(a.media?.state === 'ready')), out: LapPost[] = []
  while (left.length) {
    const last = out[out.length - 1], i = left.findIndex((p) => p.author.id !== last?.author.id && p.track.id !== last?.track.id), j = i >= 0 ? i : left.findIndex((p) => p.author.id !== last?.author.id)
    out.push(...left.splice(Math.max(0, j), 1))
  }
  return out
}
