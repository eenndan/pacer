// 5 Duels (community.md §4.5). Collections: `duels`, `duel-talk`. A duel keeps who, where and how; who leads is worked out from the laps there are, until
// its end: then the result is kept as it was. Seeds are never kept: they follow from the week and the sample laps, so a reload tells the same story. One
// that the reader answers is kept from then on. What a sample opponent does by itself (accept, drive, talk) has its moment; nothing is there before it.
import { SocialError, type Conditions, type LapPost, type VehicleClass } from '../../social/contracts'
import { between as linesOf } from '../../boards/between'
import { type Between, NONE, lined } from '../../boards/lined'
import { placeFor } from '../../compare/level'
import { ASK_MS, aheadOf, isEven, levelIn, scoresOf } from '../../duels/score'
import { driven, ranked } from '../../social/maths'
import { isLater, readKept } from '../../social/sampleEpoch'
import { rng } from '../../social/synthetic'
import { lapsOf, lost, mayReach, reader, signedIn, visible, type Reader } from '../reader'
import { collection, newId, touch } from '../store'
import { DUELS_MAX, type Duel, type DuelDraft, type DuelFormat, type DuelSide, type DuelWord } from '../types'

const SEC = 1000, MIN = 60 * SEC, DAY = 864e5, WEEK = 7 * DAY
/** After it starts, a sample opponent's first lap; their second is halfway through. */
const FIRST_MS = 3 * MIN

interface KeptSide { id: string; at: number; s: number }
interface Result { from: KeptSide | null; to: KeptSide | null; scores: [number | null, number | null]; starts: [number | null, number | null]; winner?: Duel['winner']; corners?: Duel['corners'] }
export interface KeptDuel {
  id: string; by: string; to: string; trackId: string; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; days: number; askedAt: number
  answer?: { at: number; yes: boolean }; result?: Result
  /** How many laps the sample opponent has driven for it. */
  drove?: number
}
interface KeptWord { id: string; duelId: string; by: string; text: string; at: number }
const kept = collection<KeptDuel>('duels'), talk = collection<KeptWord>('duel-talk')

const seedOf = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
const diceOf = (id: string) => rng(seedOf(id))
const ms = (s: number): number => Math.round(s * 1000)
const quickest = (a: LapPost, b: LapPost): number => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt

// ---- what the sample drivers do by themselves --------------------------------------------------------------

/** When it was accepted: said by whoever was asked, or by a sample driver after about a minute. */
function answerOf(k: KeptDuel, r: Reader): KeptDuel['answer'] {
  return k.answer ?? (r.sample(k.to) && k.to !== r.id ? { at: k.askedAt + (35 + 50 * diceOf(k.id)()) * SEC, yes: true } : undefined)
}
const rivalIn = (k: KeptDuel, r: Reader): string | null => (k.to !== r.id && r.sample(k.to) ? k.to : k.by !== r.id && r.sample(k.by) ? k.by : null)
/** The moments their laps are due. */
const dueOf = (k: KeptDuel, startsAt: number): number[] => { const d = diceOf(`${k.id}!`); return [startsAt + FIRST_MS * (0.8 + 0.7 * d()), startsAt + k.days * DAY * (0.42 + 0.16 * d())] }

let timer: ReturnType<typeof setTimeout> | undefined, nextAt = Infinity, busy = false
const saidOnce = new Set<string>()
/** Looks again at the next moment something happens, and says so while the page is open. */
function arm(at: number, then: () => void): void {
  if (!(at < nextAt) || typeof document === 'undefined') return
  nextAt = at
  clearTimeout(timer)
  timer = setTimeout(() => { nextAt = Infinity; then(); touch('duels') }, Math.min(2 ** 31 - 1, Math.max(0, at - Date.now() + 50)))
}
const tell = (id: string, line: string): void => {
  // Not over what somebody was sent to read (SRV-104): once they have gone on. One that looked for a place on the page before gives up there; Activity has it.
  // Nor over another duel, whose own it was taken for.
  const own = () => location.hash.startsWith(`#/duel/${encodeURIComponent(id)}`), reads = () => !!document.querySelector('.an-got, .du-page') && !own()
  if (own()) return
  if (reads()) return void setTimeout(() => tell(id, line), 5000)
  const news = () => !reads() && !document.body.classList.contains('rc-open') && !own()
  if (saidOnce.has(line) || !news()) return
  saidOnce.add(line)
  void import('../../kit/toast').then((m) => m.toast(line, { news, action: { label: 'Open', run: () => (location.hash = `#/duel/${encodeURIComponent(id)}`) } }))
}
function schedule(r: Reader, k: KeptDuel, now: number): void {
  const a = answerOf(k, r), rival = rivalIn(k, r)
  if (k.result || (a && !a.yes) || ![k.by, k.to].includes(r.id)) return
  const name = rival && r.person(rival)?.name
  if (a && a.at > now) return arm(a.at, () => { if (name) tell(k.id, `${name} accepted your duel`) })
  if (!a) return
  const end = a.at + k.days * DAY
  if (now >= end) return
  arm(end, () => {})
  if (!rival) return
  const due = dueOf(k, a.at), n = k.drove ?? 0, at = due[n]
  if (at === undefined) return
  if (at > now) arm(at, () => {})
  else void drives(k, rival, n)
}
/** Driven since the page came: a duel of the sample's own is in no store, and was driven anew at every look (WEB-312). */
const drivenHere = new Set<string>()
/** The opponent shares a lap: through the same door as anybody, as themselves. */
async function drives(k: KeptDuel, rival: string, n: number): Promise<void> {
  if (busy || drivenHere.has(`${k.id} ${n}`)) return
  busy = true
  try {
    const did = await (await import('../../duels/drive')).driveFor(k, rival, n)
    if (isSeed(k.id)) drivenHere.add(`${k.id} ${n}`)
    await kept.change(k.id, (was) => was && { ...was, drove: Math.max(was.drove ?? 0, n + 1) })
    if (did) tell(k.id, `${did.author.name} drove ${did.lapTimeS.toFixed(3)} s in your duel`)
  } catch (e) { console.warn('[duels]', e) } finally { busy = false }
}

// ---- who leads --------------------------------------------------------------------------------------------

const counts = (k: KeptDuel) => (p: LapPost): boolean => ranked(p) && p.track.id === k.trackId && p.vehicleClass === k.vehicleClass && (!k.conditions || p.conditions === k.conditions)
/** A driver's quickest that counts, of [from, to). */
const bestIn = (r: Reader, k: KeptDuel, who: string, to: number, from = 0): LapPost | undefined => r.posts.filter((p) => p.author.id === who && p.createdAt >= from && p.createdAt < to && counts(k)(p)).sort(quickest)[0]

async function look(r: Reader, k: KeptDuel, now: number): Promise<Duel | null> {
  const from = r.person(k.by), to = r.person(k.to), track = r.track(k.trackId)
  if (!from || !to || !track) return null
  const a = answerOf(k, r), startsAt = a?.yes && a.at <= now ? a.at : undefined, answered = a && a.at <= now ? a : undefined
  const endsAt = startsAt === undefined ? k.askedAt + ASK_MS : startsAt + k.days * DAY
  const state: Duel['state'] = answered ? (!answered.yes ? 'declined' : now < endsAt ? 'running' : 'finished') : now < endsAt ? 'asked' : 'lapsed'
  const base = {
    id: k.id, track: { id: track.id, name: track.name, country: track.country, lengthM: track.lengthM }, vehicleClass: k.vehicleClass, ...(k.conditions ? { conditions: k.conditions } : {}), format: k.format, days: k.days,
    askedAt: k.askedAt, ...(startsAt === undefined ? {} : { startsAt }), endsAt, ...(k.by === r.id ? { me: 'from' as const } : k.to === r.id ? { me: 'to' as const } : {}),
    ...([k.by, k.to].some((id) => id !== r.id && r.sample(id)) ? { sample: true } : {}),
  }
  const side = (user: typeof from, s: KeptSide | null, score: number | null, startBestS: number | null): DuelSide => ({ user, startBestS, lap: s && { id: s.id, author: user, lapTimeS: s.s, createdAt: s.at }, score })
  if (k.result) {
    const { result: q } = k
    return { ...base, state: q.from && q.to ? 'finished' : 'lapsed', from: side(from, q.from, q.scores[0], q.starts[0]), to: side(to, q.to, q.scores[1], q.starts[1]), ...(q.winner ? { winner: q.winner, decidedAt: endsAt } : {}), ...(q.corners ? { corners: q.corners } : {}) }
  }
  const cut = state === 'finished' ? endsAt : Math.min(now + 1, endsAt), began = startsAt ?? now + 1
  const before = [k.by, k.to].map((who) => bestIn(r, k, who, began)), starts = before.map((p) => p?.lapTimeS ?? null) as Result['starts']
  const laps = [k.by, k.to].map((who) => (k.format === 'improved' && startsAt !== undefined ? bestIn(r, k, who, cut, startsAt) : bestIn(r, k, who, cut)) ?? null) as [LapPost | null, LapPost | null]
  const keep = laps.map((p) => p && { id: p.id, at: p.createdAt, s: p.lapTimeS }) as [KeptSide | null, KeptSide | null]
  let scores: Result['scores'] = scoresOf(k.format, laps, starts, startsAt !== undefined), corners: Duel['corners']
  if (k.format === 'corners' && laps[0] && laps[1]) {
    corners = await (await import('../../duels/faceOff')).cornerScore(laps[0].id, laps[1].id, k.trackId).catch(() => undefined)
    if (corners) scores = [corners.from, corners.to]
  }
  const [x, y] = scores
  let levelS: number | undefined
  if (k.format !== 'corners' && x !== null && y !== null) {
    const whole = await lapsOf([...laps, ...before].flatMap((p) => p?.id ?? []), r), of = (p: LapPost | null | undefined) => p && (whole.get(p.id) ?? p)
    levelS = await lined((by) => levelIn(k.format, [of(laps[0]), of(laps[1])], [of(before[0]), of(before[1])], by), linesOf, Infinity)
  }
  const ahead = aheadOf(k.format, scores, levelS)
  const over = state === 'finished', none = over && !(laps[0] && laps[1])
  if (over && !isSeed(k.id) && (none || ahead)) void kept.change(k.id, (was) => was && (was.result ? was : { ...was, result: { from: keep[0], to: keep[1], scores, starts, ...(none ? {} : { winner: ahead }), ...(corners ? { corners } : {}) } })).catch(() => {})
  return { ...base, state: none ? 'lapsed' : state, from: side(from, keep[0], x, starts[0]), to: side(to, keep[1], y, starts[1]), ...(over && !none && ahead ? { winner: ahead, decidedAt: endsAt } : {}), ...(corners ? { corners } : {}), ...(levelS === undefined ? {} : { levelS }) }
}

// ---- seeds ------------------------------------------------------------------------------------------------

const isSeed = (id: string): boolean => /^d[sm]-/.test(id)
const weekOf = (now: number): number => Math.floor((now - 4 * DAY) / WEEK)   // Mondays, UTC
const weekStart = (w: number): number => w * WEEK + 4 * DAY
interface Pair { a: LapPost; b: LapPost }
/** Each driver's best of the sample's own laps, by track and class; two near each other make a duel. */
function pairs(r: Reader, before: number): Pair[] {
  const best = new Map<string, LapPost>()
  for (const p of r.posts) if (/^s\d+$/.test(p.id) && p.createdAt < before && ranked(p)) { const k = `${p.track.id}|${p.vehicleClass}|${p.author.id}`, was = best.get(k); if (!was || quickest(p, was) < 0) best.set(k, p) }
  const all = [...best.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), out: Pair[] = []
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if (a.track.id === b.track.id && a.vehicleClass === b.vehicleClass && Math.abs(a.lapTimeS / b.lapTimeS - 1) < 0.045) out.push({ a, b }) }))
  return out
}
/** Two between sample drivers begin every week, and run for one. */
function between(r: Reader, w: number, now: number): KeptDuel[] {
  const d = rng(221 + 7919 * w), all = pairs(r, weekStart(w)).filter(({ a, b }) => a.author.id !== r.id && b.author.id !== r.id), out: KeptDuel[] = []
  for (let i = 0; i < 2 && all.length; i++) {
    const [{ a, b }] = all.splice(Math.floor(d() * all.length), 1) as [Pair], askedAt = Math.round(weekStart(w) + (6 + 60 * i + 30 * d()) * 3600e3), swap = d() < 0.5
    if (askedAt <= now) out.push({ id: `ds-${w}-${i}`, by: (swap ? b : a).author.id, to: (swap ? a : b).author.id, trackId: a.track.id, vehicleClass: a.vehicleClass, format: i ? 'corners' : 'best', days: 7, askedAt, answer: { at: askedAt + 20 * MIN, yes: true } })
  }
  return out
}
/** With the reader: two ask them, anew every half week. A sample driver who reads (`?social-as=`) has one running and two behind them too. */
function withMe(r: Reader, now: number): KeptDuel[] {
  if (!r.me) return []
  const half = Math.floor((now - 9 * 3600e3) / (WEEK / 2)), at = half * (WEEK / 2) + 9 * 3600e3, d = rng(97 + 31 * half), out: KeptDuel[] = [], met = new Set<string>()
  const mine = r.posts.filter((p) => p.author.id === r.id && ranked(p)).sort(quickest), bests = r.posts.filter((p) => ranked(p) && r.sample(p.author.id) && p.author.id !== r.id && !(isLater(p.id) && p.createdAt >= at)).sort(quickest)   // as this half week began: who asks stays who asked
  const add = (kind: string, p: LapPost, format: DuelFormat, more: Partial<KeptDuel> & Pick<KeptDuel, 'askedAt'>): void => {
    met.add(p.author.id)
    out.push({ id: `dm-${half}-${kind}`, by: p.author.id, to: r.id, trackId: p.track.id, vehicleClass: p.vehicleClass, format, days: 7, ...more })
  }
  /** Each other driver's best where I have a lap, by how far it is ahead of mine; below 0: behind. */
  const near = mine.filter((p, i) => mine.findIndex((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass) === i).flatMap((p) => bests.filter((q, i, all) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass
    && all.findIndex((o) => o.author.id === q.author.id && o.track.id === q.track.id && o.vehicleClass === q.vehicleClass) === i).map((q) => ({ q, by: p.lapTimeS / q.lapTimeS - 1 })))
  const pick = (quicker: boolean): LapPost | undefined => near.filter((n) => (quicker ? n.by > 0 : n.by < 0) && !met.has(n.q.author.id)).sort((a, b) => Math.abs(a.by) - Math.abs(b.by))[0]?.q
  const any = (): LapPost | undefined => { const l = bests.filter((p) => p.vehicleClass === (r.me!.vehicleClass ?? 'Rental') && !met.has(p.author.id)), all = l.length ? l : bests; return all[Math.floor(d() * all.length)] }
  if (r.sample(r.id)) {
    const run = pick(true)
    if (run) add('run', run, 'best', { askedAt: at - DAY, answer: { at: at - DAY + 40 * MIN, yes: true } })
    const won = pick(false)
    if (won) add('won', won, 'best', { askedAt: at - 12 * DAY, answer: { at: at - 12 * DAY + 3 * 3600e3, yes: true } })
    const lostTo = pick(true)
    if (lostTo) add('lost', lostTo, 'corners', { askedAt: at - 19 * DAY, answer: { at: at - 19 * DAY + 3600e3, yes: true } })
  }
  const first = pick(true) ?? any()
  if (first) add('ask', first, 'best', { askedAt: at })
  const second = near.length ? pick(false) ?? pick(true) : any()
  if (second && !met.has(second.author.id)) add('askb', second, near.length ? 'corners' : 'best', { askedAt: at - 5 * 3600e3, days: 3 })
  return out
}
/** Those between sample drivers: of this week and the two before, and further back to where this browser's days began, so that none seen here goes (WEB-331). */
const seeds = (r: Reader, now: number): KeptDuel[] => { const w = weekOf(now), back = Math.min(8, Math.max(0, w - weekOf(readKept()?.from ?? now))); return [...withMe(r, now), ...Array.from({ length: 3 + back }, (_, i) => between(r, w - i, now)).flat()] }

const shown = (r: Reader, where: 'list' | 'page') => (k: KeptDuel): boolean => visible(r, { by: k.by, with: [k.to] }, where)
const ORDER: Record<Duel['state'], number> = { asked: 1, running: 2, finished: 3, lapsed: 4, declined: 5 }

/** Everyone's, or one driver's: asked of me first, then the running, then the finished, the last first. */
export async function duels(handle?: string): Promise<Duel[]> {
  const r = await reader(), now = Date.now(), mine = await kept.list(), have = new Set(mine.map((k) => k.id)), who = handle === undefined ? undefined : r.byHandle(handle)?.id
  if (handle !== undefined && who === undefined) return []
  const all = [...mine, ...seeds(r, now).filter((k) => !have.has(k.id))].filter((k) => (who === undefined || k.by === who || k.to === who) && shown(r, 'list')(k))
  for (const k of all) schedule(r, k, now)
  const rank = (d: Duel): number => (d.state === 'asked' && d.me === 'to' ? 0 : ORDER[d.state])
  return (await Promise.all(all.map((k) => look(r, k, now)))).flatMap((d) => d ?? []).sort((a, b) => rank(a) - rank(b) || (a.state === 'running' ? a.endsAt - b.endsAt : b.endsAt - a.endsAt) || (a.id < b.id ? 1 : -1))
}
async function find(id: string, r: Reader): Promise<KeptDuel> {
  const had = await kept.get(id), week = /^ds-(\d+)-\d$/.exec(id), now = Date.now()
  const k = had ?? (week && +week[1]! <= weekOf(now) ? between(r, +week[1]!, now) : seeds(r, now)).find((x) => x.id === id)
  if (!k || !shown(r, 'page')(k)) throw lost('This duel')
  return k
}
export async function duel(id: string): Promise<Duel> {
  const r = await reader(), k = await find(id, r), now = Date.now()
  schedule(r, k, now)
  const d = await look(r, k, now)
  if (!d) throw lost('This duel')
  return d
}
/** Mine that are asked or running. */
const open = async (): Promise<Duel[]> => (await duels()).filter((d) => d.me && (d.state === 'running' || (d.state === 'asked' && d.me === 'from')))

export async function askDuel(d: DuelDraft): Promise<Duel> {
  const r = await reader(), me = signedIn(r), them = r.byHandle(d.handle), track = r.track(d.trackId)
  if (!them || !track) throw lost(them ? 'That track' : 'That driver')
  if (them.id === me.id) throw new SocialError('invalid', 'Pick somebody else: a duel takes two.')
  if (!mayReach(r, them.id)) throw new SocialError('forbidden', `${them.name} can't be asked.`)
  if (!r.sample(them.id)) throw new SocialError('invalid', `${them.name} came in a lap file and can't answer here.`)
  const now = Date.now(), k: KeptDuel = { id: newId('du', d.key), by: me.id, to: them.id, trackId: track.id, vehicleClass: d.vehicleClass, ...(d.conditions ? { conditions: d.conditions } : {}), format: d.format, days: d.days, askedAt: now }
  const had = await kept.get(k.id)
  if (had) return duel(had.id)
  const mine = await open()
  if (mine.length >= DUELS_MAX) throw new SocialError('invalid', `You have ${DUELS_MAX} duels open. Finish one first.`)
  if (mine.some((o) => [o.from.user.id, o.to.user.id].includes(them.id) && o.track.id === track.id && o.vehicleClass === d.vehicleClass && o.format === d.format)) throw new SocialError('taken', `You two already have this duel open.`)
  if (d.format === 'improved') for (const u of [me, them]) if (!bestIn(r, k, u.id, now)) throw new SocialError('invalid', `${u.id === me.id ? 'You need' : `${u.name} needs`} a lap here first, to improve on.`)
  if (!r.posts.some(counts(k))) throw new SocialError('invalid', `Nobody has a ${d.vehicleClass} lap at ${track.name} yet.`)
  await kept.put(k)
  return duel(k.id)
}
export async function answerDuel(id: string, accept: boolean): Promise<Duel> {
  const r = await reader(), me = signedIn(r), k = await find(id, r)
  if (k.to !== me.id) throw new SocialError('forbidden', 'Only whoever was asked can answer.')
  if (accept && (await open()).length >= DUELS_MAX) throw new SocialError('invalid', `You have ${DUELS_MAX} duels open. Finish one first.`)
  const answer = { at: Date.now(), yes: accept }
  await kept.change(id, (was) => (was?.answer ? was : { ...(was ?? k), answer }))
  return duel(id)
}
/** By whoever asked, while it is not answered. */
export async function dropDuel(id: string): Promise<void> {
  const r = await reader(), k = await find(id, r)
  if (k.by !== r.id) throw new SocialError('forbidden', 'Only whoever asked can take it back.')
  const a = answerOf(k, r)
  if (a && a.at <= Date.now()) throw new SocialError('invalid', 'It has been answered already.')
  await kept.remove(id)
}

/** The reader's finished duels against each driver, whom they met most first. */
export interface Against { user: Duel['from']['user']; won: number; lost: number; level: number }
export function recordOf(all: readonly Duel[]): Against[] {
  const by = new Map<string, Against>()
  for (const d of all) if (d.me && d.state === 'finished' && d.winner) {
    const user = d[d.me === 'from' ? 'to' : 'from'].user, a = by.get(user.id) ?? { user, won: 0, lost: 0, level: 0 }
    a[d.winner === 'level' ? 'level' : d.winner === d.me ? 'won' : 'lost']++
    by.set(user.id, a)
  }
  return [...by.values()].sort((a, b) => b.won + b.lost + b.level - a.won - a.lost - a.level)
}

/** Where a duel can be held: the tracks and classes with a lap, those the two share first. */
export interface Ground { trackId: string; trackName: string; vehicleClass: VehicleClass; mineS: number | null; theirsS: number | null; /** Under this many seconds the two are level. */ levelS?: number }
const grounded = (a?: LapPost, b?: LapPost, by: Between = NONE): { levelS?: number } => (a && b ? placeFor(a, b, by(a, b)) : {})
export async function grounds(handle: string): Promise<Ground[]> {
  const r = await reader(), them = r.byHandle(handle)?.id, by = new Map<string, Ground>(), two = new Map<string, LapPost>()
  for (const p of r.posts) if (ranked(p) && driven(p)) {
    const k = `${p.track.id}|${p.vehicleClass}`, g = by.get(k) ?? { trackId: p.track.id, trackName: p.track.name, vehicleClass: p.vehicleClass, mineS: null, theirsS: null }
    if (p.author.id === r.id && p.lapTimeS < (g.mineS ?? Infinity)) { g.mineS = p.lapTimeS; two.set(`${k}|a`, p) }
    if (p.author.id === them && p.lapTimeS < (g.theirsS ?? Infinity)) { g.theirsS = p.lapTimeS; two.set(`${k}|b`, p) }
    by.set(k, g)
  }
  await lined((lines) => { for (const [k, g] of by) Object.assign(g, grounded(two.get(`${k}|a`), two.get(`${k}|b`), lines)) }, linesOf)
  const worth = (g: Ground): number => (g.mineS !== null ? 2 : 0) + (g.theirsS !== null ? 1 : 0)
  return [...by.values()].filter((g) => worth(g)).sort((a, b) => worth(b) - worth(a) || a.trackName.localeCompare(b.trackName))
}

// ---- talk ------------------------------------------------------------------------------------------------

/** What a duel stands at, in words that quote its own figures. */
function standsAt(d: Duel, name: (s: DuelSide) => string): string {
  const [x, y] = [d.from.score, d.to.score]
  if (x === null || y === null) return 'No two laps to hold together yet.'
  if (ms(x) === ms(y)) return 'The same so far.'
  if (d.winner ? d.winner === 'level' : isEven(d.format, x, y, d.levelS)) return `${Math.abs(x - y).toFixed(3)} s apart, too close for GPS to tell.`
  const ahead = (d.format === 'best' ? x < y : x > y) ? d.from : d.to, by = Math.abs(x - y)
  return d.format === 'corners' ? `${name(ahead)} has ${Math.max(x, y)} corners to ${Math.min(x, y)}.` : `${name(ahead)} is ${by.toFixed(3)} s up${d.format === 'improved' ? ' on gains' : ''}.`
}
export async function duelTalk(id: string): Promise<DuelWord[]> {
  const [r, d] = await Promise.all([reader(), duel(id)]), now = Date.now(), out: DuelWord[] = []
  const word = (w: KeptWord): DuelWord[] => { const author = r.person(w.by); return author && w.at <= now && visible(r, { by: w.by }) ? [{ id: w.id, duelId: id, author, text: w.text, at: w.at, ...(w.by === r.id ? { mine: true } : { sample: r.sample(w.by) }) }] : [] }
  if (isSeed(id) && d.startsAt !== undefined && r.sample(d.from.user.id)) {
    const s = d.startsAt, first = (x: DuelSide): string => x.user.name.split(' ')[0]!
    if (d.from.startBestS !== null && d.to.startBestS !== null) out.push(...word({ id: `${id}~1`, duelId: id, by: d.from.user.id, at: s + 9 * MIN, text: `${d.from.startBestS.toFixed(3)} against your ${d.to.startBestS.toFixed(3)}. Ready when you are.` }))
    if (r.sample(d.to.user.id) && d.to.user.id !== r.id) out.push(...word({ id: `${id}~2`, duelId: id, by: d.to.user.id, at: s + 47 * MIN, text: d.format === 'corners' ? 'I only need the slow ones.' : 'Give me one clean lap and we talk again.' }))
    if (d.state === 'finished') out.push(...word({ id: `${id}~3`, duelId: id, by: (d.winner === 'to' ? d.from : d.to).user.id, at: d.endsAt + 21 * MIN, text: `${standsAt(d, (x) => first(x))} Rematch?` }))
  }
  const said = (await talk.list()).filter((w) => w.duelId === id), wait = Math.min(...said.map((w) => w.at).filter((at) => at > now))
  if (Number.isFinite(wait)) setTimeout(() => touch('duel-talk'), wait - now + 50)
  return [...out, ...said.flatMap(word)].sort((a, b) => a.at - b.at)
}
const BACK = [(s: string) => `${s} It isn't over.`, (s: string) => `Seen it. ${s}`, (s: string) => `${s} Watch the exits, that's where I look first.`, () => "I'll be out there again before this ends."]
export async function sayInDuel(id: string, text: string, key?: string): Promise<void> {
  const r = await reader(), me = signedIn(r), d = await duel(id), line = text.trim().slice(0, 500), now = Date.now()
  if (!line) throw new SocialError('invalid', 'Write something first.')
  const mine: KeptWord = { id: newId('dw', key), duelId: id, by: me.id, text: line, at: now }, dice = diceOf(mine.id), rival = d.me === 'from' ? d.to : d.from
  if (key && (await talk.get(mine.id))) return
  if (!mayReach(r, rival.user.id)) throw new SocialError('forbidden', `${rival.user.name} can't be written to.`)
  await talk.put(mine, ...(r.sample(rival.user.id) ? [{ id: newId('dw'), duelId: id, by: rival.user.id, at: Math.round(now + (20 + 40 * dice()) * SEC), text: BACK[Math.floor(dice() * BACK.length)]!(standsAt(d, (x) => (x === rival ? 'I' : x.user.id === me.id ? 'You' : x.user.name)).replace(/^I is/, 'I am').replace(/^I has/, 'I have').replace(/^You is/, 'You are').replace(/^You has/, 'You have')) }] : []))
}

/** One's own words alone. */
export async function unsayInDuel(word: string): Promise<void> {
  const r = await reader(), was = await talk.get(word)
  if (!was || was.by !== signedIn(r).id) throw new SocialError('not-found', "That isn't here any more.")
  await talk.remove(word)
}

/** The laps of a duel that are still there, whole. */
export async function duelLaps(d: Duel): Promise<[LapPost | null, LapPost | null]> {
  const got = await lapsOf([d.from.lap?.id, d.to.lap?.id].flatMap((x) => x ?? []))
  return [got.get(d.from.lap?.id ?? '') ?? null, got.get(d.to.lap?.id ?? '') ?? null]
}
