// What a recap tells (WEB-221): the facts of these laps and no others. No trend, no forecast, no score (refusals §10, §24, §38). A shared session says its
// best lap and its lap times; where the recording is in this browser too, or was never shared, the first clean lap is there as well, corner by corner.
import { LANG } from '../kit/lang'
import { isLevel, lapLevel } from '../compare/level'
import { store } from '../app/store'
import { duels, recordOf } from '../community/api/duels'
import { lapsOf, lost, reader, type Reader, whoReads, withOwn } from '../community/reader'
import type { Attach, Recap } from '../community/types'
import type { Lap, Session } from '../contracts'
import { type Cut, cutsOf, type Face, faceOf, faceOff } from '../duels/faceOff'
import { api } from '../social/api'
import { firstAlike, near as level } from '../social/came'
import { lined } from '../social/cameLines'
import type { LapPost, LapTelemetry, LapTrace, SessionLaps, Track, User, VehicleClass } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { driven, ranked, refOf } from '../social/maths'
import { sourcesOf, tokenOf } from '../social/mine'
import { trackLike } from '../social/sameTrack'
import { standingOf } from '../social/standing'
import { get } from '../store/db'
import { type CachedSession, listSessions } from '../store/sessions'

export interface Near { user: User; timeS: number; byS: number; /** Too near for GPS to say who is quicker. */ level: boolean; vehicleClass: VehicleClass; post: LapPost; face: Face | null }
export interface Ground { name: string; id: string; vehicleClass: VehicleClass; bestS: number; /** Off the best before this time, or off the first lap of it. */ gainS: number; laps: number; line: LapTrace; /** Those two laps, the earlier first; `before`: it is from before this time. */ two: { a: string; b: string; before: boolean } }
export interface Tale {
  recap: Recap
  /** What it is a recap of: a place, or a time. */
  title: string; sub: string
  who: User; mine: boolean; sample: boolean
  best: { timeS: number; line: LapTrace; post?: LapPost; n?: number } | null
  place?: { rank: number; drivers: number; byS: number | null }
  session?: SessionLaps
  gain?: { firstN: number; firstS: number; byS: number; face?: Face; cut?: Cut; third?: { n: number; byS: number } }
  near?: Near; next?: Cut
  /** Of a time only. */
  time?: { timed: number; days: number; records: number; duels: { won: number; lost: number }; grounds: Ground[] }
  /** Not shared: it can be. */
  open?: boolean
}
const ms = (s: number): number => Math.round(s * 1000)

async function nearOf(r: Reader, p: LapPost): Promise<Near | undefined> {
  const theirs = new Map<string, LapPost>()
  if (import.meta.env.VITE_ONLINE) r = await reader({ track: p.track.id, vehicleClass: p.vehicleClass })
  for (const q of r.posts) if (q.track.id === p.track.id && q.vehicleClass === p.vehicleClass && ranked(q) && q.author.id !== p.author.id && !r.muted(q.author.id) && ms(q.lapTimeS) < ms(theirs.get(q.author.id)?.lapTimeS ?? p.lapTimeS)) theirs.set(q.author.id, q)
  const next = [...theirs.values()].sort((a, b) => b.lapTimeS - a.lapTimeS || a.createdAt - b.createdAt)[0], post = next && (await lapsOf([next.id], r)).get(next.id)
  if (!post) return undefined
  const byS = (ms(p.lapTimeS) - ms(post.lapTimeS)) / 1000
  return { user: post.author, timeS: post.lapTimeS, byS, level: isLevel(byS, lapLevel(p, post)), vehicleClass: post.vehicleClass, post, face: await faceOff(p.id, post.id, p.track.id).catch(() => null) }
}
/** The corner that costs most against the other lap; none that is level. */
const nextOf = (near?: Near): Cut | undefined => near?.face ? cutsOf(near.face.answer).filter((c) => c.by === 1).sort((a, b) => a.ms - b.ms)[0] : undefined
const placeOf = async (r: Reader, p: LapPost): Promise<Tale['place']> => { if (import.meta.env.VITE_ONLINE) r = await reader({ track: p.track.id, vehicleClass: p.vehicleClass });  const s = standingOf(p, r.posts); return s.rank === null ? undefined : { rank: s.rank, drivers: s.drivers, byS: p.toRecordS ?? null } }

/** The first clean lap beside the best one, out of the recording itself. */
async function gainIn(s: Session, best: Lap, outline: Track['outline']): Promise<Tale['gain']> {
  const first = s.laps.find((l) => l.valid && l.clean)
  if (!first || first.n === best.n || ms(first.timeS) <= ms(best.timeS)) return undefined
  const a = telemetryOfLap(s, best), b = telemetryOfLap(s, first), out = { firstN: first.n, firstS: first.timeS, byS: (ms(first.timeS) - ms(best.timeS)) / 1000 }
  if (!a || !b) return out
  const face = await faceOf(a, b, outline).catch(() => undefined), cut = face && cutsOf(face.answer).filter((c) => c.by === 0).sort((x, y) => y.ms - x.ms)[0]
  return { ...out, ...(face ? { face } : {}), ...(cut ? { cut } : {}) }
}
/** Of lap times alone: which third of the lap the time came from. */
function gainOf({ bestN, laps }: SessionLaps): Tale['gain'] {
  const first = laps.find((l) => !l.off), best = laps.find((l) => l.n === bestN)
  if (!first || !best || first.n === bestN || ms(first.timeS) <= ms(best.timeS)) return undefined
  const thirds = first.sectorsS && best.sectorsS ? first.sectorsS.map((v, i) => ({ n: i + 1, byS: (ms(v) - ms(best.sectorsS![i]!)) / 1000 })).sort((a, b) => b.byS - a.byS) : []
  return { firstN: first.n, firstS: first.timeS, byS: (ms(first.timeS) - ms(best.timeS)) / 1000, ...(thirds[0] && thirds[0].byS > 0 ? { third: thirds[0] } : {}) }
}
const recordingOf = async (token: string): Promise<Session | null> => {
  const now = store.get().session
  if (now && tokenOf(now) === token) return now
  const rec = (await listSessions()).find((r) => tokenOf(r) === token)
  return (rec?.cached && (await get<CachedSession>('cache', rec.id).catch(() => undefined))?.session) || null
}
const outlineOf = (t: LapTelemetry): Track['outline'] => t.x.filter((_, i) => i % 7 === 0).map((x, i) => [x, t.y[i * 7]!])
const bestLap = (s: Session): Lap | undefined => s.laps.find((l) => l.n === s.summary.fastestN) ?? s.laps.filter((l) => l.valid).sort((a, b) => a.timeS - b.timeS)[0]

export async function taleOfSession(id: string): Promise<Tale> {
  const r = await withOwn()
  if (id === 'open' || id.startsWith('r.')) {
    const s = id === 'open' ? store.get().session : await recordingOf(id.slice(2))
    if (!s) throw lost('That recording')
    return taleOfRecording(s, r)
  }
  const p = (await lapsOf([id], r)).get(id)
  if (!p) throw lost('This session')
  const from = p.mine ? (await sourcesOf([id])).get(id) : undefined, rec = from ? await recordingOf(from).catch(() => null) : null, best = rec && bestLap(rec), track = await api.track(p.track.id)
  const clean = p.session?.laps.filter((l) => !l.off).length ?? 0
  const near = await nearOf(r, p), next = nextOf(near), place = await placeOf(r, p)
  const gain = clean < 3 ? undefined : (rec && best && ms(best.timeS) === ms(p.lapTimeS) ? await gainIn(rec, best, track.track.outline) : undefined) ?? (p.session && gainOf(p.session))
  return finish({ session: id }, {
    title: p.track.name, sub: [p.vehicleClass, p.conditions].join(' · '), who: p.author, mine: !!p.mine, sample: !import.meta.env.VITE_ONLINE && r.sample(p.author.id), best: { timeS: p.lapTimeS, line: p.trace, post: p, ...(p.session ? { n: p.session.bestN } : {}) },
    ...(place ? { place } : {}), ...(p.session ? { session: p.session } : {}), ...(gain ? { gain } : {}), ...(near ? { near } : {}), ...(next ? { next } : {}),
  }, p.session?.laps.length ?? 1, 1)
}
async function taleOfRecording(s: Session, r: Reader): Promise<Tale> {
  const best = bestLap(s), tele = best && telemetryOfLap(s, best)
  if (!best || !tele) throw lost('A timed lap of this recording')
  const outline = outlineOf(tele), at = trackLike({ name: s.track.name ?? '', lengthM: tele.lengthM, outline }, (await api.tracks())), me = r.me ?? r.person(r.id)!, demo = !!store.get().demo && store.get().session === s
  const valid = s.laps.filter((l) => l.valid), laps = valid.map((l) => ({ n: l.n, timeS: ms(l.timeS) / 1000, ...(l.clean ? {} : { off: true }) })), gain = valid.filter((l) => l.clean).length < 3 ? undefined : await gainIn(s, best, at?.outline ?? outline)
  // Nearest quicker, by the shape of the track: a public lap of one's own class where it is known.
  let near: Near | undefined
  if (import.meta.env.VITE_ONLINE && at) r = await reader({ track: at.id, ...(me.vehicleClass ? { vehicleClass: me.vehicleClass } : {}) })
  const quicker = at && !demo ? r.posts.filter((p) => p.track.id === at.id && ranked(p) && p.author.id !== r.id && !r.muted(p.author.id) && (!me.vehicleClass || p.vehicleClass === me.vehicleClass) && ms(p.lapTimeS) < ms(best.timeS)).sort((a, b) => b.lapTimeS - a.lapTimeS)[0] : undefined
  const whole = quicker && ((await lapsOf([quicker.id], r)).get(quicker.id) ?? quicker)
  if (at && quicker && whole) near = { user: quicker.author, timeS: quicker.lapTimeS, byS: (ms(best.timeS) - ms(quicker.lapTimeS)) / 1000, level: isLevel((ms(best.timeS) - ms(quicker.lapTimeS)) / 1000, lapLevel({ trace: tele }, whole)), vehicleClass: quicker.vehicleClass, post: whole, face: await api.telemetry(quicker.id).then((t) => faceOf(tele, t, at.outline)).catch(() => null) }
  const next = nextOf(near)
  return finish({ session: 'open' }, { title: at?.name ?? s.track.name ?? 'My track', sub: demo ? 'Synthetic demo' : `${valid.length} laps`, who: me, mine: true, sample: false, open: store.get().session === s, best: { timeS: ms(best.timeS) / 1000, line: tele, n: best.n },
    ...(laps.length > 1 ? { session: { bestN: best.n, laps } } : {}), ...(gain ? { gain } : {}), ...(near ? { near } : {}), ...(next ? { next } : {}) }, valid.length, 1)
}
function finish(of: Recap['of'], t: Omit<Tale, 'recap'>, laps: number, tracks: number): Tale {
  const { best, gain, near, next } = t
  return { ...t, recap: { of, laps, tracks, bestLap: best?.post ? refOf(best.post) : null, by: t.who, ...(best?.post ? { best: best.post } : {}), ...(t.session ? { times: t.session.laps.map((l) => l.timeS) } : {}),
    ...(gain && best ? { gain: { firstS: gain.firstS, bestS: best.timeS, byS: gain.byS, ...(gain.cut ? { corner: { n: gain.cut.corner, ms: gain.cut.ms } } : {}) } } : {}),
    ...(near ? { near: { post: near.post, byS: near.byS, notes: 0 } } : {}), ...(next ? { next: { corner: next.corner, ms: -next.ms } } : {}) } }
}

const YEAR = 300 * 864e5
export async function taleOfTime(from: number, to: number, handle?: string): Promise<Tale> {
  const r = import.meta.env.VITE_ONLINE ? await reader({ handle: handle ?? (await whoReads()).me?.handle }) : await reader(), who = handle === undefined ? r.me : r.byHandle(handle)
  if (!who) throw lost(handle === undefined ? 'Your profile' : 'That driver')
  const all = r.posts.filter((p) => p.author.id === who.id && driven(p) && p.createdAt < to), laps = all.filter((p) => p.createdAt >= from), title = new Date((from + to) / 2).toLocaleDateString(LANG, to - from > YEAR ? { year: 'numeric' } : { month: 'long' })
  const by = new Map<string, LapPost[]>()
  for (const p of laps) { const k = `${p.track.id}|${p.vehicleClass}`; by.set(k, [...by.get(k) ?? [], p]) }
  const quick = (l: readonly LapPost[]): LapPost => [...l].sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)[0]!
  const bests = [...by.values()].map(quick), whole = await lapsOf(bests.map((p) => p.id), r)
  const grounds = (await Promise.all([...by.values()].map(async (l): Promise<Ground> => {
    const best = quick(l), before = all.filter((p) => p.track.id === best.track.id && p.vehicleClass === best.vehicleClass && p.conditions === best.conditions && p.createdAt < from), first = before.length ? quick(before) : firstAlike(l) ?? best
    await lined([[first, best]])
    return { name: best.track.name, id: best.track.id, vehicleClass: best.vehicleClass, bestS: best.lapTimeS, gainS: level(first, best) ? 0 : Math.max(0, (ms(first.lapTimeS) - ms(best.lapTimeS)) / 1000), laps: l.length, line: whole.get(best.id)!.trace, two: { a: first.id, b: best.id, before: !!before.length } }
  }))).sort((a, b) => b.gainS - a.gainS || b.laps - a.laps)
  // The one that stands nearest to its record.
  const top = [...bests].sort((a, b) => (a.toRecordS ?? Infinity) / a.lapTimeS - (b.toRecordS ?? Infinity) / b.lapTimeS)[0], best = top && whole.get(top.id), near = best && await nearOf(r, best), next = nextOf(near), place = best && (await placeOf(r, best))
  const met = who.id === r.id ? recordOf((await duels(who.handle)).filter((d) => d.endsAt >= from && d.endsAt < to)) : []
  const t = finish({ from, to }, { title, sub: who.name, who, mine: who.id === r.id, sample: !import.meta.env.VITE_ONLINE && r.sample(who.id), best: best ? { timeS: best.lapTimeS, line: best.trace, post: best } : null, ...(place ? { place } : {}), ...(near ? { near } : {}), ...(next ? { next } : {}),
    time: { timed: laps.reduce((n, p) => n + (p.session?.laps.length ?? 1), 0), days: new Set(laps.map((p) => new Date(p.createdAt).toDateString())).size, records: laps.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length, duels: { won: met.reduce((n, m) => n + m.won, 0), lost: met.reduce((n, m) => n + m.lost, 0) }, grounds } }, laps.length, new Set(laps.map((p) => p.track.id)).size)
  return t
}
/** `2026-12`, `2026`: from and to, on this machine's calendar. */
export function timeOf(arg: string): [number, number] | null {
  const m = /^(\d{4})(?:-(\d\d))?$/.exec(arg)
  if (!m) return null
  const y = +m[1]!, k = m[2] === undefined ? null : +m[2] - 1
  return k === null ? [+new Date(y, 0, 1), +new Date(y + 1, 0, 1)] : k >= 0 && k < 12 ? [+new Date(y, k, 1), +new Date(y, k + 1, 1)] : null
}
/** The two laps of where most was gained, as they are sent; null where no two are further apart than the clocks can tell. */
export async function grewIn(t: Tale): Promise<{ what: Attach; words: string } | null> {
  for (const g of t.time?.grounds ?? []) if (g.gainS) {
    const got = await lapsOf([g.two.a, g.two.b]), a = got.get(g.two.a), b = got.get(g.two.b)
    if (a && b && !isLevel(g.gainS, lapLevel(a, b))) return { what: { kind: 'compare', a: b.id, b: a.id }, words: `${t.mine ? '' : `${t.who.name}, `}${t.title} at ${g.name}: ${g.gainS.toFixed(3)} s quicker than ${g.two.before ? 'the best before' : 'on the first day'}` }
  }
  return null
}
