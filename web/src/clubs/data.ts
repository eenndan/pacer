// A club's own things beside its laps (WEB-256): planned telemetry days, the week's corner its maker chose, coaching notes at corners, friends whose
// laps came as files, and the cover. Each is a small record that names ids; every figure is worked out anew from the laps (rules.ts).
import { timesOf, type CornerTimes, type TrackCorner } from '../community/api/corners'
import { cornerLine, factsOf } from '../community/facts'
import { lapsOf, reader, signedIn, visible, type Reader } from '../community/reader'
import { dice, HOUR } from '../community/scenes'
import { collection, newId } from '../community/store'
import { CLUB_NOTE_MAX } from '../community/types'
import { isFriend, letters, LETTERS } from '../friends/letters'
import { api } from '../social/api'
import { SocialError, type ClubPage, type LapPost, type Track, type User, type VehicleClass } from '../social/contracts'
import { ranked } from '../social/maths'
import { plainText } from '../social/outside'
import { bestIn, groundOf, holders, isoOf, keyOf, meetOf, meetsOf, standing, weekOf, weekStart, type DayLap, type Meet, type Place } from './rules'

interface Base { id: string; by: string; at: number }
interface KeptDay extends Base { club: string; day: string; title?: string }
interface KeptCorner extends Base { club: string; week: number; track: string; vehicleClass: VehicleClass; corner: number }
interface KeptNote extends Base { club: string; track: string; vehicleClass: VehicleClass; corner: number; text: string }
interface KeptGuest extends Base { club: string; user: string }
interface KeptCover extends Base { track: string }
const days = collection<KeptDay>('club-days'), corners = collection<KeptCorner>('club-corners'), notes = collection<KeptNote>('club-notes'), guests = collection<KeptGuest>('club-guests'), covers = collection<KeptCover>('club-covers')
export const CLUBS = ['club-days', 'club-corners', 'club-notes', 'club-guests', 'club-covers', LETTERS] as const

// ---- who, and which laps ---------------------------------------------------------------------------------

export interface Lap extends DayLap { post: LapPost }
export interface Here { r: Reader; club: ClubPage; /** Friends the reader added; they are in it in this browser alone. */ friends: User[]; people: User[]; laps: Lap[] }
/** Online only: the tracks a day is planned at, which may be nobody's yet. */
const plannedAt = async (club: string): Promise<string[]> => [...new Set((await days.list()).flatMap((d) => (d.club === club ? meetOf(d.day)?.track ?? [] : [])))].slice(0, 50)
export async function hereOf(id: string, r?: Reader): Promise<Here> {
  const from = import.meta.env.VITE_ONLINE ? await reader({ club: id, tracks: await plannedAt(id) }) : r ?? (await reader()), [club, asked, came] = await Promise.all([api.club(id), guests.list(), letters(from)])
  const friends = asked.filter((g) => g.club === id && g.by === from.id).flatMap((g) => { const u = from.person(g.user); return u && isFriend(from, u) && !from.blocked(u.id) ? [u] : [] })
  const members = new Set(club.people.map((u) => u.id)), sent = new Set(friends.map((u) => u.id)), driven = new Map(came.map((l) => [l.post, l.drivenOn]))
  // A lap out of a file ranks nowhere, and is a friend's all the same. It says itself when it was driven; of the others it is known when they were shared.
  const laps = from.posts.filter((p) => (p.source ? sent.has(p.author.id) : members.has(p.author.id) && ranked(p)))
    .map((post): Lap => ({ id: post.id, who: post.author.id, s: post.lapTimeS, on: driven.get(post.id) ?? isoOf(post.createdAt), track: post.track.id, vehicleClass: post.vehicleClass, conditions: post.conditions, post }))
  return { r: from, club, friends, people: [...club.people, ...friends.filter((u) => !members.has(u.id))], laps }
}
const mayWrite = (h: Here): User => {
  const me = signedIn(h.r)
  if (!h.club.member) throw new SocialError('forbidden', 'Join the club first.')
  return me
}
const mayRun = (h: Here): User => {
  const me = signedIn(h.r)
  if (!h.club.mine) throw new SocialError('forbidden', 'Only who made the club can do that.')
  return me
}

/** Friends who are not in the club yet, or are: whose laps the reader has. */
export const friendsOf = (r: Reader): User[] => r.people.filter((u) => isFriend(r, u) && !r.blocked(u.id))
export async function addFriend(club: string, user: string, on: boolean): Promise<void> {
  const h = await hereOf(club), me = mayWrite(h), id = `${club}|${user}`
  if (on) await guests.put({ id, by: me.id, at: Date.now(), club, user })
  else await guests.remove(id)
}

// ---- the cover --------------------------------------------------------------------------------------------

export const coverOf = async (club: string): Promise<string | null> => (await covers.get(club))?.track ?? null
export async function setCover(club: string, track: string): Promise<void> {
  const h = await hereOf(club), me = mayRun(h)
  await covers.put({ id: club, by: me.id, at: Date.now(), track })
}

// ---- telemetry days ---------------------------------------------------------------------------------------

export interface Day extends Meet { key: string; trackName: string; laps: Lap[]; title?: string; /** Kept by the reader: it can be taken away. */ id?: string }
const dressed = (h: Here, m: Meet): Day => ({ ...m, key: keyOf(m), trackName: h.r.track(m.track)?.name ?? '', laps: bestIn(h.laps, m) })
/** Those that were planned, and those that simply happened, the newest first. */
export async function daysOf(h: Here): Promise<Day[]> {
  const planned = (await days.list()).filter((d) => d.club === h.club.id && visible(h.r, { by: d.by })).flatMap((d): Day[] => { const m = meetOf(d.day); return m && h.r.track(m.track) ? [{ ...dressed(h, m), ...(d.title ? { title: d.title } : {}), ...(d.by === h.r.id ? { id: d.id } : {}) }] : [] })
  const had = new Set(planned.map((d) => d.key)), found = meetsOf(h.laps).filter((m) => !had.has(keyOf(m)) && h.r.track(m.track)).map((m) => dressed(h, m))
  return [...planned, ...found].sort((a, b) => (a.to < b.to ? 1 : a.to > b.to ? -1 : b.laps.length - a.laps.length))
}
export async function planDay(club: string, m: Meet, title: string): Promise<string> {
  const h = await hereOf(club), me = mayWrite(h), key = keyOf(m), t = plainText(title).trim().slice(0, 80)
  if (!meetOf(key)) throw new SocialError('invalid', 'The last day comes before the first.')
  await days.put({ id: newId('cd'), by: me.id, at: Date.now(), club, day: key, ...(t ? { title: t } : {}) })
  return key
}
export const dropDay = (id: string): Promise<void> => days.remove(id)

const trackOf = (h: Here, id: string): Track => { const t = h.r.track(id); if (!t) throw new SocialError('not-found', "That track isn't here any more."); return t }
const whole = async (h: Here, laps: readonly LapPost[]): Promise<LapPost[]> => { const all = await lapsOf(laps.map((p) => p.id), h.r); return laps.flatMap((p) => all.get(p.id) ?? []) }

export interface DayPage { h: Here; day: Day; /** Whole, the quickest first. */ laps: LapPost[]; times: CornerTimes | null; /** The same drivers with every lap they have here. */ ever: number }
/** So many are laid over each other at once; the quickest. */
const MOST = 12
export async function dayPage(club: string, key: string): Promise<DayPage> {
  const h = await hereOf(club), m = meetOf(key)
  if (!m) throw new SocialError('not-found', "That day isn't here any more.")
  const track = trackOf(h, m.track), day = (await daysOf(h)).find((d) => d.key === key) ?? dressed(h, m), laps = await whole(h, day.laps.slice(0, MOST).map((l) => l.post))
  return { h, day: { ...day, trackName: track.name }, laps, times: laps.length > 1 ? await timesOf(track, laps, m.vehicleClass) : null, ever: bestIn(h.laps, { ...m, from: '2000-01-01', to: '9999-12-31' }).length }
}

// ---- grounds: where the club drives -----------------------------------------------------------------------

export interface Where { track: string; trackName: string; vehicleClass: VehicleClass; drivers: number; laps: Lap[] }
/** The tracks and classes with the most of its drivers in the dry, home first among equals; `before`: by the laps there were by then. */
export function groundsOf(h: Here, before = Infinity): Where[] {
  const by = new Map<string, Where>()
  for (const l of h.laps) {
    if (l.conditions !== 'Dry' || l.post.createdAt >= before) continue
    const k = groundOf(l), w = by.get(k) ?? { track: l.track, trackName: l.post.track.name, vehicleClass: l.post.vehicleClass, drivers: 0, laps: [] }
    w.laps.push(l)
    w.drivers = new Set(w.laps.map((x) => x.who)).size
    by.set(k, w)
  }
  const home = h.club.homeTrack?.id
  return [...by.values()].sort((a, b) => b.drivers - a.drivers || Number(b.track === home) - Number(a.track === home) || (a.trackName < b.trackName ? -1 : a.trackName > b.trackName ? 1 : a.vehicleClass < b.vehicleClass ? -1 : 1))
}
/** Every dry lap there, measured on one set of corners. A driver with very many: their quickest. */
async function measured(h: Here, track: string, vehicleClass: string): Promise<CornerTimes> {
  const n = new Map<string, number>(), all = h.laps.filter((l) => l.track === track && l.vehicleClass === vehicleClass && l.conditions === 'Dry').sort((a, b) => a.s - b.s || (a.id < b.id ? -1 : 1))
  return timesOf(trackOf(h, track), all.filter((l) => { const k = (n.get(l.who) ?? 0) + 1; n.set(l.who, k); return k <= 8 }).map((l) => l.post), vehicleClass)
}

// ---- the week's corner ------------------------------------------------------------------------------------

export interface Row extends Place { post: LapPost }
export interface Week { week: number; endsAt: number; over: boolean; track: string; trackName: string; vehicleClass: VehicleClass; corner: number; /** Where it is on `line`. */ from: number; to: number; line: LapPost; rows: Row[]; best: Row[]; chosen: boolean }
export async function weekAt(h: Here, week: number): Promise<Week | null> {
  const own = await corners.get(`${h.club.id}|${week}`), from = weekStart(week)
  // Chosen by nobody, the corner follows from the week and the laps there were before it, so it stays what it is until Monday.
  const places = groundsOf(h, from).filter((w) => w.drivers > 1), d = dice(`corner ${h.club.id} ${week}`), where = own ?? (places.length ? places[((week % places.length) + places.length) % places.length]! : null)
  if (!where || !h.r.track(where.track)) return null
  const t = await measured(h, where.track, where.vehicleClass)
  const passes = (k: number) => t.laps.map((p, i) => ({ id: p.id, who: p.author.id, at: p.createdAt, ms: t.ms[i]![2 * k + 1]!, level: t.level[i]![2 * k + 1]! }))
  // One that somebody held clear of the rest when the week began, if there is one: there is something to take.
  const all = t.corners.map((_, k) => k), held = all.filter((k) => { const was = standing(passes(k), week - 1); return was.length > 1 && holders(was).length === 1 })
  const at = own ? t.corners.findIndex((c) => c.n === own.corner) : t.ms.length ? d.pick(held.length ? held : all) : -1
  if (!t.ms.length || at < 0) return null
  const rows = standing(passes(at), week).map((p): Row => ({ ...p, post: t.laps.find((x) => x.id === p.id)! }))
  const [line] = await whole(h, [t.laps[0]!]), c = t.corners[at]!
  return !line ? null : { week, endsAt: weekStart(week + 1), over: Date.now() >= weekStart(week + 1), track: where.track, trackName: h.r.track(where.track)!.name, vehicleClass: where.vehicleClass, corner: c.n, from: c.enter, to: c.exit, line, rows, best: holders(rows) as Row[], chosen: !!own }
}
export const weeksOf = async (h: Here): Promise<{ now: Week | null; last: Week | null }> => { const w = weekOf(Date.now()), [now, last] = await Promise.all([weekAt(h, w), weekAt(h, w - 1)]); return { now, last: last?.rows.length ? last : null } }
export async function chooseCorner(club: string, x: { track: string; vehicleClass: VehicleClass; corner: number } | null): Promise<void> {
  const h = await hereOf(club), me = mayRun(h), week = weekOf(Date.now()), id = `${club}|${week}`
  if (x) await corners.put({ id, by: me.id, at: Date.now(), club, week, track: x.track, vehicleClass: x.vehicleClass, corner: x.corner })
  else await corners.remove(id)
}

// ---- coaching notes at corners ----------------------------------------------------------------------------

export interface Note { id: string; author: User; at: number; corner: number; text: string; mine: boolean; sample: boolean }
export interface Bench { where: Where; corners: TrackCorner[]; line: LapPost; notes: Note[]; /** Each corner: who is quickest there, by how much over the next, and the laps to look at. */ quick: Map<number, Quick> }
export interface Quick { by: LapPost; others: LapPost | null; ms: number; level: boolean; /** The reader's own quickest pass there. */ mine: { post: LapPost; ms: number; level: boolean } | null }
export async function benchOf(h: Here, w: Where): Promise<Bench | null> {
  const t = await measured(h, w.track, w.vehicleClass)
  if (!t.ms.length) return null
  const quick = new Map(t.corners.map((c, k): [number, Quick] => {
    const rows = standing(t.laps.map((p, i) => ({ id: p.id, who: p.author.id, at: 0, ms: t.ms[i]![2 * k + 1]!, level: t.level[i]![2 * k + 1]! })), 1), post = (p: Place) => t.laps.find((x) => x.id === p.id)!, tops = holders(rows), mine = rows.find((p) => p.who === h.r.id)
    return [c.n, { by: post(rows[0]!), others: rows[1] ? post(rows[1]) : null, ms: rows[1]?.gapMs ?? 0, level: tops.length > 1, mine: mine ? { post: post(mine), ms: mine.gapMs, level: tops.includes(mine) } : null }]
  }))
  const own = (await notes.list()).filter((n) => n.club === h.club.id && n.track === w.track && n.vehicleClass === w.vehicleClass && t.corners.some((c) => c.n === n.corner) && visible(h.r, { by: n.by }))
    .flatMap((n): Note[] => { const author = h.r.person(n.by); return author ? [{ id: n.id, author, at: n.at, corner: n.corner, text: n.text, mine: n.by === h.r.id, sample: h.r.sample(n.by) }] : [] })
  const [line] = await whole(h, [t.laps[0]!])
  return line ? { where: w, corners: t.corners, line, notes: [...own, ...(h.club.sample ? await sampleNotes(h, t) : [])].sort((a, b) => a.corner - b.corner || a.at - b.at), quick } : null
}
const SAY = ['Look here first.', 'This is the one to work on.', 'Watch the two laps side by side here.']
/** What the quickest of a sample club wrote for the one furthest behind: at the two corners where the two laps are most apart, in measured figures. */
async function sampleNotes(h: Here, t: CornerTimes): Promise<Note[]> {
  const best = [...new Map([...t.laps].reverse().map((p) => [p.author.id, p])).values()].filter((p) => h.r.sample(p.author.id)).sort((a, b) => a.lapTimeS - b.lapTimeS), quick = best[0], slow = best[best.length - 1]
  if (!quick || !slow || quick === slow || !visible(h.r, { by: quick.author.id, with: [slow.author.id] })) return []
  const [a, b] = await whole(h, [slow, quick]), f = a && b ? await factsOf(a, b).catch(() => null) : null, d = dice(`notes ${h.club.id} ${quick.id}`), at = Math.max(slow.createdAt, quick.createdAt)
  if (!f) return []
  return f.lost.slice(0, 2).flatMap((r, i): Note[] => { const when = at + (3 + 5 * i) * HOUR; return when > Date.now() ? [] : [{ id: `cn~${h.club.id}~${quick.id}~${r.n}`, author: quick.author, at: when, corner: r.n, text: `${slow.author.name} loses ${cornerLine(r).replace(/^C\d+: /, '')}. ${d.pick(SAY)}`, mine: false, sample: true }] })
}
export async function pinNote(club: string, x: { track: string; vehicleClass: VehicleClass; corner: number; text: string }): Promise<void> {
  const h = await hereOf(club), me = mayWrite(h), text = plainText(x.text).trim()
  if (!text || text.length > CLUB_NOTE_MAX) throw new SocialError('invalid', `A note has up to ${CLUB_NOTE_MAX} letters.`)
  await notes.put({ id: newId('cn'), by: me.id, at: Date.now(), club, track: x.track, vehicleClass: x.vehicleClass, corner: x.corner, text })
}
export const dropNote = (id: string): Promise<void> => notes.remove(id)
/** For who picks a corner of a track. */
export const cornersAt = async (h: Here, w: Where): Promise<number[]> => (await measured(h, w.track, w.vehicleClass)).corners.map((c) => c.n)

/** What the reader kept of a club that is closed. */
export async function dropClub(club: string): Promise<void> {
  const { id } = await reader(), of = <T extends Base & { club: string }>(all: T[]) => all.filter((x) => x.club === club && x.by === id).map((x) => x.id)
  await Promise.all([days.list().then((l) => days.remove(...of(l))), corners.list().then((l) => corners.remove(...of(l))), notes.list().then((l) => notes.remove(...of(l))), guests.list().then((l) => guests.remove(...of(l))), covers.remove(club)])
}
