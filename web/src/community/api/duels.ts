// 5 Duels (community.md §4.5). Collection: `duels`. A lap counts that is public, of the track, class and condition, and *shared* from the start to
// before the end, as in a challenge (social/groups.ts). Once it has ended the result is kept and changes no more.
import { api } from '../../social/api'
import { askCorners } from '../../social/askCorners'
import { SocialError, type Conditions, type LapPost, type LapRef, type VehicleClass } from '../../social/contracts'
import type { LocalApi } from '../../social/localApi'
import { ranked, sectorsOf } from '../../social/maths'
import { lapsOf, lost, reader, signedIn, visible, type Reader } from '../reader'
import { DAY, MIN, dice, play, soonest } from '../scenes'
import { duelsScene } from '../scenes/duels.scene'
import { collection, newId } from '../store'
import { no } from '../text'
import { DUELS_MAX, DUEL_DAYS, DUEL_FORMATS, type Duel, type DuelDraft, type DuelFormat, type DuelSide } from '../types'

interface Side { startBestS: number | null; lap: LapRef | null; score: number | null }
interface Kept { id: string; by: string; from: string; to: string; trackId: string; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; askedAt: number; days: number; startsAt?: number; endsAt: number; no?: number
  result?: { from: Side; to: Side; winner?: Duel['winner']; at: number } }
const kept = collection<Kept>('duels')
/** For useLive. */
export const DUELS = ['duels']
/** So long an asked duel waits. */
const ASK_MS = 7 * DAY, ms = (s: number) => Math.round(s * 1000)
const refOf = ({ id, author, lapTimeS, createdAt }: LapPost): LapRef => ({ id, author, lapTimeS, createdAt })

const quickest = (all: LapPost[]): LapPost | undefined => all.sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)[0]
async function sides(r: Reader, k: Kept): Promise<{ from: Side; to: Side; winner?: Duel['winner'] }> {
  const of = (id: string): Side => {
    const all = r.posts.filter((p) => p.author.id === id && ranked(p) && p.track.id === k.trackId && p.vehicleClass === k.vehicleClass && (!k.conditions || p.conditions === k.conditions)), start = k.startsAt ?? k.askedAt
    const before = quickest(all.filter((p) => p.createdAt < start)), lap = k.startsAt ? quickest(all.filter((p) => p.createdAt >= start && p.createdAt < k.endsAt)) : undefined
    return { startBestS: before?.lapTimeS ?? null, lap: lap ? refOf(lap) : null, score: !lap ? null : k.format === 'best' ? lap.lapTimeS : k.format === 'improved' && before ? (ms(before.lapTimeS) - ms(lap.lapTimeS)) / 1000 : null }
  }
  const from = of(k.from), to = of(k.to)
  if (k.format === 'corners' && from.lap && to.lap) {
    const ids = [from.lap.id, to.lap.id], clocks = (await api.lapClocks(k.trackId, k.vehicleClass)).filter((c) => ids.includes(c.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    const { corners, ms } = await askCorners({ outline: r.track(k.trackId)?.outline ?? [], clocks: clocks.map((c) => c.t) })
    // Closer than 0.01 s is nobody's.
    const won = (i: number) => corners.filter((_, n) => ms[1 - i]![2 * n + 1]! - ms[i]![2 * n + 1]! >= 10).length
    from.score = won(0)
    to.score = won(1)
  }
  if (from.score === null || to.score === null) return { from, to }
  const less = k.format === 'best' ? ms(from.score) - ms(to.score) : ms(to.score) - ms(from.score)
  return { from, to, winner: less < 0 ? 'from' : less > 0 ? 'to' : 'level' }
}
async function dress(r: Reader, k: Kept, sample: boolean): Promise<Duel> {
  const now = Date.now(), over = !!k.startsAt && k.endsAt <= now, s = k.result ?? (await sides(r, k))
  if (over && !k.result && !sample) await kept.change(k.id, (was) => was && { ...was, result: was.result ?? { ...s, at: k.endsAt } }).catch(() => {})
  const state: Duel['state'] = k.no ? 'declined' : !k.startsAt ? (k.askedAt + ASK_MS <= now ? 'lapsed' : 'asked') : !over ? 'running' : s.winner ? 'finished' : 'lapsed'
  const track = r.track(k.trackId)
  if (!track) throw lost('That track')
  const side = (id: string, x: Side): DuelSide => ({ user: r.person(id)!, ...x })
  return { id: k.id, track: { id: track.id, name: track.name, country: track.country, lengthM: track.lengthM }, vehicleClass: k.vehicleClass, ...(k.conditions ? { conditions: k.conditions } : {}), format: k.format, from: side(k.from, s.from), to: side(k.to, s.to),
    askedAt: k.askedAt, ...(k.startsAt ? { startsAt: k.startsAt } : {}), endsAt: k.endsAt, state, ...(s.winner && state !== 'declined' ? { winner: s.winner } : {}), ...(over ? { decidedAt: k.endsAt } : {}),
    ...(k.from === r.id ? { me: 'from' as const } : k.to === r.id ? { me: 'to' as const } : {}), ...(sample || r.sample(k.from) || r.sample(k.to) ? { sample: true } : {}) }
}
/** All the reader may see, and which of them are the scene's alone. */
async function rows(r: Reader, where: 'list' | 'page'): Promise<[Kept, boolean][]> {
  await answers(r)
  const own = (await kept.list()).filter((k) => visible(r, { by: k.from, with: [k.to] }, where)), had = new Set(own.map((k) => k.id))
  const sample = (await play(r, duelsScene, undefined, where)).filter((m) => !had.has(m.id)).map((m): [Kept, boolean] => [{ id: m.id, by: m.by, askedAt: m.at, days: 7, ...m.it }, true])
  return [...own.map((k): [Kept, boolean] => [k, false]), ...sample]
}
/** What sample opponents do about the user's duels: they accept after about a minute, and share one lap midway, of their own pace within 1 %. */
let busy: Promise<void> = Promise.resolve()
const answers = (r: Reader): Promise<void> => (busy = busy.then(() => answered(r)).catch((e) => console.error(e)))
async function answered(r: Reader): Promise<void> {
  const now = Date.now()
  for (const k of await kept.list()) {
    const them = r.sample(k.to) ? k.to : r.sample(k.from) ? k.from : null, d = dice(`duel ${k.id}`)
    if (!them || k.no || k.result) continue
    const pace = r.posts.filter((p) => p.author.id === them && p.track.id === k.trackId && p.vehicleClass === k.vehicleClass && !p.id.startsWith('du')), base = quickest([...pace])
    if (!k.startsAt) {
      const at = k.askedAt + d.int(45, 90) * 1000
      if (at > now) soonest(at)
      else await kept.change(k.id, (was) => was && !was.startsAt && !was.no ? (base ? { ...was, startsAt: at, endsAt: at + was.days * DAY } : { ...was, no: at }) : was)   // one who doesn't drive that says no
      continue
    }
    const at = Math.round(k.startsAt + Math.min((k.endsAt - k.startsAt) * (0.3 + 0.3 * d()), DAY + 20 * MIN)), id = `${k.id}-lap`
    if (at > now) { soonest(at); continue }
    if (!base || r.lap(id)) continue
    const from = (await lapsOf([base.id], r)).get(base.id)
    if (!from) continue
    const lapTimeS = ms(from.lapTimeS * (0.993 + 0.015 * d())) / 1000, by = lapTimeS / from.lapTimeS, { trace } = from
    const own = { ...trace, t: trace.t.map((v) => v * by), speed: trace.speed.map((v) => v / by), minSpeed: trace.minSpeed / by, maxSpeed: trace.maxSpeed / by }
    // A lap as any other, kept where laps are (as one shared by them would be), so that it can be opened, compared and beaten.
    await (api as LocalApi).keep([{ put: { id: `post:${id}`, post: { id, by: them, trackId: k.trackId, lapTimeS, createdAt: at, vehicleClass: k.vehicleClass, conditions: k.conditions ?? from.conditions, caption: 'For our duel.', visibility: 'public', sectorsS: sectorsOf(own) } } }, { put: { id: `~trace:${id}`, trace: own } }])
  }
}

const ORDER: Record<Duel['state'], number> = { asked: 0, running: 1, finished: 2, lapsed: 3, declined: 4 }
/** Everyone's, or one driver's: asked of me first, then the running, then the finished, the last first. */
export async function duels(handle?: string): Promise<Duel[]> {
  const r0 = await reader(), all = await rows(r0, 'list'), r = await reader(), who = handle ? r.byHandle(handle)?.id : undefined
  // What nobody answered yet is between the two.
  const some = await Promise.all(all.filter(([k]) => (handle ? k.from === who || k.to === who : true)).map(([k, s]) => dress(r, k, s).catch(() => null)))
  return some.filter((d): d is Duel => !!d && (!!d.me || (d.state !== 'asked' && d.state !== 'declined'))).sort((a, b) => ORDER[a.state] - ORDER[b.state] || +!a.me - +!b.me || b.endsAt - a.endsAt)
}
export async function duel(id: string): Promise<Duel> {
  const k = (await rows(await reader(), 'page')).find(([k]) => k.id === id)
  if (!k) throw lost('That duel')
  return dress(await reader(), ...k)
}
export async function askDuel(d: DuelDraft): Promise<Duel> {
  const r = await reader(), them = r.byHandle(d.handle)
  signedIn(r)
  if (!them || r.blocked(them.id)) throw lost('That driver')
  if (!r.track(d.trackId)) throw lost('That track')
  if (them.id === r.id || !DUEL_DAYS.includes(d.days) || !DUEL_FORMATS.includes(d.format)) throw no("That can't be a duel.")
  if (d.format === 'improved' && !r.posts.some((p) => p.author.id === r.id && ranked(p) && p.track.id === d.trackId && p.vehicleClass === d.vehicleClass)) throw no('To improve you need a public lap there first.')
  if ((await duels()).filter((x) => x.me && (x.state === 'running' || (x.state === 'asked' && x.me === 'from'))).length >= DUELS_MAX) throw no(`${DUELS_MAX} duels at once are enough.`)
  const id = newId('du', d.key), at = Date.now()
  await kept.change(id, (was) => was ?? { id, by: r.id, from: r.id, to: them.id, trackId: d.trackId, vehicleClass: d.vehicleClass, ...(d.conditions ? { conditions: d.conditions } : {}), format: d.format, askedAt: at, days: d.days, endsAt: at + d.days * DAY })
  return duel(id)
}
export async function answerDuel(id: string, accept: boolean): Promise<Duel> {
  const r = await reader(), k = (await rows(r, 'page')).find(([k]) => k.id === id)?.[0], at = Date.now()
  signedIn(r)
  if (!k) throw lost('That duel')
  if (k.to !== r.id) throw new SocialError('forbidden', "That isn't yours to answer.")
  // One of the scene's is kept from now on: `by` is whose record it is.
  if (!k.startsAt && !k.no) await kept.put({ ...k, by: r.id, ...(accept ? { startsAt: at, endsAt: at + k.days * DAY } : { no: at }) })
  return duel(id)
}
/** By whoever asked, while it is not answered. */
export async function dropDuel(id: string): Promise<void> {
  const r = await reader(), k = await kept.get(id)
  if (!k) return
  if (k.from !== r.id || k.startsAt) throw new SocialError('forbidden', 'It has begun.')
  await kept.remove(id)
}
