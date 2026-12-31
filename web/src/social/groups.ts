// Clubs and challenges (WEB-126), counted from the laps there are: who is in a club, which laps count in a challenge, who stands where, and what
// of it is news. The reference for a backend, in a chunk Home does not fetch; the contract suite counts again by itself. `s.posts` is
// what the reader may see (WEB-111), so whatever a block or a visibility hides is in no standing of theirs.
//
// A lap says when it was *shared*, never when it was driven: a challenge goes by the share. It is worked out anew each time and nothing of it is
// kept, so a lap deleted, hidden or edited has left it at once. When it has ended a lap may still leave it, and none may come in.

import { meanwhile } from './meanwhile'
import { dates } from '../kit/lang'
import { rowsBy } from '../boards/lined'
import { linesOf } from '../compare/apart'
import { isLevel, placeFor, placeLevel } from '../compare/level'
import {
  ABOUT_MAX, CHALLENGE_MAX_MS, CHALLENGE_MIN_MS, CLUB_NAME_MAX, CONDITIONS, ENDING_MS, SocialError, TITLE_MAX, VEHICLE_CLASSES,
  type ActivityItem, type Challenge, type ChallengeDraft, type ChallengeEdit, type ChallengePage, type ChallengeState, type Club, type ClubDraft, type ClubEdit, type ClubPage, type HiddenGroups, type LapPost, type LapStanding, type LeaderboardEntry, type Report, type User,
} from './contracts'
import { ME, has, type LocalApi, type KeptChallenge, type KeptClub, type KeptPost, type Op, type Span, type State } from './localApi'
import { rankLaps, ranked, refOf } from './maths'
import { plainText } from './outside'

type SignedIn = State & { me: User }
const DAY = 864e5

// ---- the sample's own --------------------------------------------------------------------------------

/** Before the first sample lap. */
const FOUNDED = Date.UTC(2026, 10, 2)
/** `of`: the drivers of synthetic.ts, by their number. */
const CLUBS: readonly (Omit<KeptClub, 'createdAt'> & { id: string; of: readonly number[] })[] = [
  { id: 'c-six-speed', name: 'Six-Speed Social', about: 'Gearbox karts at the Hollow. A table every week, and tea after.', homeTrackId: 'tinder-hollow', of: [4, 8, 12] },
  { id: 'c-early-grid', name: 'Quillmere Early Grid', about: 'First on track, last to agree on tyre pressures.', homeTrackId: 'quillmere', of: [1, 5, 9, 10] },
  { id: 'c-house-karts', name: 'House Kart Regulars', about: 'We take the kart we are given.', homeTrackId: 'marrow-bay', of: [3, 6, 9] },
  { id: 'c-long-sundays', name: 'Long Sundays', about: 'Juniors, their parents and anyone who brings a gazebo.', homeTrackId: 'dustbowl-nine', of: [2, 7, 11, 6, 10] },
]
/** Rounds without an end, so that at any date one is over, one is on and one is to come, and a round keeps its address and its laps for good:
 *  the week, from Monday, of a club, and the month of everyone. Both in UTC, the same moment for every reader. */
const WEEK0 = Date.UTC(2026, 10, 30), MONTH0 = 11   // December 2026
type Full = Omit<KeptChallenge, 'by'> & { id: string; by?: string; sample?: boolean }
const DATE = dates({ day: 'numeric', month: 'long', timeZone: 'UTC' }, 'en-GB'), MONTH = dates({ month: 'long', year: 'numeric', timeZone: 'UTC' }, 'en-GB')
function week(n: number): Full {
  const startsAt = WEEK0 + n * 7 * DAY
  return { id: `x-week-${n}`, title: `Six-Speed weekly, ${DATE.format(startsAt)}`, trackId: 'tinder-hollow', vehicleClass: 'Shifter', clubId: 'c-six-speed', startsAt, endsAt: startsAt + 7 * DAY, sample: true }
}
function month(n: number): Full {
  const at = (k: number) => Date.UTC(2026, MONTH0 + k), startsAt = at(n)
  return { id: `x-month-${n}`, title: `Marrow Bay, ${MONTH.format(startsAt)}`, trackId: 'marrow-bay', vehicleClass: 'Junior', startsAt, endsAt: at(n + 1), sample: true }
}
/** From the first round, or the one that is on, to the next. */
function rounds(now: number): Full[] {
  const d = new Date(now), w = Math.floor((now - WEEK0) / (7 * DAY)), m = (d.getUTCFullYear() - 2026) * 12 + d.getUTCMonth() - MONTH0
  const upTo = (n: number, of: (n: number) => Full) => Array.from({ length: n + 2 - Math.min(0, n) }, (_, i) => of(Math.min(0, n) + i))
  return [...upTo(w, week), ...upTo(m, month)]
}

// ---- who is in, and what counts ------------------------------------------------------------------------

interface Group extends KeptClub { id: string; sample: boolean; in: Map<string, Span[]> }
const within = (spans: Span[] | undefined, at: number): boolean => !!spans?.some(([from, to]) => from <= at && (to === undefined || at < to))
const cut = (s: State, id: string): boolean => { const me = s.me?.id ?? ''; return has(s.acts.block, me, id) || has(s.acts.block, id, me) }
const seenIn = (s: State, g: Group, now: number): User[] =>
  [...g.in].filter(([id, spans]) => within(spans, now) && !cut(s, id)).sort((a, b) => a[1].at(-1)![0] - b[1].at(-1)![0]).flatMap(([id]) => s.people.find((u) => u.id === id) ?? [])

function groupsOf(s: State): Map<string, Group> {
  const all = new Map(CLUBS.map(({ of, ...c }): [string, Group] => [c.id, { ...c, createdAt: FOUNDED, sample: true, in: new Map(of.map((n, i) => [`s-${n}`, [[FOUNDED + i * DAY]]])) }]))
  for (const r of s.recs) if ('club' in r) { const id = r.id.slice('club:'.length); all.set(id, { ...r.club, id, sample: false, in: new Map() }) }
  for (const r of s.recs) if ('spans' in r) {
    const [, by = ME, id] = /^(?:by:([^:]+):)?member:(.*)$/.exec(r.id)!
    const g = all.get(id!)
    g?.in.set(by, r.spans)
    // Before WEB-173 a club did not say who made it: whoever was in it from its very start.
    if (g && !g.sample && !g.by && r.spans[0]?.[0] === g.createdAt) g.by = by
  }
  return all
}

/** One look: the clock, the clubs and the challenges the reader may see, and what is kept of a lap beside the lap. */
interface Look { s: State; now: number; groups: Map<string, Group>; challenges: Full[]; kept: Map<string, KeptPost> }
function look(s: State): Look {
  const now = Date.now(), groups = new Map([...groupsOf(s)].filter(([, g]) => seenIn(s, g, now).length))
  const made = s.recs.flatMap((r): Full[] => ('challenge' in r ? [{ ...r.challenge, id: r.id.slice('challenge:'.length) }] : []))
  // One for everyone goes where its maker goes: somebody blocked, and what they called it, is not there. A club's is the club's.
  const challenges = [...made, ...rounds(now)].filter((c) => s.tracks.some((t) => t.id === c.trackId) && (c.clubId ? groups.has(c.clubId) : !c.by || !cut(s, c.by)))
  return { s, now, groups, challenges, kept: new Map(s.recs.flatMap((r) => ('post' in r ? [[r.post.id, r.post]] : []))) }
}
/** What the reader hid (WEB-173): of no list of theirs, and no news. A club takes its challenges with it. */
const hid = (s: State, kind: 'club' | 'challenge', id: string): boolean => !!s.me && has(s.acts.hide, s.me.id, `${kind}:${id}`)
const kept = (s: State, c: Full): boolean => !hid(s, 'challenge', c.id) && !(c.clubId && hid(s, 'club', c.clubId))
const stateOf = (c: Full, now: number): ChallengeState => (now < c.startsAt ? 'upcoming' : now < c.endsAt ? 'running' : 'finished')

/** The laps that count in `c`. */
function counting({ s, now, groups, kept }: Look, c: Full): LapPost[] {
  const over = now >= c.endsAt, club = c.clubId ? groups.get(c.clubId) : null
  const fits = (vehicleClass: string, conditions: string) => vehicleClass === c.vehicleClass && (!c.conditions || conditions === c.conditions)
  return s.posts.filter((p) => {
    if (!ranked(p) || p.track.id !== c.trackId || !fits(p.vehicleClass, p.conditions) || p.createdAt < c.startsAt || p.createdAt >= c.endsAt) return false
    if (club && !within(club.in.get(p.author.id), over ? c.endsAt - 1 : now)) return false
    const k = over ? kept.get(p.id) : undefined, was = k?.tags?.find(([until]) => until >= c.endsAt)
    return !k || ((k.open?.[0] ?? k.createdAt) < c.endsAt && (!was || fits(was[1], was[2])))
  })
}

function told(l: Look, c: Full, rows: LeaderboardEntry[]): Challenge {
  const { s } = l, t = s.tracks.find((x) => x.id === c.trackId)!, first = rows[0]?.post, level = rows.slice(1).filter((r) => isLevel(r.gapS, placeLevel(first!, r.post, r.lined?.[0] ?? linesOf(first!, r.post)))).length, mine = s.me && rows.find((r) => r.post.author.id === s.me!.id), club = c.clubId ? l.groups.get(c.clubId)! : null
  return { id: c.id, title: c.title, track: { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM }, vehicleClass: c.vehicleClass, ...(c.conditions ? { conditions: c.conditions } : {}),
    ...(club ? { club: { id: club.id, name: club.name, member: !!s.me && within(club.in.get(s.me.id), l.now) } } : {}), startsAt: c.startsAt, endsAt: c.endsAt, state: stateOf(c, l.now),
    drivers: rows.length, leader: first ? refOf(first) : null, ...(level ? { level } : {}),
    ...(mine ? { me: { rank: mine.rank, gapS: mine.gapS, postId: mine.post.id, ...(level && (mine.post === first || isLevel(mine.gapS, placeLevel(first!, mine.post, mine.lined?.[0] ?? linesOf(first!, mine.post)))) ? { level: true as const } : {}) } } : {}), ...(s.me && c.by === s.me.id ? { mine: true } : {}), ...(c.closed ? { closed: true as const } : {}), ...(hid(s, 'challenge', c.id) ? { hidden: true } : {}), ...(c.sample ? { sample: true } : {}) }
}

const ORDER = { running: 0, upcoming: 1, finished: 2 }
const inOrder = (now: number) => (a: Full, b: Full): number => {
  const k = stateOf(a, now), d = ORDER[k] - ORDER[stateOf(b, now)]
  return d || (k === 'running' ? a.endsAt - b.endsAt : k === 'upcoming' ? a.startsAt - b.startsAt : b.endsAt - a.endsAt) || (a.id < b.id ? -1 : 1)
}

// ---- the answers -----------------------------------------------------------------------------------------

const noClub = (): never => { throw new SocialError('not-found', "That club isn't here any more.") }
const noChallenge = (): never => { throw new SocialError('not-found', "That challenge isn't here any more.") }

function clubOf(l: Look, g: Group): Club {
  const { s } = l, home = s.tracks.find((t) => t.id === g.homeTrackId)
  return { id: g.id, name: g.name, about: g.about, homeTrack: home ? { id: home.id, name: home.name } : null, members: seenIn(s, g, l.now).length, member: !!s.me && within(g.in.get(s.me.id), l.now), ...(s.me && g.by === s.me.id ? { mine: true } : {}), ...(hid(s, 'club', g.id) ? { hidden: true } : {}), ...(g.sample ? { sample: true } : {}) }
}
export const clubs = async (a: LocalApi): Promise<Club[]> => clubsOf(await a.state()).filter((c) => !c.hidden)
function clubsOf(s: State): Club[] {
  const l = look(s)
  return [...l.groups.values()].map((g) => clubOf(l, g)).sort((a, b) => +b.member - +a.member || b.members - a.members || a.name.localeCompare(b.name))
}
export async function club(a: LocalApi, id: string): Promise<ClubPage> {
  const s = await a.state(), l = look(s), g = l.groups.get(id) ?? noClub(), is = isOf(s, id), laps = s.posts.filter((p) => ranked(p) && is(p))
  const tracks = [...new Map(laps.map((p) => [p.track.id, p.track])).values()].sort((a, b) => a.name.localeCompare(b.name))
  return { ...clubOf(l, g), people: seenIn(s, g, l.now), boards: tracks.map((track) => ({ track, classes: VEHICLE_CLASSES.filter((c) => laps.some((p) => p.track.id === track.id && p.vehicleClass === c)) })) }
}
/** Whether a lap is by somebody in the club now. */
export function isOf(s: State, id: string): (p: LapPost) => boolean {
  const { groups, now } = look(s), g = groups.get(id) ?? noClub()
  return (p) => within(g.in.get(p.author.id), now)
}

export async function challenges(a: LocalApi, clubId?: string): Promise<Challenge[]> {
  const l = look(await a.state())
  if (clubId !== undefined && !l.groups.has(clubId)) noClub()
  return l.challenges.filter((c) => (clubId === undefined ? kept(l.s, c) : c.clubId === clubId && !hid(l.s, 'challenge', c.id))).sort(inOrder(l.now)).map((c) => told(l, c, rankLaps(counting(l, c))))
    .filter((c) => !c.sample || c.state !== 'finished' || c.drivers)      // a round of the sample's nobody drove in
}
export async function challenge(a: LocalApi, id: string): Promise<ChallengePage> {
  const l = look(await a.state()), c = l.challenges.find((x) => x.id === id) ?? noChallenge(), standings = rowsBy(rankLaps(counting(l, c)), linesOf)
  return { ...told(l, c, standings), standings }
}
export async function challengesOf(a: LocalApi, postId: string): Promise<LapStanding[]> {
  const s = await a.state(), p = a.find(s, postId)
  if (!ranked(p)) return []
  const l = look(s)
  return l.challenges.filter((c) => kept(s, c)).sort(inOrder(l.now)).flatMap((c): LapStanding[] => {
    const laps = counting(l, c)
    if (!laps.some((q) => q.id === p.id)) return []
    const rows = rankLaps(laps)
    return [{ challenge: { id: c.id, title: c.title, state: stateOf(c, l.now), endsAt: c.endsAt }, rank: rows.find((r) => r.post.id === p.id)?.rank ?? null, of: rows.length }]
  })
}

/** The activity with what happened in the challenges the reader has a lap in. Whom they muted passes them in silence. */
export function withChallenges(s: State, items: readonly ActivityItem[]): ActivityItem[] {
  const l = look(s), me = s.me!, out = [...items]
  const lap = (p: LapPost) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })
  for (const c of l.challenges) {
    if (!kept(s, c)) continue
    const laps = counting(l, c).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)), first = laps.find((p) => p.author.id === me.id)
    if (!first) continue
    const rows = rankLaps(laps), mine = rows.find((r) => r.post.author.id === me.id)!, of = { challenge: { id: c.id, title: c.title } }, soon = c.endsAt - ENDING_MS
    const say = (kind: 'ending' | 'ended', at: number) => out.push({ id: `${kind}:${c.id}`, kind, at, who: me, lap: lap(mine.post), ...of, rank: mine.rank, of: rows.length })
    if (!c.closed && first.createdAt <= soon && soon <= l.now) say('ending', soon)
    if (c.endsAt <= l.now) say('ended', c.endsAt)
    const best = new Map<string, LapPost>()      // of each driver, as the laps came
    for (const p of laps) {
      const was = best.get(p.author.id), my = best.get(me.id)
      if (was && was.lapTimeS <= p.lapTimeS) continue
      best.set(p.author.id, p)
      if (p.author.id === me.id || !my || has(s.acts.mute, me.id, p.author.id)) continue
      if (p.lapTimeS < my.lapTimeS && !(was && was.lapTimeS < my.lapTimeS)) out.push({ id: `passed:${c.id}:${p.id}`, kind: 'passed', at: p.createdAt, who: p.author, lap: lap(my), by: { id: p.id, lapTimeS: p.lapTimeS }, ...placeFor(p, my, linesOf(p, my)), ...of, sample: p.author.id !== ME })
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}

// ---- the changes -------------------------------------------------------------------------------------------

const invalid = (line: string): never => { throw new SocialError('invalid', line) }
interface Made { id: string; ops: { put: NonNullable<Op['put']> }[] }
/** Asked again with the key of one that is there, it is not checked anew: its name is taken by then, by itself. */
async function make(a: LocalApi, key: string | undefined, f: (s: SignedIn) => Made): Promise<string> {
  const s = await a.signedIn()
  a.checked(key)
  const was = key && s.recs.find((r) => r.id === a.mine('key', key))
  if (was) return (was as { of: string }).of
  const { id, ops } = f(s)
  return a.once(key, id, ops, s)
}
const clubNow = async (a: LocalApi, id: string): Promise<Club | null> => clubsOf(await a.state()).find((c) => c.id === id) ?? null
export const makeClub = async (a: LocalApi, d: ClubDraft): Promise<Club> => (await clubNow(a, await make(a, d.key, (s) => newClub(a, s, d)))) ?? noClub()
export async function joinClub(a: LocalApi, id: string, on: boolean): Promise<Club | null> {
  const s = await a.signedIn()
  await a.keep(join(a, s, id, on), s)
  return clubNow(a, id)
}
export const makeChallenge = async (a: LocalApi, d: ChallengeDraft): Promise<ChallengePage> => challenge(a, await make(a, d.key, (s) => newChallenge(s, d)))
export const dropChallenge = async (a: LocalApi, id: string): Promise<void> => { const s = await a.signedIn(); await a.keep(drop(s, id), s) }

/** The words of a club, held to the rules; `id`: the one that has them already. */
function sayClub(s: SignedIn, d: ClubDraft, id?: string): Pick<KeptClub, 'name' | 'about' | 'homeTrackId'> {
  const name = plainText(d.name).replace(/\s+/g, ' '), homeTrackId = d.homeTrackId ?? null, about = plainText(d.about ?? '')
  if (!name || name.length > CLUB_NAME_MAX) invalid(`Give the club a name, ${CLUB_NAME_MAX} letters at most.`)
  if (about.length > ABOUT_MAX) invalid(`Say it in ${ABOUT_MAX} letters at most.`)
  if (homeTrackId !== null && !s.tracks.some((t) => t.id === homeTrackId)) throw new SocialError('not-found', "That track isn't here.")
  if (clubsOf(s).some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new SocialError('taken', `There is a club called ${name} already.`)
  return { name, about, homeTrackId }
}
function newClub(a: LocalApi, s: SignedIn, d: ClubDraft): Made {
  const id = crypto.randomUUID(), now = Date.now()
  return { id, ops: [{ put: { id: `club:${id}`, club: { ...sayClub(s, d), createdAt: now, by: s.me.id } } }, { put: { id: a.mine('member', id), spans: [[now]] } }] }
}

/** All that is kept of a club and its challenges. */
const without = (s: State, id: string): Op[] =>
  s.recs.filter((r) => ('challenge' in r ? r.challenge.clubId === id : 'club' in r ? r.id === `club:${id}` : 'spans' in r && r.id.endsWith(`member:${id}`))).map((r) => ({ del: r.id }))

/** What is kept of a club of the user's own making (WEB-173). */
function myClub(s: SignedIn, id: string): KeptClub {
  const g = look(s).groups.get(id) ?? noClub(), r = s.recs.find((x) => x.id === `club:${id}`)
  if (g.by !== s.me.id || !r || !('club' in r)) throw new SocialError('forbidden', 'Only who made a club can change or close it.')
  return r.club
}
export async function editClub(a: LocalApi, id: string, d: ClubEdit): Promise<Club> {
  const s = await a.signedIn(), was = myClub(s, id), { name, about, homeTrackId } = meanwhile(d, was, { name: 'the name', about: 'what it is about', homeTrackId: 'the home track' }), now = { name: name ?? was.name, about: about ?? was.about, homeTrackId: homeTrackId === undefined ? was.homeTrackId : homeTrackId }
  // A home track that is not there any more is no reason to refuse the rest.
  if (homeTrackId === undefined && !s.tracks.some((t) => t.id === now.homeTrackId)) now.homeTrackId = null
  await a.keep([{ put: { id: `club:${id}`, club: { ...was, ...sayClub(s, now, id), by: s.me.id } } }], s)
  return (await clubNow(a, id)) ?? noClub()
}
export async function closeClub(a: LocalApi, id: string): Promise<void> {
  const s = await a.signedIn()
  myClub(s, id)
  await a.keep(without(s, id), s)
}

function join(a: LocalApi, s: SignedIn, id: string, on: boolean): Op[] {
  const { groups, now } = look(s), g = groups.get(id) ?? noClub(), was = g.in.get(s.me.id) ?? []
  if (on === within(was, now)) return []
  if (on) return [{ put: { id: a.mine('member', id), spans: [...was, [now]] } }]
  // The last one out: what they made here goes. (Of the sample's clubs nothing is in the store but who came and went.)
  if (!g.sample && ![...g.in].some(([who, spans]) => who !== s.me.id && within(spans, now))) {
    return without(s, id)
  }
  return [{ put: { id: a.mine('member', id), spans: was.map(([from, to]) => [from, to ?? now]) } }]
}

/** What a clock may be behind another by. */
const SKEW_MS = 60_000
const titleOf = (t: string): string => {
  const title = plainText(t).replace(/\s+/g, ' ')
  if (!title || title.length > TITLE_MAX) invalid(`Give the challenge a name, ${TITLE_MAX} letters at most.`)
  return title
}
function checkWhat(s: SignedIn, { trackId, vehicleClass, conditions }: Pick<ChallengeDraft, 'trackId' | 'vehicleClass' | 'conditions'>): void {
  if (!s.tracks.some((t) => t.id === trackId)) throw new SocialError('not-found', "That track isn't here.")
  if (!VEHICLE_CLASSES.includes(vehicleClass) || (conditions !== undefined && !CONDITIONS.includes(conditions))) invalid('Pick a class and conditions from the lists.')
}
/** `was`: the start it has already, which may be long past. */
function times(now: number, asked: number, end: number, was?: number): Pick<KeptChallenge, 'startsAt' | 'endsAt'> {
  if (!Number.isFinite(asked) || (asked !== was && asked < now - SKEW_MS)) invalid('A challenge starts now or later: a start in the past would count laps that are there already.')
  if (asked > now + CHALLENGE_MAX_MS) invalid('A challenge starts within a year.')
  const startsAt = asked === was ? was : Math.round(Math.max(asked, now)), endsAt = Math.round(end)
  if (!(endsAt - startsAt >= CHALLENGE_MIN_MS && endsAt - startsAt <= CHALLENGE_MAX_MS)) invalid('A challenge runs for an hour at least, and a year at most.')
  return { startsAt, endsAt }
}
function newChallenge(s: SignedIn, d: ChallengeDraft): Made {
  const l = look(s), title = titleOf(d.title), { trackId, vehicleClass, conditions, clubId } = d, id = crypto.randomUUID()
  checkWhat(s, d)
  if (clubId !== undefined) {
    const g = l.groups.get(clubId) ?? noClub()
    if (!within(g.in.get(s.me.id), l.now)) throw new SocialError('forbidden', `Only members of ${g.name} can make a challenge for it.`)
  }
  return { id, ops: [{ put: { id: `challenge:${id}`, challenge: { title, trackId, vehicleClass, ...(conditions ? { conditions } : {}), ...(clubId === undefined ? {} : { clubId }), ...times(l.now, d.startsAt ?? l.now, d.endsAt), by: s.me.id } } }] }
}
/** A challenge of the user's own making, and whether somebody else has a lap in it. */
function myChallenge(s: SignedIn, id: string, line: string): { l: Look; c: Full; was: KeptChallenge; others: boolean } {
  const l = look(s), c = l.challenges.find((x) => x.id === id) ?? noChallenge(), r = s.recs.find((x) => x.id === `challenge:${id}`)
  if (c.by !== s.me.id || !r || !('challenge' in r)) throw new SocialError('forbidden', line)
  return { l, c, was: r.challenge, others: counting(l, c).some((p) => p.author.id !== s.me.id) }
}
function drop(s: SignedIn, id: string): Op[] {
  const { l, c, others } = myChallenge(s, id, 'Only who made a challenge can delete it.')
  if (l.now >= c.endsAt) throw new SocialError('forbidden', 'It has ended: its result stays.')
  if (others) throw new SocialError('forbidden', 'Somebody else has a lap in it: it stays until it ends.')
  return [{ del: `challenge:${id}` }]
}
export async function editChallenge(a: LocalApi, id: string, asked: ChallengeEdit): Promise<ChallengePage> {
  const s = await a.signedIn(), { l, was, others } = myChallenge(s, id, 'Only who made a challenge can change it.')
  if (l.now >= was.endsAt) throw new SocialError('forbidden', 'It has ended: its result stays.')
  const d = meanwhile(asked, was, { title: 'the name', trackId: 'the track', vehicleClass: 'the class', conditions: 'the conditions', startsAt: 'the start', endsAt: 'the end' })
  const { conditions: _, ...rest } = was, conditions = d.conditions === undefined ? was.conditions : d.conditions ?? undefined
  const what = { trackId: d.trackId ?? was.trackId, vehicleClass: d.vehicleClass ?? was.vehicleClass, ...(conditions ? { conditions } : {}) }, startsAt = d.startsAt ?? was.startsAt, endsAt = d.endsAt ?? was.endsAt
  const now: KeptChallenge = { ...rest, ...what, startsAt, endsAt, title: d.title === undefined ? was.title : titleOf(d.title) }
  if (what.trackId !== was.trackId || what.vehicleClass !== was.vehicleClass || conditions !== was.conditions || startsAt !== was.startsAt || endsAt !== was.endsAt) {
    if (others) throw new SocialError('forbidden', 'Somebody else has a lap in it: only its name can be changed now.')
    checkWhat(s, what)
    Object.assign(now, times(l.now, startsAt, endsAt, was.startsAt))
    if (now.endsAt <= l.now) invalid('That end has passed. To end it now, close it.')
  }
  await a.keep([{ put: { id: `challenge:${id}`, challenge: now } }], s)
  return a.challenge(id)
}
export async function closeChallenge(a: LocalApi, id: string): Promise<ChallengePage> {
  const s = await a.signedIn(), { l, c, was } = myChallenge(s, id, 'Only who made a challenge can close it.')
  if (l.now < was.startsAt) throw new SocialError('forbidden', 'It has not started: delete it instead.')
  // Every lap that is in it now stays in it: the end is not in it, so it is after the last of them.
  if (l.now < was.endsAt) await a.keep([{ put: { id: `challenge:${id}`, challenge: { ...was, closed: true, endsAt: Math.max(l.now, was.startsAt + 1, ...counting(l, c).map((p) => p.createdAt + 1)) } } }], s)
  return a.challenge(id)
}

// ---- out of sight, and reported (WEB-173) ---------------------------------------------------------------------

/** The club or the challenge, with what it is called and who made it. */
function thing(s: State, kind: 'club' | 'challenge', id: string): { name: string; by?: string; text?: string } {
  const l = look(s)
  if (kind === 'club') { const g = l.groups.get(id) ?? noClub(); return { name: g.name, by: g.by, text: g.about } }
  const c = l.challenges.find((x) => x.id === id) ?? noChallenge()
  return { name: c.title, by: c.by }
}
export async function hideGroup(a: LocalApi, kind: 'club' | 'challenge', id: string, on: boolean): Promise<void> {
  const s = await a.signedIn()
  if (on && thing(s, kind, id).by === s.me.id) invalid(`This ${kind} is yours: close it instead.`)
  if (on !== hid(s, kind, id)) await a.keep([a.act(s.me.id, 'hide', `${kind}:${id}`, on)], s)
}
export async function hiddenGroups(a: LocalApi): Promise<HiddenGroups> {
  const s = await a.state(), l = look(s), out: HiddenGroups = { clubs: [], challenges: [] }
  for (const [what] of [...s.acts.hide.get(s.me?.id ?? '') ?? []].sort((x, y) => y[1] - x[1])) {
    const id = what.slice(what.indexOf(':') + 1), g = what.startsWith('club:') ? l.groups.get(id) : null, c = g === null ? l.challenges.find((x) => x.id === id) : null
    if (g) out.clubs.push({ id, name: g.name })
    if (c) out.challenges.push({ id, title: c.title })
  }
  return out
}
export function reported(s: SignedIn, kind: 'club' | 'challenge', id: string): Pick<Report, 'who' | 'about' | 'text'> {
  const { name, by, text } = thing(s, kind, id), who = by && s.people.find((u) => u.id === by)
  if (by === s.me.id) invalid(`You can't report a ${kind} of your own.`)
  return { ...(who ? { who } : {}), about: { id, name }, ...(text ? { text } : {}) }
}
