// 13 A day at a track (SRV-46; docs/BACKEND-PLAN.md, "A day"). Collections: `days`, `day-asks`, `day-laps`, `day-words`. In the app that stays on this machine the only
// people are the sample drivers: they answer when asked, and bring the laps they have there. Nothing of a day is kept but who was asked and which laps are in or out.
import type { LapPost, User } from '../../social/contracts'
import { SocialError } from '../../social/contracts'
import { endOf, forHome, forTrack, isoOf, midnight, starts } from '../../days/when'
import { SAMPLE_DAY, sampleDay } from '../../days/sample'
import { lapsOf, lost, reader, signedIn, visible, type Reader } from '../reader'
import { dice, soonest, worldOf } from '../scenes'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { DAY_CLOSES_MS, DAY_LATE_MS, DAY_WORDS_MAX, foundDay, type DayCard, type DayNear, type DayPage, type DayWord } from '../types'

const DAY = 864e5, SEC = 1000, FACES = 5, ASKABLE = 24
interface KeptDay { id: string; by: string; at: number; trackId: string; from: number }
interface Ask { id: string; by: string; at: number; day: string; user: string }
interface Within { id: string; by: string; at: number; day: string; lap: string; within: boolean }
interface Word { id: string; by: string; at: number; day: string; text: string }
const kept = collection<KeptDay>('days'), asks = collection<Ask>('day-asks'), within = collection<Within>('day-laps'), said = collection<Word>('day-words')
/** What a page of days listens to. */
export const DAYS = ['days', 'day-asks', 'day-laps', 'day-words'] as const

const own = (r: Reader, p: LapPost): boolean => p.author.id === r.id && !p.source && !p.demo
const mutual = (r: Reader, id: string): boolean => r.follows(r.id, id) && r.follows(id, r.id) && !r.blocked(id) && !r.muted(id)
const state = (to: number): DayCard['state'] => (Date.now() >= to + DAY_CLOSES_MS ? 'over' : 'open')
const quickest = (a: LapPost, b: LapPost): number => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt
const trackOf = (p: LapPost): DayCard['track'] => ({ id: p.track.id, name: p.track.name, country: p.track.country, lengthM: p.track.lengthM })
/** Each driver once, the quickest first. */
const peopleIn = (laps: readonly LapPost[]): User[] => [...new Map(laps.map((p) => [p.author.id, p.author])).values()]
/** When a sample driver who was asked says yes. */
const yesAt = (a: Ask): number => a.at + (12 + dice(`day ${a.id}`).int(0, 40)) * SEC

interface Seen { laps: LapPost[]; there: User[]; waiting: User[] }
async function seen(r: Reader, d: KeptDay): Promise<Seen> {
  const [asked, moved] = await Promise.all([asks.list(), within.list()]), mine = asked.filter((a) => a.day === d.id && r.person(a.user) && !r.blocked(a.user)), now = Date.now(), put = new Map(moved.filter((m) => m.day === d.id).map((m) => [m.lap, m.within]))
  soonest(Math.min(...mine.map(yesAt).filter((at) => at > now)))
  const yes = new Set(mine.filter((a) => yesAt(a) <= now).map((a) => a.user)), at = r.posts.filter((p) => p.track.id === d.trackId)
  const laps = at.filter((p) => (own(r, p) ? put.get(p.id) ?? (p.createdAt >= d.from && p.createdAt < endOf(d.from)) : yes.has(p.author.id))).sort(quickest)
  const some = (on: boolean): User[] => mine.filter((a) => yes.has(a.user) === on).map((a) => r.person(a.user)!)
  return { laps, there: [...new Map([...peopleIn(laps), ...(r.me ? [r.me] : []), ...some(true)].map((u) => [u.id, u])).values()], waiting: some(false) }
}
async function bests(r: Reader, laps: readonly LapPost[]): Promise<LapPost[]> {
  const best = new Map<string, string>()
  for (const p of laps) { const k = `${p.author.id}|${p.vehicleClass}|${p.conditions}`; if (!best.has(k)) best.set(k, p.id) }
  const whole = await lapsOf([...best.values()], r)
  return [...best.values()].flatMap((id) => whole.get(id) ?? [])
}
const card = (id: string, made: boolean, track: DayCard['track'], from: number, who: readonly User[], more: Partial<DayCard> = {}): DayCard =>
  ({ id, made, track, date: isoOf(from), from, to: endOf(from), state: state(endOf(from)), people: who.slice(0, FACES), drivers: who.length, ...more })
const foundLaps = (r: Reader, track: string, from: number): LapPost[] => r.posts.filter((p) => p.track.id === track && p.createdAt >= from && p.createdAt < endOf(from) && !p.source && !p.demo && (own(r, p) || mutual(r, p.author.id))).sort(quickest)

/** The reader's: made, found, with their own laps alone; and that of the sample drivers. The last first. */
export async function days(): Promise<DayCard[]> {
  const r = await reader(), out: DayCard[] = [], mine = (await kept.list()).filter((d) => d.by === r.id)
  for (const d of mine) { const track = r.track(d.trackId), s = await seen(r, d); if (track) out.push(card(d.id, true, track, d.from, s.there, { me: 'in' })) }
  const first = starts()[0]!, had = new Set<string>()
  for (const p of r.posts) if (own(r, p) && p.createdAt >= first) {
    const from = midnight(p.createdAt), id = foundDay(p.track.id, from)
    if (had.has(id) || mine.some((d) => d.trackId === p.track.id && d.from === from)) continue
    had.add(id)
    const laps = foundLaps(r, p.track.id, from), who = peopleIn(laps)
    out.push(card(id, false, trackOf(p), from, who))
  }
  const s = await sample(r)
  if (s) out.push(card(SAMPLE_DAY, true, trackOf(s.laps[0]!), s.from, peopleIn(s.laps), { sample: true }))
  return out.sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.from - a.from)
}
/** The one to tell of on a lap, at a track, or on Home. */
export async function dayNear(at: { lap?: string; track?: string } = {}): Promise<DayNear | null> {
  const all = (await days()).filter((d) => !d.sample)
  if (at.lap === undefined) return at.track === undefined ? forHome(all) : forTrack(all.filter((d) => d.track.id === at.track))
  const r = await reader(), p = r.lap(at.lap), here = all.filter((d) => d.track.id === p?.track.id)
  if (!p || p.source || p.demo) return null
  for (const d of here) if (d.made) {
    const { laps } = await seen(r, (await kept.get(d.id))!)
    if (laps.some((x) => x.id === p.id)) return d
    if (own(r, p) && !laps.some((x) => own(r, x)) && p.createdAt >= d.to && p.createdAt < d.to + DAY_LATE_MS && !(await within.get(`${d.id} ${p.id}`))) return { ...d, fits: true }
  }
  return here.find((d) => !d.made && d.drivers > 1 && foundLaps(r, d.track.id, d.from).some((x) => x.id === p.id)) ?? null
}
async function sample(r: Reader): Promise<ReturnType<typeof sampleDay>> {
  const s = sampleDay(await worldOf(r))
  if (!s) return null
  const laps = s.laps.filter((p) => r.lap(p.id) && visible(r, { by: p.author.id }, 'page')).sort(quickest)
  return laps.length ? { ...s, laps, said: s.said.filter((w) => visible(r, { by: w.by.id })) } : null
}
const NONE = { own: [], askable: [], waiting: [] }

/** `key`: out of a link; there is none here. */
export async function day(id: string, _key?: string): Promise<DayPage> {
  const r = await reader()
  if (id === SAMPLE_DAY) {
    const s = await sample(r)
    if (!s) throw lost('This day')
    const who = peopleIn(s.laps)
    return { ...card(id, true, trackOf(s.laps[0]!), s.from, who, { sample: true }), people: who, laps: s.laps.length, bests: await bests(r, s.laps), ...NONE }
  }
  const f = /^(.+)~(\d{12,14})$/.exec(id)
  if (f) {
    const laps = foundLaps(r, f[1]!, Number(f[2])), who = peopleIn(laps), mine = laps.find((p) => own(r, p))
    if (!mine) throw lost('This day')
    return { ...card(id, false, trackOf(mine), Number(f[2]), who), people: who, laps: laps.length, bests: await bests(r, laps), ...NONE }
  }
  const d = await kept.get(id), track = d && r.track(d.trackId)
  if (!d || d.by !== r.id || !track) throw lost('This day')
  const s = await seen(r, d), moved = new Map((await within.list()).filter((m) => m.day === id).map((m) => [m.lap, m.within])), asked = new Set((await asks.list()).filter((a) => a.day === id).map((a) => a.user))
  const others = r.posts.filter((p) => p.track.id === d.trackId && r.sample(p.author.id) && !asked.has(p.author.id) && visible(r, { by: p.author.id }))
  return { ...card(id, true, track, d.from, s.there, { me: 'in' }), people: s.there, laps: s.laps.length, bests: await bests(r, s.laps), waiting: s.waiting,
    own: r.posts.filter((p) => own(r, p) && p.track.id === d.trackId && p.createdAt >= d.from && p.createdAt < endOf(d.from) + DAY_LATE_MS).map((p) => ({ id: p.id, lapTimeS: p.lapTimeS, at: p.createdAt, vehicleClass: p.vehicleClass, within: moved.get(p.id) ?? p.createdAt < endOf(d.from), visibility: p.visibility })),
    askable: peopleIn(others).slice(0, ASKABLE).map((user) => ({ user, there: true })) }
}
/** Of a day the reader has a lap of; twice it is the same one. */
export async function makeDay(trackId: string, from: number, _to?: number): Promise<DayPage> {
  const r = await reader(), me = signedIn(r), had = (await kept.list()).find((d) => d.by === me.id && d.trackId === trackId && Math.abs(d.from - from) < DAY / 2)
  if (had) return day(had.id)
  if (!r.posts.some((p) => own(r, p) && p.track.id === trackId && p.createdAt >= from && p.createdAt < endOf(from))) throw no('Post a lap of that day first.')
  const d: KeptDay = { id: newId('dy'), by: me.id, at: Date.now(), trackId, from }
  await kept.put(d)
  return day(d.id)
}
async function mine(id: string): Promise<{ r: Reader; d: KeptDay }> {
  const r = await reader(), me = signedIn(r), d = await kept.get(id)
  if (!d || d.by !== me.id) throw lost('This day')
  return { r, d }
}
/** No is how one leaves: of a day kept here nobody else is left then, and it goes. */
export async function joinDay(id: string, yes = true, _key?: string): Promise<DayPage | null> {
  if (yes) return day(id)
  await mine(id)
  for (const c of [asks, within, said]) await c.remove(...(await (c as typeof said).list()).filter((x) => x.day === id).map((x) => x.id))
  await kept.remove(id)
  return null
}
export async function askToDay(id: string, handles: readonly string[]): Promise<DayPage> {
  const { r, d } = await mine(id), had = new Set((await asks.list()).filter((a) => a.day === id).map((a) => a.user))
  const who = handles.flatMap((h) => { const u = r.byHandle(h); return u && r.sample(u.id) && !r.blocked(u.id) && !had.has(u.id) ? [u] : [] })
  await asks.put(...who.map((u, i): Ask => ({ id: `${d.id} ${u.id}`, by: r.id, at: Date.now() + i * 3 * SEC, day: id, user: u.id })))
  return day(id)
}
export async function dayLink(_id: string): Promise<{ key: string; until: number }> { throw new SocialError('unavailable', 'A day kept in this browser has no link.') }
export async function putInDay(id: string, lap: string, on: boolean): Promise<DayPage> {
  const { r, d } = await mine(id), p = r.lap(lap)
  if (!p || !own(r, p) || p.track.id !== d.trackId || p.createdAt < d.from || p.createdAt >= d.from + DAY + DAY_LATE_MS) throw lost('That lap')
  await within.put({ id: `${id} ${lap}`, by: r.id, at: Date.now(), day: id, lap, within: on })
  return day(id)
}
/** After their yes, and nothing that they could not know. */
const YES = ['I was there too. My lap is in.', 'Count me in.', 'There it is. Good company that day.', 'My lap is in, be kind.', 'In. Same time next week?']
export async function dayTalk(id: string): Promise<DayWord[]> {
  const r = await reader()
  if (id === SAMPLE_DAY) return ((await sample(r))?.said ?? []).filter((w) => w.at <= Date.now()).map((w, i) => ({ id: `dw-s${i}`, author: w.by, text: w.text, at: w.at, sample: true }))
  await mine(id)
  const now = Date.now(), all = (await asks.list()).filter((a) => a.day === id && yesAt(a) + 4 * SEC <= now && visible(r, { by: a.user })), own = (await said.list()).filter((w) => w.day === id)
  return [...all.map((a): DayWord => ({ id: `dw-${a.id}`, author: r.person(a.user)!, text: dice(`word ${a.id}`).pick(YES), at: yesAt(a) + 4 * SEC, sample: true })), ...own.map((w): DayWord => ({ id: w.id, author: r.me!, text: w.text, at: w.at, mine: true }))].sort((a, b) => a.at - b.at)
}
export async function sayInDay(id: string, text: string, key?: string): Promise<void> {
  const { r } = await mine(id)
  await said.put({ id: newId('dw', key), by: r.id, at: Date.now(), day: id, text: words(text, DAY_WORDS_MAX, 'Write something first.') })
}
export const unsayInDay = (word: string): Promise<void> => said.remove(word)

/** For Activity (news/days.news.ts): who came into the reader's days, and those that are over. */
export async function dayNews(): Promise<{ day: string; track: string; at: number; who: User; text: 'in' | 'over'; sample?: true }[]> {
  const r = await reader(), all = await asks.list(), now = Date.now()
  if (!r.me) return []
  return (await kept.list()).filter((d) => d.by === r.id).flatMap((d) => {
    const track = r.track(d.trackId)?.name, yes = all.filter((a) => a.day === d.id && yesAt(a) <= now && r.person(a.user)), end = d.from + DAY + DAY_CLOSES_MS
    return !track ? [] : [...yes.map((a) => ({ day: d.id, track, at: yesAt(a), who: r.person(a.user)!, text: 'in' as const, sample: true as const })), ...(yes.length && end <= now ? [{ day: d.id, track, at: Math.max(end, yesAt(yes[0]!)), who: r.me!, text: 'over' as const }] : [])]
  })
}
