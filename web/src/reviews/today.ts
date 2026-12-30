// What came of what a coach advised, with the lap of the open recording among the days since (SRV-97.31): for the first page after a recording, before anything of it is posted. By the rule, the laps and the words of
// the list under Progress (since.ts, Became.tsx), so that no two pages have another figure for one corner; the list has it once the lap is posted. All of it is one's own: no other's laps but the coach's best, which one may see.
import { isoDay } from '../analysis/focus'
import type { Session } from '../contracts'
import { factsOf } from '../community/facts'
import { lapsOf, outlineOf, whoReads } from '../community/reader'
import type { Review, ReviewRequest } from '../community/types'
import { askCompare } from '../compare/ask'
import { openSlots, telemetryFor } from '../compare/storeLaps'
import { didAt } from '../compare/toTry'
import { spotsOf } from '../messages/places'
import { api } from '../social/api'
import type { LapPost, ProgressLap } from '../social/contracts'
import { dayOf } from '../social/dayOf'
import { comparedOf } from '../social/learn'
import { postsFrom } from '../social/mine'
import { to } from '../social/routes'
import { allCards } from '../store/card'
import { numberAt } from '../app/numberAt'
import { kindSaid } from '../app/runs'
import { mineHeld } from './Became'
import { againstSaid, becameSaid, dated, daysIn, gapSaid, heldTo, saidThere, type State, turned, verdictOf } from './since'

export interface Came {
  /** The corner as the track counts it, and on this recording. */ n: number; here: number
  by: string; /** What was said of that corner last. */ words: string; /** What the driver wrote down for it since, in their own words. */ own?: string; review: string; /** The answer among those to that question. */ answer: string
  says: string; /** Of the figure that is said, below 0 quicker; null where none is sure. */ s: number | null; state: State; more: string; /** '' where nothing is held against anything. */ against: string
  /** What one does otherwise there; '' for nothing that GPS can tell. */ did: string
  days: { on: string; says: string; gain: boolean; today: boolean }[]
  /** Beside whoever said it. */ left: { says: string; href: string } | null
  at: number; driven: number; track: string
  /** So much slower than the best dry lap here, s, and nobody wrote down why: it is asked first. */ ask?: number
  /** The words were changed after this was driven. */ later?: true
}
const NOW = 'now', DAY = 864e5, /** app/runs.ts RAIN. */ RAIN = 1.03, LAPS_ON: readonly string[] = ['Dry', 'Damp', 'Wet']
const cap = (t: string): string => t[0]!.toUpperCase() + t.slice(1)
/** The corners that were advised before this was driven, the last said first; none where the driver set out to do something else since. `sky`: what the recording's own record says of the weather, dry with nothing. */
export async function cameOf(s: Session, sky: string | undefined, live: () => boolean, /** There is something to say: room is made. */ wait: () => void = () => {}, most = 3): Promise<Came[]> {
  const wall = s.stats?.report?.wall ?? 0, best = s.laps.find((l) => l.n === s.summary.fastestN), on = isoDay(wall), c = s.corners
  if (!wall || !best || !on || !c?.list.length || !(c.refDistM > 0)) return []
  const who = await whoReads()
  if (!who.me) return []
  const all = (await mineHeld(who.me.id)).flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id) && v.at < wall).map((v) => ({ q, v })))
  if (!all.length || !live()) return []
  const slot = (await openSlots(best.n)).slots[0], name = (s.track.name ?? slot?.post.track.name ?? '').trim().toLowerCase()
  if (!slot || !live()) return []
  const there = all.filter(({ q: { lap } }) => (slot.post.track.id ? lap.track.id === slot.post.track.id : lap.track.name.trim().toLowerCase() === name)).sort((a, b) => b.v.at - a.v.at), top = there[0]
  if (!top) return []
  wait()
  // A corner's number is of the track, its time of the class: a rental lap is not held against one of a KZ. Which class a recording is of is known once it is posted, else it is the driver's own where that one was advised.
  const track = top.q.lap.track, [mine, own, outline, cards] = await Promise.all([api.progress(who.me.handle), postsFrom(s), outlineOf(track.id), allCards(who.id)])
  const here_ = mine.filter((t) => t.track.id === track.id), of = here_.find((t) => t.laps.some((l) => own.includes(l.id)))?.vehicleClass ?? slot.post.vehicleClass, vehicleClass = own.length || there.some((x) => x.q.lap.vehicleClass === of) ? of : top.q.lap.vehicleClass, said = there.filter((x) => x.q.lap.vehicleClass === vehicleClass)
  if (!said.length) return []
  // As it was then: a recording of three weeks ago that is opened again is not judged by what was driven since.
  const past = (here_.find((t) => t.vehicleClass === vehicleClass)?.laps ?? []).filter((l) => (l.droveOn ? l.droveOn <= on : l.createdAt <= wall + DAY)), conditions = (LAPS_ON.find((x) => x.toLowerCase() === sky) ?? 'Dry') as ProgressLap['conditions']
  // A lap that this recording gave already is this recording's.
  const others = past.filter((l) => !own.includes(l.id)), driest = Math.min(...others.flatMap((l) => (l.conditions === 'Dry' ? [l.lapTimeS] : []))), wet = !sky && best.timeS > driest * RAIN ? best.timeS - driest : 0
  const rest: ProgressLap[] = [...others, { id: NOW, lapTimeS: best.timeS, createdAt: wall, droveOn: on, conditions, timed: 1, levelS: slot.post.levelS } as ProgressLap], tele = await telemetryFor(slot)
  const key = (x: { v: Review }) => `${x.v.by.id} ${x.v.first}`, bests = new Map<string, Promise<LapPost | undefined>>()
  const bestOf = (handle: string) => { const p = bests.get(handle) ?? api.userLaps(handle, null, 100, { trackId: track.id }).then((r) => r.items.filter((l) => l.vehicleClass === vehicleClass && l.conditions === conditions && l.visibility !== 'private').sort((a, b) => a.lapTimeS - b.lapTimeS)[0], () => undefined); bests.set(handle, p); return p }
  /** The lap of now beside another. */
  const beside = async (id: string) => { const answer = await askCompare({ laps: [tele, await api.telemetry(id)], ref: 0, outline }); return { answer, row: (n: number) => comparedOf(answer, 1).compared.rows.find((r) => r.n === n) } }
  /** Opened on another day than it was driven. */
  const now_ = isoDay(Date.now()) === on ? (t: string): string => t : (t: string): string => dated(t, dayOf({ createdAt: wall, droveOn: on }).on)
  const one = async ({ q, v }: { q: ReviewRequest; v: Review }): Promise<Came | null> => {
    const began = said.filter((x) => key(x) === `${v.by.id} ${v.first}`).at(-1)!, held = heldTo(rest, began.q.lap, began.v.at), spot = (await spotsOf([q.lap])).find((x) => x.n === v.first), m = q.lap.trace.lengthM, here = spot && numberAt(c, (spot.fromM + spot.toM) / 2 / m)
    if (!here || held.was === NOW) return null
    const laps = await lapsOf([held.was, ...held.since.flatMap((l) => (l.id === NOW ? [] : [l.id]))]), was = laps.get(held.was), now = held.since.some((l) => l.id === NOW) && was ? await beside(was.id) : null, day = dayOf({ createdAt: wall, droveOn: on }).on
    // The day has one lap, its quickest: that may be of another run, as the list has it.
    const rows = (await Promise.all(held.since.map(async (l) => { const p = laps.get(l.id), r = l.id === NOW ? now?.row(v.first) : p && was ? (await factsOf(p, was)).compared.rows.find((x) => x.n === v.first) : undefined; return r ? [{ on: dayOf(l).on, dMs: r.dMs, levelMs: r.levelMs, today: dayOf(l).on === day }] : [] }))).flat(), ran = held.since.some((l) => dayOf(l).on === day), old = !!held.since.length && !ran
    const { says, more, state } = becameSaid({ own: true, since: !!held.since.length, n: rows.length, weather: held.since[0]?.conditions, other: held.other, row: verdictOf(rows) }), v_ = verdictOf(rows), n = daysIn(rows), used = rows.slice(-n)
    const them = await bestOf(v.by.handle), left = them && (await beside(them.id)).row(v.first), k = now?.answer.corners.find((x) => x.n === v.first), even = left && Math.abs(left.dMs) < left.levelMs, words = saidThere(v, spot && { enter: spot.fromM / m, exit: spot.toM / m }, m).replace(/^(?:@\S+\s+)+/, ''), is = k && now ? didAt(now.answer, k, 0, 1) : ''
    const held_ = rows.length && was ? againstSaid({ n, today: !!used.at(-1)?.today, sky: held.since[0]!.conditions, was: dayOf(was).on, by: held.was === began.q.lap.id ? v.by.name.split(' ')[0] : undefined }) : ''
    // Whether it was done is the first thing one wants to know, also where it was not (two of two): one brakes where one did, if that was what was to be otherwise.
    const did = k && now && kindSaid(words) === 'brake' && !/\bbrake\b/.test(is) && k.laps[0]!.brakeM !== null && k.laps[1]!.brakeM !== null ? `You brake where you did then, as far as GPS can tell.${is ? ` ${is}` : ''}` : is
    return {
      n: v.first, here, by: v.by.name.split(' ')[0]!, ...(wet ? { ask: wet } : {}), ...(v.changed && v.changed > wall ? { later: true as const } : {}), words, review: q.id, answer: v.id, says: now_(old ? `Nothing new: it was ${conditions.toLowerCase()} today` : !held.since.length && held.other ? `Not known yet: it was ${conditions.toLowerCase()} today` : cap(says)), s: v_ && Math.abs(v_.dMs) >= v_.levelMs ? v_.dMs / 1000 : null, state: old ? 'unknown' : state,
      more: now_([!held.since.length && held.other ? `It was said of a ${began.q.lap.conditions.toLowerCase()} lap, and is not held against one of other weather.` : '', old ? `Until then: ${says}. ${held_}` : ran && !now ? 'By your quickest lap today, which is of another run.' : '', turned(rows), more].filter(Boolean).join(' ')),
      against: old ? '' : now_(held_),
      did,  days: rows.map((r) => ({ on: r.today ? now_('Today').replace(/^On /, '') : r.on, says: gapSaid(r), gain: r.dMs <= -r.levelMs, today: r.today })),
      left: left && them ? { says: even ? `Level with ${v.by.name.split(' ')[0]}` : `${gapSaid(left)} than ${v.by.name.split(' ')[0]}`, href: `${to.compare(them.id, slot.key)}?p=c${v.first}` } : null,
      at: v.at, driven: wall, track: track.name }
  }
  // What the driver wrote down since for another corner is what they went out with (SRV-97.25): then that is spoken of, and this is not.
  const set = cards.filter((k) => k.trackId === track.id || k.name.trim().toLowerCase() === track.name.trim().toLowerCase()).flatMap((k) => k.corners).filter((x) => !x.auto && (x.words || x.tip) && x.at < wall).sort((a, b) => b.at - a.at)[0]
  const firsts = [...new Set(said.map(key))].map((x) => said.find((y) => key(y) === x)!).filter((x, i, a) => a.findIndex((y) => y.v.first === x.v.first) === i).slice(0, most), got = (await Promise.all(firsts.map((x) => one(x).catch((e): null => { console.warn('[came]', e); return null })))).flatMap((x) => x ?? [])
  if (!set || set.at <= said[0]!.v.at) return got
  const at = set.pair?.here ?? set.spot ?? (set.base ? (set.base.enter + set.base.exit) / 2 : undefined), n = at === undefined ? undefined : numberAt(c, at), its = got.find((x) => x.here === n)
  return its ? [{ ...its, ...(set.words && !set.theirs ? { own: set.words } : {}) }, ...got.filter((x) => x !== its)] : []
}
