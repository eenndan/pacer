// SRV-103: a run beside the run before it, of one day at one track: what is quicker and what slower, where, and what became of the advice of the run before. Between two runs a page said
// "can't say" without a record of the weather, and at a track without a name nothing at all; the advice was given and never spoken of again.
// Where: every corner is read, which was refused for the desktop (studio/docs/refused-2026-09.md §38: a false one on 29 to 170 of 180 days without a change). Here all laps of both runs are
// laid on one line first (compare/sameEdges.ts), and what GPS can tell is by the corner and the receiver: on the same 40 days, at the same five noises, 0 of 180 (the end of that section).
// Pure, no DOM. Held by `npm run check -- runs`, on made-up days whose truth is known (scripts/faults/make_day.py).
import { likeBest } from '../analysis/like'
import type { Diary } from '../analysis/diary'
import { comparable, kartPair } from '../analysis/diary'
import { interp } from '../analysis/lag'
import { median } from '../analysis/np'
import { wanderLevel } from '../analysis/wander'
import { matchTo, traceOf } from '../compare/align'
import { classes, levelBetween, usual } from '../compare/sameEdges'
import type { Session } from '../contracts'
import { telemetryOfLap } from '../social/fromSession'
import type { Lead } from './lead'

/** A corner of the earlier run, as shares of its best lap. */
export interface Stretch { enter: number; exit: number }
/** The middle one of a run's clean passes. s, s, km/h, km/h; `spread`: the middle half of their times, s. */
export interface Pass { brake: number; coast: number; apex: number; out: number; onset: number; n: number }
/** Braking begins before the corner does (levers.ts BRAKE_APPROACH_M). */
const BEFORE_M = 30

export function passes(line: Session, s: Session, at: readonly Stretch[], /** So many passes make a usual one. */ least = 3): (Pass | null)[] {
  const best = line.laps.find((l) => l.n === line.corners?.refLapN), ref = best && telemetryOfLap(line, best)
  if (!ref) return at.map(() => null)
  const road = traceOf(ref), edges = at.flatMap((x) => [x.enter * ref.lengthM, x.exit * ref.lengthM]), all: number[][][] = at.map(() => [[], [], [], [], []])
  for (const l of s.laps) {
    const tele = l.valid && l.clean && likeBest(s, l) ? telemetryOfLap(s, l) : null, on = tele && matchTo(road, traceOf(tele), edges)
    if (!on) continue
    const a = l.startIdx, whole = s.dist[l.endIdx]! - s.dist[a]!, scale = tele.lengthM / whole
    at.forEach((_, i) => {
      if (!on[0].includes(edges[2 * i]!) || !on[0].includes(edges[2 * i + 1]!)) return
      const [d0, d1, d2] = interp([Math.max(0, edges[2 * i]! - BEFORE_M), edges[2 * i]!, edges[2 * i + 1]!], on[0], on[1]) as unknown as [number, number, number]
      let brake = 0, coast = 0, apex = Infinity, out = 0, onset = NaN
      for (let k = a + 1; k <= l.endIdx; k++) {
        const d = (s.dist[k]! - s.dist[a]!) * scale
        if (d < d0) continue
        if (d > d2) break
        const dt = s.t[k]! - s.t[k - 1]!
        if (s.brake?.[k]) { brake += dt; if (Number.isNaN(onset)) onset = d2 - d }
        if (d >= d1) { if (s.coast?.[k]) coast += dt; apex = Math.min(apex, s.speed[k]!) }
        out = s.speed[k]!
      }
      ;[brake, coast, apex * 3.6, out * 3.6, onset].forEach((v, q) => { if (Number.isFinite(v)) all[i]![q]!.push(v) })
    })
  }
  return all.map((v) => (v[2]!.length < least ? null : { brake: median(v[0]!), coast: median(v[1]!), apex: median(v[2]!), out: median(v[3]!), onset: v[4]!.length ? median(v[4]!) : NaN, n: v[2]!.length }))
}

/** What the advice asks for, by its own words (lead.ts whyOf). `none`: it said what was measured, and not what to do. */
export type Kind = 'brake' | 'wait' | 'roll' | 'throttle' | 'apex' | 'line' | 'same' | 'exit' | 'none'
const KINDS: readonly (readonly [RegExp, Kind])[] = [[/^You are off both pedals .*Brake later/, 'brake'], [/^You are off both pedals .*Go from/, 'wait'], [/Be done with the brakes sooner/, 'roll'], [/^You usually leave it/, 'exit'], [/^Your passes here differ a lot/, 'same'],
  [/^Carry (?:more apex speed|\d+ (?:km\/h|mph) more at the slowest point)|Carry more speed there\.$/, 'apex'], [/^Brake later/, 'brake'], [/^Get back on the throttle/, 'throttle'], [/^Take your best lap's line/, 'line']]
export const kindOf = (why: string): Kind => KINDS.find(([re]) => re.test(why))?.[1] ?? 'none'
/** As something to do: "to …". */
export const TO: Record<Kind, string> = { brake: 'brake later', wait: 'go from the brake to the throttle without a wait', roll: 'be done with the brakes sooner', throttle: 'get on the throttle sooner', apex: 'carry more speed', line: "take your best lap's line", same: 'drive it the same way every lap', exit: 'work on the way out', none: '' }
/** Under these the driver did what he did before: a hundredth of the corners that nobody drove otherwise lie further apart (3,496 of them: 2.3 m, 1.5 and 1.1 km/h). */
const ONSET_M = 3, KMH = 2, COAST_S = 0.15

export interface Asked {
  /** Its place among the earlier run's corners, and its number on this run. */ i: number; n: number; kind: Kind; to: string
  /** Whether it was done; null: that cannot be measured. */ did: boolean | null
  /** What is otherwise, in the driver's words; '' with nothing. */ how: string
  /** s, below 0 quicker, of the corner (and of the straight after it, where the way out was asked for); null: not known. */ s: number | null
  /** Of that, what the rest of the lap did not gain or lose as well. */ own: number | null
  level: number
}
export interface Since {
  /** s, below 0 quicker; `usual` null: too few laps to know the usual one. */ best: number; usual: number | null; level: number; usualLevel: number
  /** Corners that are quicker or slower by more than GPS and the laps' own spread leave open, the largest first. */ moved: { i: number; n: number; s: number; /** On the way out of it, and on the straight after. */ out?: true }[]
  /** So many corners could be read. */ read: number
  asked: Asked | null
  /** What is known to have been otherwise: the weather, the tyres, the kart. */ differ: string[]
}
const speed = (kmh: number, mph: boolean): string => `${(Math.abs(kmh) * (mph ? 0.621371 : 1)).toFixed(0)} ${mph ? 'mph' : 'km/h'}`
/** The standard error of a middle value, from the middle half (normal). */
const middle = (v: readonly number[]): { mid: number; se: number } => { const a = [...v].sort((x, y) => x - y), q = (f: number): number => { const k = f * (a.length - 1), i = Math.floor(k); return a[i]! + (k - i) * ((a[i + 1] ?? a[i]!) - a[i]!) }; return { mid: median(a), se: (0.929 * (q(0.75) - q(0.25))) / Math.sqrt(a.length) } }
const cleanS = (s: Session): number[] => s.laps.filter((l) => l.valid && l.clean && likeBest(s, l)).map((l) => l.timeS)
/** Two best laps, or two usual ones, are no nearer known than this. */
const LEVEL_S = 0.07
/** Under so many clean laps in either run nothing is said but of the best one. */
export const MIN_LAPS = 5
/** So many standard errors are 95 % of what chance does to the middle of n laps, as that error is taken from the same few: 3.2 of five laps, 2.4 of eight, 2.1 of 24 (drawn 60,000 times each). At 2 for all, three laps in each run were called quicker or slower one time in five. */
export const wide = (n: number): number => 2 + 29 / (n * n)

/** So many clean laps say what the usual one is; an hour of them would hold a phone up for seconds. Evenly out of all, and the best lap, which the corners are measured on. */
const MOST_LAPS = 24
function some(s: Session): Session {
  const of = s.laps.filter((l) => l.valid && l.clean && likeBest(s, l)), keep = new Set(Array.from({ length: MOST_LAPS }, (_, i) => of[Math.floor((i * of.length) / MOST_LAPS)]))
  return of.length <= MOST_LAPS + 1 ? s : { ...s, laps: s.laps.map((l) => (keep.has(l) || l.n === s.corners?.refLapN ? l : { ...l, clean: false })) }
}
/** One stretch in both runs: the usual pass, the middle half of them, how many; and under what the two are level, by GPS. */
export type Both = [was: number, is: number, wasHalf: number, isHalf: number, wasN: number, isN: number, level: number]
/** What is measured of the two, before anything is said of it: what the check keeps of made-up days. */
export interface Facts {
  best: [number, number]; laps: [was: number, wasSe: number, is: number, isSe: number] | null; /** What GPS leaves open of a lap time. */ wide: number
  /** `n`: its number on this run; null: none there is the same corner. */
  corners: { n: number | null; of: Both | null }[]; /** Clean laps, then and now. */ clean: [number, number]
  asked: { i: number; kind: Kind; long: Both | null; was: Pass | null; is: Pass | null } | null
}
/** Stretches of `then`'s best lap in two runs that lie on each other; null where a lap has no match, or another road. */
export function bothOf(then: Session, now: Session, of: readonly Stretch[], other = (): void => {}): (Both | null)[] {
  const [a, b] = [some(then), some(now)], what = classes(a, b)
  return usual(a, b, of).map((x, i) => { if (x.then && x.now && !x.road) other(); const w = [of[i]!.enter, of[i]!.exit] as const; return x.then && x.now && x.road ? [x.then.median, x.now.median, x.then.iqr, x.now.iqr, x.then.n, x.now.n, levelBetween(what(w, w))] : null })
}
/** `then`: the run before, `lead`: what its first page said first. null: they do not lie on one another, or there are too few laps. */
export async function factsOf(then: Session, now: Session, lead: Pick<Lead, 'n' | 'why'> & { kind?: Kind } | null, rest: () => Promise<unknown> = async () => {}): Promise<Facts | null> {
  const [a, b] = [cleanS(then), cleanS(now)];
  [then, now] = [some(then), some(now)]
  const c = then.corners
  if (!c?.list.length || !(c.refDistM > 0) || !a.length || !b.length || then.summary.fastestS === null || now.summary.fastestS === null) return null
  const at = c.list.map((x): Stretch => ({ enter: x.startDist / c.refDistM, exit: x.endDist / c.refDistM }))
  await rest()
  let other = false
  const both = (of: readonly Stretch[]): (Both | null)[] => bothOf(then, now, of, () => { other = true })
  const two = both(at)
  await rest()
  // One corner that is another road is another layout: its laps are no quicker and no slower. Of 5,122 pairs of runs on one track 14 had such a one.
  if (other || !two.some((x) => x)) return null
  const names = named(then, now, at), [p, q] = [middle(a), middle(b)], i = lead ? c.list.findIndex((x) => x.n === lead.n) : -1, here = at[i], kind = lead ? lead.kind ?? kindOf(lead.why) : 'none'
  await rest()
  // What a way out is worth comes on the straight after it.
  const long = here && (kind === 'exit' || kind === 'throttle') ? { enter: here.enter, exit: Math.max(here.exit, at[i + 1]?.enter ?? 0.99) } : here
  return { best: [then.summary.fastestS, now.summary.fastestS], laps: a.length < MIN_LAPS || b.length < MIN_LAPS ? null : [p.mid, p.se, q.mid, q.se], clean: [a.length, b.length], wide: Math.max(LEVEL_S, wanderLevel(then), wanderLevel(now)), corners: two.map((of, k) => ({ n: names[k]!, of })),
    asked: here && long ? { i, kind, long: long === here ? two[i]! : both([long])[0]!, was: passes(then, then, [here])[0]!, is: passes(then, now, [here])[0]! } : null }
}
/** The corners' numbers on this run: it may have found one more, or one less, or two as one. */
export function named(then: Session, now: Session, at: readonly Stretch[]): (number | null)[] {
  const own = then.corners!.list.map((x) => x.n), [a, b] = [then, now].map((s) => { const l = s.laps.find((x) => x.n === s.corners?.refLapN); return l ? telemetryOfLap(s, l) : null }), d = now.corners
  if (!a || !b || !d?.list.length) return own
  const on = matchTo(traceOf(a), traceOf(b), at.flatMap((x) => [x.enter * a.lengthM, x.exit * a.lengthM]))
  if (!on) return own.map(() => null)
  return [...interp(at.map((x) => ((x.enter + x.exit) / 2) * a.lengthM), on[0], on[1])].map((m) => { const k = (m / b.lengthM) * d.refDistM; return d.list.find((x) => k >= x.startDist && k <= x.endDist)?.n ?? null })
}

export const enough = (x: Both | null): x is Both => !!x && x[4] >= MIN_LAPS && x[5] >= MIN_LAPS
/** Twice what the laps' own spread leaves open of the difference of two middle values. */
const chance = (x: Both): number => wide(Math.min(x[4], x[5])) * 0.929 * Math.hypot(x[2] / Math.sqrt(x[4]), x[3] / Math.sqrt(x[5]))
export function judge(f: Facts, [then, now]: readonly [Diary | null | undefined, Diary | null | undefined] = [null, null], mph = false): Since {
  const moved = f.corners.flatMap(({ n, of }, i): Since['moved'] => (n !== null && enough(of) && Math.abs(of[1] - of[0]) >= Math.max(of[6], chance(of)) ? [{ i, n, s: of[1] - of[0] }] : [])).sort((x, y) => Math.abs(y.s) - Math.abs(x.s))
    // Two corners of then that are one now are told once.
    .filter((m, k, all) => all.findIndex((x) => x.n === m.n) === k), kart = kartPair(then, now)
  const asked = f.asked && askedOf(f, f.asked, mph), had = asked && moved.findIndex((m) => m.i === asked.i)
  // What was asked for on the way out of a corner comes on the straight, which is in no corner.
  if (asked && (asked.kind === 'exit' || asked.kind === 'throttle') && asked.s !== null && Math.abs(asked.s) >= asked.level) { if (had! >= 0) moved.splice(had!, 1); moved.push({ i: asked.i, n: asked.n, s: asked.s, out: true }); moved.sort((x, y) => Math.abs(y.s) - Math.abs(x.s)) }
  return { best: f.best[1] - f.best[0], usual: f.laps && f.laps[2] - f.laps[0], level: f.wide, usualLevel: f.laps ? Math.max(f.wide, wide(Math.min(...f.clean)) * Math.hypot(f.laps[1], f.laps[3])) : 0, moved, read: f.corners.filter((x) => enough(x.of)).length,
    asked, differ: [...(kart ? [`kart ${kart[0]} then, ${kart[1]} now`] : []), ...comparable(then, now)] }
}
function askedOf(f: Facts, { i, kind, long, was, is }: NonNullable<Facts['asked']>, mph: boolean): Asked {
  const s = enough(long) ? long[1] - long[0] : null
  // The day itself, where the other corners show it: so much of a corner's time.
  const others = f.corners.flatMap(({ of }, k) => (enough(of) && k !== i ? [(of[1] - of[0]) / of[0]] : [])), day = others.length >= 3 && long ? median(others) * long[0] : 0
  let did: boolean | null = null, how = ''
  if (was && is) {
    const onset = was.onset - is.onset, coast = was.coast - is.coast, apex = is.apex - was.apex, out = is.out - was.out, m = `~${Math.round(Math.abs(onset) * (mph ? 1 / 0.3048 : 1))} ${mph ? 'ft' : 'm'}`
    const later = onset >= ONSET_M ? `you braked ${m} later` : onset <= -ONSET_M ? `you braked ${m} earlier` : '', less = coast >= COAST_S ? `you were off both pedals ~${coast.toFixed(1)} s less` : ''
    const more = (v: number, where: string): string => (Math.abs(v) >= KMH ? `you were ${speed(v, mph)} ${v > 0 ? 'quicker' : 'slower'} ${where}` : '')
    if (kind === 'brake') { did = Number.isFinite(onset) ? onset >= ONSET_M : null; how = later } else if (kind === 'wait') { did = coast >= COAST_S; how = less || later }
    else if (kind === 'roll' || kind === 'apex') { did = apex >= KMH; how = more(apex, 'at the slowest point') } else if (kind === 'exit' || kind === 'throttle') { did = out >= KMH; how = list([onset >= ONSET_M ? `you braked ${m} later` : '', apex >= KMH ? more(apex, 'at the slowest point') : more(out, 'on the way out')].filter(Boolean)).replace(' and you were', ' and were') }
  }
  if (kind === 'same' && enough(long)) did = long[3] <= 0.6 * long[2]
  // Two corners of then that are one now: which of them it was cannot be said.
  const n = f.corners[i]!.n ?? 0, one = f.corners.filter((x) => x.n === n).length === 1
  return { i, n: one ? n : 0, kind, to: TO[kind], did, how, s, own: s === null ? null : s - day, level: long ? Math.max(long[6], chance(long)) : 0 }
}

/** On another day a best lap and a usual one this much slower are the weather's sooner than the driver's: the page asks before it says so (SRV-97.24). A wet track costs 5 to 15 % and more. */
const RAIN = 0.03
export const rained = (f: Facts): boolean => f.best[1] > f.best[0] * (1 + RAIN) && (!f.laps || f.laps[2] > f.laps[0] * (1 + RAIN))
/** Of other days those of the same weather first, each the latest first: a dry day was held against the wet one between, "quicker by 2.62 s". What nobody wrote down was dry. */
export const alike = <T extends { diary?: Diary }>(all: readonly T[], now: Diary | null | undefined): T[] => { const of = (d: Diary | null | undefined) => d?.conditions ?? 'dry', same = (r: T) => of(r.diary) === of(now); return [...all.filter(same), ...all.filter((r) => !same(r))] }
/** What a coach asked for, by their own words: it is measured as the app's own advice is. */
/** The other way round, or not at all, it is nothing that is measured so: of "brake earlier, turn in later" the page would have said "not yet" to who did it. */
const NOT = /(?<!off the )\bbrak\w*\s+(?:\w+\s+){0,2}(?:earlier|sooner)\b|\boff the (?:throttle|gas|power)\b|\bless speed\b|\b(?:not|never|don[\u2019']?t)\b/i
export const kindSaid = (words: string): Kind => (NOT.test(words) ? 'none' : /\bbrak\w*\b[^.]*\b(?:later|deeper)\b|\blater\b[^.]*\bbrak/i.test(words) ? 'brake' : /slowest|apex|\broll|carry|more speed/i.test(words) ? 'apex' : /throttle|on the (?:gas|power)/i.test(words) ? 'throttle' : 'none')

// ---- in words -----------------------------------------------------------------------------------------------------------
export const s2 = (v: number): string => `${Math.abs(v).toFixed(2)} s`, way = (v: number): string => (v < 0 ? 'quicker' : 'slower')
export const list = (v: readonly string[]): string => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v.at(-1)}` : v[0] ?? '')
const MOST = 3
/** What became of the advice. `gain`: s a lap that it brought, by the driver's doing; null: not known, or nothing. */
export type Came = 'gain' | 'day' | 'same' | 'worse' | 'unknown'
export function came({ asked: a, differ }: Since): Came {
  if (!a || a.s === null || differ.length) return 'unknown'
  if (a.s <= -a.level) return a.own! <= -a.level ? 'gain' : 'day'
  return a.s >= a.level ? 'worse' : 'same'
}
export interface Says { /** The first line. */ lap: string; /** The corners, but for that of the advice, which is spoken of below. */ where: string; advice: string; /** Whether it was done, and what came of it. */ came: string; /** Quicker, slower, or neither. */ tone: 'gain' | 'loss' | 'even' }
/** What was not done, so that it does not sound like praise. */
const STILL: Partial<Record<Kind, string>> = { brake: 'you still brake at the same place', wait: 'you coast as long as before', roll: 'you are no quicker at the slowest point', apex: 'you are no quicker at the slowest point', exit: 'you leave it no quicker', throttle: 'you leave it no quicker', same: 'your passes there still differ a lot' }
/** To a tenth: two figures of one corner, or a gain that is to the hundredth what was promised, were not believed. */
export const about = (v: number): string => `about ${Math.max(0.1, Math.abs(v)).toFixed(1)} s`
/** `at`: when the run before began, "09:00". `told`: its first page was read before this run was driven; of a day's files opened in the evening nobody had been told anything.
 *  Four who knew nothing of it read these: a gain in a corner and a lap that is no quicker were to them a contradiction, so that both are said together. "Your last run" is not said: a friend's
 *  recording may lie between. */
/** `day`: it was on another day, and `at` is that one, "27 Dec". */
export function saysOf(x: Since, at: string, told: boolean, day = false): Says {
  const than = day ? `than last time here (${at})` : `than in the run before (${at})`, as = day ? `as quick as last time here (${at})` : `as quick as in the run before (${at})`
  const best = Math.abs(x.best) >= x.level ? x.best : 0, usual = x.usual !== null && Math.abs(x.usual) >= x.usualLevel ? x.usual : 0, both = best * usual, last = day ? `last time here (${at})` : `the run before (${at})`, few = x.usual === null
  const lap = few ? `${best ? `Best lap ${s2(best)} ${way(best)} ${than}.` : `Best lap ${as}, as far as GPS can tell.`} Too few laps to say more.`
    : both > 0 ? `${best < 0 ? 'Quicker' : 'Slower'} than ${last}: best lap by ${s2(best)}, usual lap by ${s2(usual)}.` : both < 0 ? `Best lap ${s2(best)} ${way(best)} ${than}, but your usual lap ${s2(usual)} ${way(usual)}.`
    : best ? `Best lap ${s2(best)} ${way(best)} ${than}. Your usual lap is about the same.` : usual ? `Usual lap ${s2(usual)} ${way(usual)} ${than}. Your best lap is about the same.` : `As quick as ${last}, as far as GPS can tell.`
  // Known to have been otherwise: the figures stand, and nothing is made of them.
  if (x.differ.length) return { lap, where: `The two ${day ? 'days' : 'runs'} were not alike (${list(x.differ)}), so what is from your driving can’t be told.`, advice: '', came: '', tone: 'even' }
  if (few) return { lap, where: '', advice: '', came: '', tone: 'even' }
  const tone = usual < 0 && best <= 0 ? 'gain' : usual > 0 && best >= 0 ? 'loss' : 'even', a = x.asked?.n ? x.asked : null, got = came(x), others = x.moved.filter((m) => m.i !== a?.i)
  const named = (v: Since['moved']): string => `corner${v.length > 1 ? 's' : ''} ${list([...v.slice(0, MOST).map((m) => `${m.n} (${s2(m.s)})`), ...(v.length > MOST ? [`${v.length - MOST} more`] : [])])}`
  const [less, more] = [others.filter((m) => m.s < 0), others.filter((m) => m.s > 0)], all = [less, more].find((v) => v.length >= 3 && v.length === others.length && v.length >= 0.75 * (x.read - (a ? 1 : 0))), beside = a && x.moved.length > others.length ? 'Elsewhere ' : ''
  const plain = all ? `${all === less ? 'quicker' : 'slower'} almost everywhere, most in corner ${all[0]!.n} (${s2(all[0]!.s)}).` : less.length && more.length ? `quicker in ${named(less)}, slower in ${named(more)}.` : others.length ? `${less.length ? 'quicker' : 'slower'} in ${named(others)}.` : ''
  const where = plain ? (beside ? beside + plain : cap(plain)) : usual && !x.moved.length ? 'No corner alone changed by more than GPS can tell: it is a little in many places.' : ''
  if (!a) return { lap, where, advice: '', came: '', tone }
  const s = a.s ?? 0
  // What a corner gave and the lap has not: it went elsewhere, to the tyres, say.
  // Less than can be told of a whole lap is "probably"; without a word of it readers asked where it had gone, and believed none of it, and at "it may have been lost again" they heard an excuse.
  const lost = x.usual! - s, gone = a.s === null || s >= 0 || usual || lost < Math.max(0.1, -s / 2) ? ''
    : ` ${lost < x.usualLevel ? 'The rest of the lap was probably slower' : `${lost > -1.15 * s ? 'More than that' : lost > -0.9 * s ? 'About as much' : 'Most of it'} was lost again elsewhere`}${more.length ? '' : ', a little in many places'}: tyres and track change over a day. Keep corner ${a.n} like this.`
  const gained = `gained ${about(s)} there`, asBefore = `corner ${a.n} takes as long as before`, slower = `corner ${a.n} takes ${s2(s)} longer`
  // Of a gain that the rest of the lap has in part as well.
  const plainly = got === 'gain' ? `You ${gained}.${gone}` : got === 'day' ? `You ${gained}, but ${usual < 0 || less.length ? 'you are quicker elsewhere too: how much' : 'how much of it'} is from this can’t be told.` : got === 'worse' ? cap(`${slower}.`) : got === 'same' ? cap(`${asBefore}.`) : ''
  const did = a.did ? `${told ? 'You did: ' : ''}${a.how || 'your passes there differ less'}` : told ? `Not yet: ${a.how || STILL[a.kind]!}` : a.how || STILL[a.kind]!
  const what = !a.to || a.did === null ? `${a.to && told ? 'GPS can’t tell whether you did. ' : ''}${plainly}`
    : a.did ? (got === 'gain' ? `${did}, and ${gained}.${gone}` : got === 'day' ? `${did}. ${plainly}` : got === 'worse' ? `${did}, but ${slower}.` : got === 'same' ? `${did}. It has brought no time yet that GPS can tell.` : `${did}.`)
    : got === 'same' ? `${did}, and ${asBefore}.` : got === 'worse' ? `${did}, and ${slower}.` : got === 'unknown' ? `${did}.` : `${did}. You are ${s2(s)} quicker there all the same.`
  const unknown = a.s === null ? ' What came of it can’t be told: too few laps can be compared there.' : '', to = a.to === TO.exit ? `${a.to} of` : `${a.to} in`
  return { lap, where, advice: a.to && told ? `Last time Pacer said: ${to} corner ${a.n}.` : `${day ? 'Last time' : 'In the run before'}, ${a.kind === 'exit' ? `the way out of corner ${a.n}` : `corner ${a.n}`} cost you most.`, came: told || !what ? cap(`${what.trim()}${unknown}`.trim()) : `This time ${what[0]!.toLowerCase()}${what.slice(1).trim()}${unknown}`, tone }
}
export const cap = (t: string): string => t && t[0]!.toUpperCase() + t.slice(1)
/** A break shorter than this is a camera's next file, or another kart's camera beside this one. */
export const BREAK_MS = 120_000
/** SRV-100: with no run of the day before it, the last times one drove: a driver who came back the next week was told nothing of what they had set out to do. The latest first. */
export const daysBefore = <T extends { wall?: number | undefined; cached: boolean }>(all: readonly T[], from: number, day: (ms: number) => string | null): (T & { wall: number })[] =>
  all.filter((r): r is T & { wall: number } => r.cached && !!r.wall && r.wall < from && day(r.wall) !== day(from)).sort((a, b) => b.wall - a.wall)
/** Of what is kept here the runs of `from`'s day that had ended before it, the last first. `day`: the local day of a moment. */
export function runsBefore<T extends { wall?: number | undefined; cached: boolean; lapTimes: readonly number[] }>(all: readonly T[], from: number, day: (ms: number) => string | null): (T & { wall: number })[] {
  return all.filter((r): r is T & { wall: number } => r.cached && !!r.wall && r.wall + 1000 * r.lapTimes.reduce((a, b) => a + b, 0) + BREAK_MS < from && day(r.wall) === day(from)).sort((a, b) => b.wall - a.wall)
}
