// `SocialApi` answered inside this browser (WEB-98): the synthetic world (synthetic.ts) under this
// profile's own records in IndexedDB. No request is ever made; nothing leaves the machine. Every
// call reads the store afresh, so two tabs agree and a reload shows what was kept.
//
// It answers one reader (WEB-111): the profile of this browser, or with `as` one of the sample drivers, over the same
// store. So what a lap's author, a follower, a stranger and somebody blocked each see can be held to the contract, and
// looked at (`?social-as=HANDLE`). Signed out, the reader is a stranger.
//
// `?social-latency=MS` delays every answer, to look at the loading states; 0 without it.
// `?social-scale=N` makes the sample world N laps long (WEB-114): what a feed of 500 costs, or how an empty one looks.

import { asked } from '../compare/level'
import type { CircuitRec } from '../store/tracks'
import { OLD, change, get, gets, inParts, isOld, type StoreName, type Write } from '../store/db'
import { ms, sessionOf, traceHolds } from './checks'
import { canStream, reelUrl, reels } from '../video/reels'
import { LOCK, claim, isMaking, release, tell } from './clipState'
import { NoFiles, SAMPLE_FPS, SAMPLE_H, SAMPLE_W, canWriteFiles, clipFile, sampleFile, sampleFrames } from './clipStore'
import {
  type ActivityItem, type ActivityPage,
  CAPTION_MAX, COMMENTERS, MESSAGERS, CONDITIONS, CORNERS_MAX, DRIVER_NAME_MAX, HANDLE_RE, KART_MAX, KEY_RE, NOTE_LONG, NOTE_MAX, REPORT_REASONS, SocialError, UNDO_S, VEHICLE_CLASSES, VISIBILITIES, type Comment, type FeedPage, type FeedQuery,
  type ClipFigures, type Commenters, type Hidden, type LapMedia, type LapPost, type LapTelemetry, type LapTrace, type LeaderboardEntry, type LeaderboardFilters, type MediaUpdate, type Mention, type PostEdit, type Privacy, type ProfileDraft, type Report, type ReportKind, type ReportReason,
  type SearchResults, type ShareDraft, type SocialApi, type Track, type TrackPage, type TrackRecords, type User, type UserProfile, type UserFront, type UserLapsQuery, type Visibility,
  RIVALS_MAX, type Explore, type Goal, type GoalDraft, type TrackProgress, type LapClock, type LapFiles, type Regular, type SharedLap, type LapSetup, type VehicleClass, type Versus, type Lesson, type Page, type StudiedLap,
  type Challenge, type ChallengeDraft, type ChallengeEdit, type ChallengePage, type Club, type ClubDraft, type ClubEdit, type ClubPage, type HiddenGroups, type LapStanding, type LapPlace, type LearnFrom,
} from './contracts'
import { type Gone, type Where, tellGone } from './gone'
import { trickle, type Followed, type Liked, type NamedIn } from './reactions'
import { driven, feedOf, finest, honoursOf, matches, pageOf, rankLaps, ranked, recordBook, sectorsOf } from './maths'
import { isQuiet, quiet } from './shelves'
import { FIRST, holdEpoch, isLater, sampleClock, sampleNow, type Clock } from './sampleEpoch'
import type { Later } from './later'
import type { answersTo } from '../community/scenes/answers'
import { NEWEST, POSTS, SEED, type World, worldInSteps } from './synthetic'

const PAGE = 8
export const ME = 'me'

// The records of the `social` store; the id's prefix is the kind. What the profile of this browser did is kept as it was
// before WEB-111; a sample driver's doing (`as`) has `by:<their id>:` before it, or their id in `by`.
export type Rec =
  | { id: string; user: User | null }                     // `profile`; null: signed out
  | { id: string; post: KeptPost }
  | { id: string; track: Track; by?: string }
  | { id: string; comment: KeptComment; by?: string }
  | { id: string; gone: string; by: string; at: number }      // `gone:<comment>` (WEB-117): deleted, on which lap, by whom, when
  | { id: string; telemetry: LapTelemetry }
  | { id: string; trace: LapTrace }                         // `~trace:<lap>` (WEB-148)
  | { id: string; clock: Uint16Array }                      // `~clock:<lap>` (WEB-195): clocks.ts
  | { id: string; key: string; of: string }                  // what a repeated request made the first time
  | { id: string; report: Report }
  | { id: string; privacy: Privacy; since: number }
  | { id: string; at: number }                                // `seen`: how far Activity was read
  | { id: string; savedAt: number }
  | Mark
  | CircuitRec                                                // `circuit:<name>` (WEB-172): of the recordings alone (store/tracks.ts)
  | { id: string; goal: KeptGoal }
  | { id: string; club: KeptClub }                            // `club:<id>` (WEB-126)
  | { id: string; spans: Span[] }                             // `member:<club>`: when they were in it
  | { id: string; challenge: KeptChallenge }
  | Act
  | Rev
/** `rev` (WEB-134): another one with every change. `log` (WEB-148): the last changes, each as the `rev` before it and the ids it wrote, so
 *  that whoever has read the store once reads those alone. */
interface Rev { id: string; rev: string; log?: [was: string, ids: string[]][] }
const LOG = 40, LOG_IDS = 100
/** `like:<lap>`, `cheer:<comment>`, `follow:<driver>`, `block:<driver>`, `mute:<driver>`, `hide:club:<club>`, `hide:challenge:<challenge>` (WEB-173), and `saved:<lap>`. Without `at`: an older one.
 *  `on: false`: taken back, though the sample drivers' own doing (reactions.ts) says otherwise. */
interface Act { id: string; at?: number; savedAt?: number; on?: false }
/** `tried:<corner>:<lap>` (WEB-120): a record for each, so that two marks at once are both kept. The lap is last in the id, as in a like's. */
interface Mark { id: string; at: number; of: number }
/** What a goal is beside what is derived from the laps (WEB-119). `lap`: the id of the lap to beat. */
export interface KeptGoal { id: string; trackId: string; vehicleClass: VehicleClass; targetS: number; setAt: number; lap?: string }
export interface KeptClub { name: string; about: string; homeTrackId: string | null; createdAt: number; /** The id of whoever made it (WEB-173); absent on those made before: groups.ts tells it by who was first in. */ by?: string }
export type Span = [from: number, to?: number]
/** `by`: the id of whoever made it. `closed`: they ended it early (WEB-173), so nobody was told that it was about to. */
export interface KeptChallenge extends Omit<ChallengeDraft, 'key'> { startsAt: number; by: string; closed?: true }
/** What a look reads. `~` sorts after every other kind: a lap's telemetry (~30 KB), its trace (~7 KB) and its clock are read by its own id, never with the
 *  rest; and `at:` and `from:` (mine.ts) are of the recordings alone. A lap's id is a random one: half of them sort before `u-8`. */
const READ = [['', 'at:'], ['at;', 'circuit:'], ['circuit;', 'comment:'], ['comment:', 'focus:'], ['focus;', 'from:'], ['from;', 'post:u-8'], ['post:u-8', '~']] as const, AT_ONCE = 400
/** mine.ts's token of the demo's session (key 'demo', 168408 bytes): FNV-1a of `demo|168408`. */
const OLD_DEMO = 'b316472d'
const read = (id: string): boolean => READ.some(([from, below]) => id >= from && id < below)
/** The traces kept in memory, those asked for last (WEB-148): 7 KB each. */
const TRACES = 300

/** Whom a text names, and since when: found once, when it was written, so that a handle that changes hands takes nobody along. */
export interface Named { handle: string; id: string; at: number }
/** WEB-204's own fields of a comment are kept beside it, in community/store.ts. */
export type KeptComment = Omit<Comment, 'author' | 'mentions' | 'likeCount' | 'likedByMe' | 'toM' | 'vs' | 'answered' | 'reacted' | 'drawing'> & { mentions?: Named[] }
/** What an invented driver said is not in the store: that it was deleted has to stay there. */
export const invented = (commentId: string): boolean => /^(sc\d|~)/.test(commentId)
/** `first`: the class it was shared in, once that was changed; what the sample drivers did about it then stays done. */
export type KeptPost = Omit<LapPost, 'author' | 'mine' | 'droveOn' | 'track' | 'likeCount' | 'commentCount' | 'likedByMe' | 'media' | 'mentions' | 'trace'> & { trackId: string; /** An older build's: `~trace:<lap>` has it since WEB-148. */ trace?: LapTrace; media?: KeptMedia; mentions?: Named[]; first?: VehicleClass; tags?: Tagged[]; by?: string | User; holder?: string; open?: Open }   // by: whose it is; a User, when it came in a file (WEB-115), which only `holder` has
/** What a lap was tagged as before a change, and until when (WEB-126): a challenge that has ended goes by what stood at its end. */
export type Tagged = [until: number, vehicleClass: VehicleClass, conditions: KeptPost['conditions']]
/** While others could see it (WEB-111): since when, and until when. The sample drivers react in that time only. */
type Open = [from: number, to?: number]
/** What a lap was driven with, to a reader who is not its driver (WEB-283): the weight only where they may see it, and never whom else it is shown to. */
const shownSetup = ({ kartType, tyres, weightKg }: LapSetup, sees: boolean): { setup?: LapSetup } => {
  // By name: what a newer build keeps there is not this one's to show.
  const setup = { ...(kartType ? { kartType } : {}), ...(tyres ? { tyres } : {}), ...(sees && weightKg !== undefined ? { weightKg } : {}) }
  return Object.keys(setup).length ? { setup } : {}
}
/** One change of the store. */
export interface Op { put?: Rec; add?: Rec; del?: string; edit?: [string, (was: never) => Rec] }
/** The clip and its poster are files in OPFS (clipStore.ts); the record has their figures only. */
export interface KeptMedia { state: LapMedia['state']; line?: string; poster?: boolean; video?: ClipFigures }

/** Every sample lap has a video (WEB-207), so that any two can be watched side by side. A list says they have one; it is made when one is
 *  opened, playing as it is drawn, and the oldest go when there are many (sampleClip.ts). */
const LISTED: LapMedia = { state: 'ready', posterUrl: null, video: null }
const canFilm = (): boolean => typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && (canStream() || canWriteFiles())   // streamed, one need not be kept: Safari before 26, a private window

export const TRACK_NAME_MAX = 60
const DEFAULTS: Privacy = { visibility: 'public', comments: 'everyone' }

/** The store changed between a look and the change that was decided from it (WEB-134): it is decided anew. */
class Stale extends Error {}

const discover = () => import('./discover')
/** What is written, checked and changed (WEB-117): Home reads, and has no use for it. */
const words = () => import('./words')
/** Progress, goals and rivals (WEB-119): not fetched for a reader who has none. */
const strive = () => import('./strive')
/** A lap out of a file, and what goes for good (WEB-134). */
const inOut = () => import('./inOut')
const standing = () => import('./standing')   // WEB-131
/** Clubs and challenges (WEB-126): not fetched for a reader with no lap that could be in one, until a page asks. */
const groups = () => import('./groups')

const STOPPED = "The video wasn't finished: the page was closed."

/** Until it is edited, everyone is "You": nothing asks for a name before a like or a share. */
const GUEST: User = { id: ME, handle: 'you', name: 'You', avatarSeed: 7, homeTrackId: null, bio: '' }

/** For each driver, whom (or which laps) they did it to, and when. */
type Acts = Map<string, Map<string, number>>
export const has = (a: Acts, who: string, what: string): boolean => !!a.get(who)?.has(what)
const KINDS = ['like', 'cheer', 'follow', 'saved', 'block', 'mute', 'rival', 'hide'] as const
type Kind = (typeof KINDS)[number]

export interface State {
  /** The reader; null: signed out. */
  me: User | null
  /** Everyone, this browser's profile first. */
  people: User[]
  /** Those the reader may know of. */
  tracks: Track[]
  /** The ids of the tracks the reader added. */
  added: Set<string>
  /** The laps the reader may see, newest first, the counts and likedByMe the reader's own. Of a lap that is kept here, without its `trace` and with
   *  no more than the state of its video as it was kept: an answer is given both on its way out (`dress`). */
  posts: LapPost[]
  /** Every lap the reader shared, also while signed out. */
  own: LapPost[]
  /** The drivers of the laps that came in files (WEB-115): there as long as one of their laps is. */
  friends: User[]
  comments: Comment[]
  /** The comments that were deleted, by id. */
  gone: Map<string, { gone: string; by: string; at: number }>
  /** Those of them that would be here again, were their delete taken back (WEB-132). */
  buried: Set<string>
  /** Where the reader is named. */
  named: NamedIn[]
  acts: Record<Kind, Acts>
  /** The followers of each driver that are kept, or invented as they come. */
  followers: Map<string, number>
  likes: Liked[]
  follows: Followed[]
  privacy: Privacy
  reports: Report[]
  /** Of each lap, the corners the reader marked. */
  tried: Map<string, (Mark & { n: number })[]>
  /** The reader's own, none signed out. */
  goals: KeptGoal[]
  seenAt: number
  recs: Rec[]
  /** Which state of the store this is. */
  rev: string | undefined
  /** Until when it is so, if nothing changes the store (WEB-148): a sample driver does something then, or a minute to undo is over. */
  until: number
}

/** A page of rows that are newest first by `at`, then by id downwards. The cursor is the place of the last row shown,
 *  which stands when the row itself has gone. */
function pageAfter<T extends { id: string }>(all: T[], at: (x: T) => number, cursor: string | null | undefined, size: number): { items: T[]; next: string | null } {
  const [t, ...id] = (cursor ?? '').split(':'), last = id.join(':')
  const from = cursor ? all.findIndex((x) => at(x) < +t! || (at(x) === +t! && x.id < last)) : 0
  const items = from < 0 ? [] : all.slice(from, from + size), end = items[size - 1]
  return { items, next: end && from + size < all.length ? `${at(end)}:${end.id}` : null }
}

/** Runs a generator to its end in slices shorter than a frame, and not at all while a dropped recording is
 *  being read (WEB-102): the laps on Home can wait, the first lap time cannot. */
const SLICE_MS = 5
/** The next task: input and frames go first. Not a timer: nested ones wait 4 ms each, as long as the slice itself (WEB-116). */
export const breath = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })
async function inSlices<T>(g: Generator<void, T>): Promise<T> {
  for (;;) {
    // Before the first slice too: whoever asks first is making a page (WEB-138).
    await breath()
    while (document.body.classList.contains('acked')) await new Promise((r) => setTimeout(r, 100))
    const end = performance.now() + SLICE_MS
    do {
      const s = g.next()
      if (s.done) return s.value
    } while (performance.now() < end)
  }
}

/** Records whose change may take laps from a reader: what the other tabs are told of it (WEB-138). `shut`: a lap that is not public any more. */
const TAKES = /^(?:by:([^:]+):)?(follow|mute|block|post|shut|profile):?(.*)$/
const tabs = 'BroadcastChannel' in self ? new BroadcastChannel('pacer.gone') : null

export class LocalApi implements SocialApi {
  private readonly latencyMs: number
  private making: Promise<World> | null = null
  private world: World | null = null
  private clock: Clock | null = null
  /** The sample's laps that have come out since the first look (WEB-331). */
  private later: Later | null = null
  /** Fetched once the reader has written under a lap. */
  private answers: typeof answersTo | null = null
  /** Another clock was put down (a restored backup): the sample is made anew by it. */
  anew(): void { this.world = this.making = this.clock = this.later = this.made = null }
  /** The sample laps in full, each computed when it is opened. */
  private readonly full = new Map<string, () => LapTelemetry>()
  /** Object URLs of a post's files, made once each: they hold no bytes, and an <img> or <video> reads
   *  from them by range. */
  private readonly urls = new Map<string, Partial<Record<'jpg' | 'mp4', string>>>()
  /** The sample laps that have a video (WEB-105), each with the line of a try that failed. */
  private readonly filmed = new Map<string, string>()
  /** The handle of the sample driver who reads; null: this browser's profile. */
  private readonly as: string | null
  private readonly count: number
  /** The laps this reader was ever told of, as last seen: what a page has of one may be no more than its id and its time (WEB-142). */
  private readonly known = new Map<string, LapPost>()
  /** `stays`: false for one made to share a single lap (duels/drive.ts). What listens is never let go, and the whole sample with it, some 3 MB (WEB-312). */
  constructor(latencyMs = 0, count = POSTS, as: string | null = null, stays = true) {
    this.latencyMs = latencyMs
    this.count = count
    this.as = as
    if (!stays) return
    tabs?.addEventListener('message', (e: MessageEvent<string[]>) => this.took(e.data, false))
    // A page brought back, from behind another or from the history, may have been told nothing meanwhile: it looks (WEB-156). Not on a server.
    for (const back of ['visibilitychange', 'pageshow']) globalThis.addEventListener?.(back, () => { if (this.made && !document.hidden) void this.state().catch(() => {}) })
  }
  /** Told the newest sample lap as soon as there is one, long before the first answer (WEB-267). */
  first?: (p: LapPost) => void
  /** The id of the reader, also while signed out. */
  get reader(): string {
    return (this.as && this.world?.users.find((u) => u.handle === this.as)?.id) || ME
  }

  // ---- the store ---------------------------------------------------------------------------------

  private asked: Promise<State> | null = null
  /** What the store held at the last look, by id, and which `rev` that was. */
  private had: { recs: Map<string, Rec>; rev: string | undefined } | null = null
  /** What was made of it: it stands while the store says the same `rev` (WEB-148). */
  private made: State | null = null
  private turn: Promise<unknown> = Promise.resolve()
  /** What stands now. Calls of one task (Home asks for its laps and its records) are one question, so one answer (WEB-116);
   *  a later one asks the store whether anything changed. */
  state(): Promise<State> {
    if (!this.asked) queueMicrotask(() => (this.asked = null))
    return (this.asked ??= this.look())
  }
  private async look(): Promise<State> {
    if (this.latencyMs) await new Promise((r) => setTimeout(r, this.latencyMs))
    const rev = get<Rev>('social', 'rev').then((r) => ({ rev: r?.rev }), () => null)
    // Read while the sample's laps are being made.
    if (!this.world) this.turn = this.turn.then(() => this.stored()).catch(() => {})
    const clock = (this.clock ??= sampleClock(NEWEST)), seen = sampleNow(), due = this.count === POSTS && seen >= clock.from + FIRST
    const film = (laps: LapPost[]) => { if (canFilm()) for (const p of laps) this.filmed.set(p.id, '') }
    if (!this.world) await (this.making ??= inSlices(worldInSteps(SEED, this.full, this.count, clock.at, due ? undefined : this.first))).then((w) => {
      this.world ??= (film(w.posts), w)
    })
    if (due && !(this.later && seen < this.later.next)) {
      const m = await import('./later').catch(() => null), had = this.later   // not there (offline, before it was ever fetched): asked again at the next look
      if (m && this.clock === clock) {
        const l = (this.later ??= new m.Later(this.world!, clock))
        film(l.upTo(seen))
        if (!had && l.laps.length) this.first?.(l.laps[l.laps.length - 1]!)
      }
    }
    const now = await rev, s = this.made
    if (s && now && now.rev === s.rev && Date.now() < s.until) return s
    // One at a time: whoever asks meanwhile gets what this one makes, if it is still so then.
    const next = this.turn.then(() => this.make())
    this.turn = next.catch(() => {})
    return next
  }
  private async make(): Promise<State> {
    // Storage off (a private window, say): the sample content still reads; only writes fail.
    const recs = await this.stored().catch(() => null)
    if (isOld()) throw new SocialError('unavailable', OLD)   // not as if nothing had been kept (WEB-142)
    const s = this.made
    if (recs && s && s.rev === recs.rev && Date.now() < s.until) return s
    if (recs && !this.answers && [...recs.recs.values()].some((r) => 'comment' in r)) this.answers = await import('../community/scenes/answers').then((m) => m.answersTo, () => null)
    const made = await inSlices(this.derive(recs?.recs ?? new Map(), recs?.rev))
    // What was made without the store does not stand once the store answers again.
    if (!recs) return made
    this.made = made
    holdEpoch(made.own.length > 0)
    if (s) this.missed(s, made)
    return made
  }
  /** What took laps from the reader since the last look, as the pages were told it. */
  private toldOf: Gone[] = []
  /** Laps went between two looks and no message said so, however far apart the two are (WEB-156): the pages are told now. */
  private missed(was: State, now: State): void {
    const said = this.toldOf.splice(0), there = new Set(now.posts.map((p) => p.id)), id = this.reader, out = !!was.me && !now.me
    const gone: Gone = (lap, from) => {
      const p = this.known.get(lap.id.replace(/^s-/, '')), a = p?.author.id ?? ''
      return !!p && (!there.has(p.id) || (!!from && (out || (has(now.acts.mute, id, a) && !has(was.acts.mute, id, a)))) || (from === 'following' && has(was.acts.follow, id, a) && !has(now.acts.follow, id, a)))
    }
    if (was.posts.some((p) => ([undefined, 'feed', 'following'] as (Where | undefined)[]).some((from) => gone(p, from) && !said.some((g) => g(p, from))))) tellGone(gone, false)
  }
  /** The store's records as they are now: those that changed since the last look, or else all of them. */
  private async stored(): Promise<{ recs: Map<string, Rec>; rev: string | undefined }> {
    for (;;) {
      const now = await get<Rev>('social', 'rev'), had = this.had
      if (had && had.rev === now?.rev) return had
      const from = had ? (now?.log ?? []).findIndex(([was]) => was === (had.rev ?? '')) : -1
      if (had && from >= 0) {
        const ids = [...new Set(now!.log!.slice(from).flatMap(([, l]) => l))].filter(read), found = await gets<Rec>('social', ids)
        ids.forEach((id, i) => { this.lost.delete(id.slice(5)); if (found[i]) had.recs.set(id, this.light(found[i])); else had.recs.delete(id) })
        this.had = { recs: had.recs, rev: now!.rev }
        continue   // nothing changed meanwhile, or that too
      }
      const recs = new Map<string, Rec>()
      this.lost.clear()
      let old = false
      if (await get('social', `at:${OLD_DEMO}`)) this.demos = await inOut().then((m) => m.lapsFrom(OLD_DEMO)).catch(() => undefined)
      // The ranges are read side by side: the store looks for the next part of one while another's is taken in.
      const all = await Promise.all(READ.map(async ([a, b]) => { const got: Rec[] = []; for await (const part of inParts<Rec>('social', a, b, AT_ONCE)) for (const r of part) { old ||= 'post' in r && !!r.post.trace; got.push(this.light(r)) } return got }))
      for (const got of all) for (const r of got) recs.set(r.id, r)
      this.had = { recs, rev: now?.rev }
      if (old) void inOut().then((m) => m.setApart([...recs.keys()].filter((id) => id.startsWith('post:')))).catch(() => {})
      if ((await get<Rev>('social', 'rev'))?.rev === now?.rev) return this.had
    }
  }
  /** WEB-187: the demo's laps that were shared before a lap said so (WEB-181), by what they were made from (mine.ts). */
  private demos: Set<string> | undefined
  /** A record without the trace that an older build kept in it: it is asked for when it is shown. */
  private light(r: Rec): Rec {
    if (!('post' in r)) return r
    const old = !r.post.demo && this.demos?.has(r.post.id)
    // The demo is nobody's lap: one that went out as the reader's own, for everyone, is theirs alone (WEB-310).
    const apart = (old || r.post.demo) && typeof r.post.by !== 'object' && r.post.visibility !== 'private'
    if (!r.post.trace && !old && !apart) return r
    const { trace: _, ...post } = r.post
    return { ...r, post: { ...post, ...(old ? { demo: true as const } : {}), ...(apart ? { visibility: 'private' as const } : {}) } }
  }

  private *derive(held: Map<string, Rec>, rev: string | undefined): Generator<void, State> {
    const w = this.world!, recs = [...held.values()]
    const reader = this.reader, now = Date.now(), users = w.users, later = this.later?.laps ?? []
    let profile: User | null = GUEST, seenAt = 0, step = 0
    const long = () => !(++step % 256)      // in a loop over all there is: whether to look at the clock
    const acts = { like: new Map(), cheer: new Map(), follow: new Map(), saved: new Map(), block: new Map(), mute: new Map(), rival: new Map(), hide: new Map() } as Record<Kind, Acts>, off = new Set<string>()
    const did = (kind: Kind, who: string, what: string, at: number) => { const m = acts[kind].get(who) ?? new Map<string, number>(); acts[kind].set(who, m.set(what, at)) }
    const kept: KeptPost[] = [], added: { track: Track; by: string }[] = [], said: (KeptComment & { by: string })[] = [], reports: Report[] = [], graves: State['gone'] = new Map(), goals: KeptGoal[] = [], tried: State['tried'] = new Map()
    const rules = new Map<string, { privacy: Privacy; since: number }>()
    for (const r of recs) {
      if (long()) yield
      const [, by = ME, kind = '', what = ''] = /^(?:by:([^:]+):)?([a-z]+):?(.*)$/.exec(r.id) ?? []
      if ('user' in r) profile = r.user
      else if ('post' in r) { if (!this.lost.has(r.post.id)) kept.push(r.post) }
      else if ('track' in r) added.push({ track: r.track, by: r.by ?? ME })
      else if ('comment' in r) said.push({ ...r.comment, by: r.by ?? ME })
      else if ('gone' in r) graves.set(what, r)
      else if ('report' in r) { if (by === reader) reports.push(r.report) }
      else if ('goal' in r) { if (by === reader) goals.push(r.goal) }
      else if ('privacy' in r) rules.set(by, r)
      else if ('rev' in r) continue
      else if (kind === 'seen') { if (by === reader) seenAt = (r as { at: number }).at }
      else if (kind === 'tried') {
        const cut = what.indexOf(':'), lap = what.slice(cut + 1)
        if (by === reader) tried.set(lap, [...tried.get(lap) ?? [], { ...(r as Mark), n: +what.slice(0, cut) }])
      }
      else if ((KINDS as readonly string[]).includes(kind)) {
        const a = r as Act
        if (a.on === false) off.add(r.id)
        else did(kind as Kind, by, what, a.savedAt ?? a.at ?? 0)
      }
    }
    // Signed out, this browser's own laps and comments stay, under the default name, and its reader is a stranger.
    const owner = profile ?? GUEST, me = reader === ME ? profile : users.find((u) => u.id === reader)!, vid = me?.id ?? ''
    const cut = (a: string, b: string) => has(acts.block, a, b) || has(acts.block, b, a)
    const sees = (by: string, v: Visibility) => by === vid || (!cut(by, vid) && (v === 'public' || (v === 'followers' && has(acts.follow, vid, by))))
    const by = (p: KeptPost) => (typeof p.by === 'object' ? p.by.id : p.by ?? ME)
    // A lap out of a file (WEB-115) is this reader's own copy: theirs alone to see, signed in or not, whatever its author chose for their own.
    const shown = (p: KeptPost) => (p.source ? (p.holder ?? ME) === reader && !cut(by(p), vid) : sees(by(p), p.visibility))
    const heard = (by: string, who: string, rule: Commenters) => by === who || rule === 'everyone' || (rule === 'followers' && has(acts.follow, who, by))
    const byId = new Map(users.map((u) => [u.id, u])), person = (id: string) => byId.get(id) ?? author
    const tracks = [...w.tracks, ...added.map((a) => a.track)]
    // A home track that is known to nobody else is not told (below), so the author is made once and compared by id.
    const hidden = new Set(added.filter((a) => a.by !== vid && !kept.some((p) => p.trackId === a.track.id && shown(p))).map((a) => a.track.id)), trackOf = new Map(tracks.map((t) => [t.id, { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM }]))
    const author = hidden.has(owner.homeTrackId ?? '') ? { ...owner, homeTrackId: null } : owner
    const copies = new Map(kept.filter((p) => p.source).map((p) => [p.id, p]))
    const friends = [...new Map([...copies.values()].flatMap((p) => ((p.holder ?? ME) === reader && typeof p.by === 'object' ? [[p.by.id, p.by] as const] : []))).values()]
    // Whom a text names, to this reader: nobody whom a block keeps from them.
    const told = (m: Named[] = []): { mentions?: Mention[] } => {
      const mentions = m.filter((n) => !cut(n.id, vid)).map(({ handle, id }): Mention => { const u = person(id); return { handle, user: { id: u.id, handle: u.handle, name: u.name } } })
      return mentions.length ? { mentions } : {}
    }
    const shared: LapPost[] = []
    for (const { trackId, media, by, open: __, holder: ___, first: ____, tags: _____, mentions, trace: ______, ...p } of kept) {
      if (long()) yield
      const track = trackOf.get(trackId)
      if (track) shared.push({ ...p, author: typeof by === 'object' ? by : person(by ?? ME), track, likeCount: 0, commentCount: 0, likedByMe: false, ...told(mentions), ...(media ? { media: { state: media.state, posterUrl: null, video: null } } : {}) } as Omit<LapPost, 'trace'> as LapPost)
    }
    yield
    // The sample drivers react to what this browser's profile shared, while they could see it.
    const opened = new Map(kept.flatMap((p): [string, Open][] => { const o = p.open ?? (p.visibility === 'public' ? [p.createdAt] as Open : null); return o && !p.by && !p.source ? [[p.id, o]] : [] }))
    const first = new Map(kept.map((p) => [p.id, p.first]))
    const done = yield* trickle(shared.filter((p) => opened.has(p.id)).map((p) => ({ ...p, createdAt: opened.get(p.id)![0], vehicleClass: first.get(p.id) ?? p.vehicleClass })), w.posts, users, sampleNow(), new Map([...opened].flatMap(([id, [, to]]) => (to === undefined ? [] : [[id, to]]))), said.filter((c) => c.by === ME), this.later ?? undefined, this.answers)
    yield
    for (const f of done.follows) if (!off.has(`by:${f.user.id}:follow:${ME}`) && !cut(f.user.id, ME)) did('follow', f.user.id, ME, f.at)
    for (const l of done.likes) if (!off.has(`by:${l.user.id}:like:${l.postId}`)) did('like', l.user.id, l.postId, l.at)
    const rule = rules.get(ME)
    yield

    const all = [...shared, ...done.laps, ...later, ...w.posts], whose = new Map(all.map((p) => [p.id, p.author.id]))
    const gone = (who: string, postId: string) => cut(who, vid) || cut(who, whose.get(postId) ?? '')
    const voices = [...w.comments, ...said.map(({ by, mentions, ...c }): Comment => ({ ...c, author: person(by), ...told(mentions) })),
      ...done.comments.filter((c) => !rule || c.createdAt <= rule.since || heard(ME, c.author.id, rule.privacy.comments))]
      .filter((c) => !gone(c.author.id, c.postId)), heardOf = voices.filter((c) => !graves.has(c.id)).map((c) => (c.author === author ? c : { ...c, sample: true }))
    yield
    // An answer is there while what it answers is (WEB-117), to this reader.
    const tops = new Set(heardOf.map((c) => c.id)), there = (c: Comment) => !c.replyTo || tops.has(c.replyTo), comments = heardOf.filter(there)
    if (acts.cheer.size) for (const c of comments) {
      let n = 0
      for (const [who, what] of acts.cheer) if (what.has(c.id) && !cut(who, c.author.id) && !gone(who, c.postId)) n++
      if (n) c.likeCount = n
      if (has(acts.cheer, vid, c.id)) c.likedByMe = true
    }
    const isMe = (m: Named[] | undefined, postId: string, commentId?: string) => (m ?? []).filter((n) => vid && n.id === vid).map(({ at }): NamedIn => ({ postId, commentId, at }))
    const named = [...kept.flatMap((p) => isMe(p.mentions, p.id)), ...said.flatMap((c) => isMe(c.mentions, c.postId, c.id))]
    // What was deleted can be taken back for a minute; then its words go from the store too, at the next look into it.
    // So does an answer to what an invented driver said, of which the store has no words (WEB-132).
    const late = (id = '') => now - (graves.get(id)?.at ?? now) > UNDO_S * 1000, over = said.filter((c) => late(c.id) || late(c.replyTo)).map((c) => c.id)
    yield
    const talk = new Map<string, number>(), liked = new Map<string, number>(), likes: Liked[] = []
    for (const c of comments) talk.set(c.postId, (talk.get(c.postId) ?? 0) + 1)
    for (const [who, what] of acts.like) for (const [postId, at] of what) if (!gone(who, postId)) {
      if (long()) yield
      liked.set(postId, (liked.get(postId) ?? 0) + 1)
      likes.push({ postId, user: person(who), at })
    }
    const follows: Followed[] = [], followers = new Map(w.followers)
    for (const [who, whom] of acts.follow) for (const [u, at] of whom) {
      followers.set(u, (followers.get(u) ?? 0) + 1)
      if (u === vid) follows.push({ user: person(who), at })
    }
    const aims = new Map(me ? goals.flatMap((g) => (g.lap ? [[g.lap + g.vehicleClass, g.id] as const] : [])) : [])
    const full: LapPost[] = []
    for (const { setup, ...p } of all) {
      if (long()) yield
      const who = p.author.id, to = rules.get(who)?.privacy.comments ?? 'everyone', goal = aims.size ? aims.get(p.id + p.vehicleClass) : undefined
      full.push({ ...p, ...(setup ? who === vid && !p.source ? { setup } : shownSetup(setup, !!p.source || sees(who, setup.weightFor ?? 'private')) : {}), ...(who === vid && !p.source ? { mine: true } : {}), ...(this.filmed.has(p.id) ? { media: LISTED } : {}), likedByMe: has(acts.like, vid, p.id), savedByMe: has(acts.saved, vid, p.id), ...(goal ? { goal } : {}),
        ...(!vid || heard(who, vid, to) ? {} : { commentsFor: to as Exclude<Commenters, 'everyone'> }),
        likeCount: p.likeCount + (liked.get(p.id) ?? 0), commentCount: talk.get(p.id) ?? 0 })
    }
    yield
    full.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
    yield
    const posts = full.filter((p) => { const c = copies.get(p.id); return c ? shown(c) : sees(p.author.id, p.visibility) })
    const { honours, book } = honoursOf(posts), who = new Map<string, Set<string>>(), at = (p: LapPost): string => `${p.track.id}|${p.vehicleClass}`
    for (const p of posts) if (ranked(p)) who.set(at(p), (who.get(at(p)) ?? new Set<string>()).add(p.author.id))
    yield
    for (const p of posts) {
      if (long()) yield
      this.known.set(p.id, p)
      if (honours.has(p.id)) p.honour = honours.get(p.id)!
      // A lap that ranks nowhere is told how far behind it is, and nothing once it is not: the record is not its.
      const held = book.get(`${p.track.id}|${p.vehicleClass}`)?.[0], off = held && (ms(p.lapTimeS) - ms(held.lap.lapTimeS)) / 1000
      if (off !== undefined && (off > 0 || ranked(p))) p.toRecordS = off
      if (p.toRecordS === 0 && who.get(at(p))?.size === 1) p.alone = true
    }
    const s: State = { me: me && reader === ME ? author : me, friends, people: [author, ...friends, ...users], tracks: tracks.filter((t) => !hidden.has(t.id)), added: new Set(added.filter((a) => a.by === vid).map((a) => a.track.id)), posts,
      own: full.filter((p) => p.author.id === reader && !p.source), comments, gone: graves, buried: new Set(voices.filter((c) => graves.has(c.id) && there(c)).map((c) => c.id)), named, acts, followers, likes, follows, privacy: rules.get(reader)?.privacy ?? DEFAULTS, reports, goals: me ? goals : [], tried: me ? tried : new Map(), seenAt, recs, rev,
      until: Math.min(done.next, this.later?.next ?? (this.count === POSTS ? this.clock!.from + FIRST : Infinity), ...[...graves.values()].map((g) => g.at + UNDO_S * 1000 + 1).filter((at) => at > now)) }
    if (over.length) void inOut().then((m) => m.expire(this, s, over)).catch(() => {})
    return s
  }

  /** The video of each of these laps as it is now. */
  private async mediaOf(laps: { id: string; media: KeptMedia }[]): Promise<Map<string, LapMedia>> {
    // A clip is being made in this page, or in another (which then holds its lock); otherwise the page
    // that was making it is gone.
    const held = laps.some((p) => p.media.state === 'preparing' && !isMaking(p.id))
      ? new Set((await navigator.locks?.query().catch(() => null))?.held?.map((l) => l.name)) : null
    return new Map(await Promise.all(laps.map(async ({ id, media }): Promise<[string, LapMedia]> => {
      const { state, line, poster, video } = media
      const posterUrl = poster ? await this.url(id, 'jpg') : null
      const failed = (why?: string): LapMedia => ({ state: 'failed', line: why, posterUrl, video: null })
      if (state === 'failed') return [id, failed(line)]
      if (state === 'still') return [id, { state, posterUrl, video: null }]
      if (state === 'preparing') return [id, isMaking(id) || held?.has(LOCK + id) ? { state, posterUrl, video: null } : failed(STOPPED)]
      const url = await this.url(id, 'mp4')
      return [id, url && video ? { state, posterUrl, video: { ...video, url } } : failed("The video isn't in this browser's storage any more.")]
    })))
  }
  private keptMedia(id: string): KeptMedia | undefined {
    const r = this.had?.recs.get(`post:${id}`)
    return r && 'post' in r ? r.post.media : undefined
  }
  /** Whether each lap's video can be played at all, where that decides which laps are answered: a file may have gone. */
  private async checkFilms(s: State): Promise<void> {
    const with_ = s.posts.flatMap((p) => { const media = p.media && this.keptMedia(p.id); return media ? [{ id: p.id, media, p }] : [] }), now = await this.mediaOf(with_)
    for (const { id, p } of with_) p.media = now.get(id)!
  }

  private readonly traces = new Map<string, LapTrace>()
  /** Those without one, until their record is written again: a backup may bring it back. */
  private readonly lost = new Set<string>()
  private async tracesOf(ids: string[]): Promise<Map<string, LapTrace>> {
    const out = new Map<string, LapTrace>()
    for (const id of ids) { const t = this.traces.get(id); if (t) out.set(id, t) }
    const apart = async () => {
      const ask = ids.filter((id) => !out.has(id))
      ;(await gets<{ trace: LapTrace }>('social', ask.map((id) => `~trace:${id}`))).forEach((r, i) => { if (r) out.set(ask[i]!, r.trace) })
    }
    await apart()
    // In the lap's own record, as an older build kept it; or put apart (inOut.ts) between the two looks.
    const older = ids.filter((id) => !out.has(id))
    ;(await gets<{ post: KeptPost }>('social', older.map((id) => `post:${id}`))).forEach((r, i) => { if (r?.post.trace) out.set(older[i]!, r.post.trace) })
    if (out.size < ids.length) await apart()
    // Still there and without one, seen in one moment: a damaged lap is left out from now on, and no list fails with it (WEB-165).
    for (const id of ids) {
      if (out.has(id)) continue
      const [r, t] = await gets<{ post?: KeptPost }>('social', [`post:${id}`, `~trace:${id}`])
      if (!r || r.post!.trace || t) continue
      console.warn(`[social] lap ${id} has lost its trace: left out`)
      this.lost.add(id)
      this.made = null
    }
    for (const [id, t] of out) { this.traces.delete(id); this.traces.set(id, t) }
    for (const id of this.traces.keys()) { if (this.traces.size <= TRACES) break; this.traces.delete(id) }
    return out
  }
  /** An answer on its way out (WEB-148): each lap in it a copy, for a page may change its own, with the trace that is not read with the
   *  rest and its video as it is now. One that is deleted this very moment has no trace: the question is asked again. */
  async dress<T>(answer: T): Promise<T> {
    const each = (v: unknown, f: (p: LapPost) => LapPost): unknown => {
      if (!v || typeof v !== 'object' || (Array.isArray(v) && typeof v[0] === 'number')) return v
      if (Array.isArray(v)) return v.map((x) => each(x, f))
      if ('sectorsS' in v && 'likeCount' in v) return f(v as LapPost)
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, each(x, f)]))
    }
    const kept = new Set<string>()
    each(answer, (p) => { if (!p.trace) kept.add(p.id); return p })
    const [traces, media] = await Promise.all([this.tracesOf([...kept]), this.mediaOf([...kept].flatMap((id) => { const m = this.keptMedia(id); return m ? [{ id, media: m }] : [] }))])
    for (const id of kept) if (!traces.has(id)) throw new Stale()
    return each(answer, (p) => (p.trace ? { ...p } : { ...p, trace: traces.get(p.id)!, ...(media.has(p.id) ? { media: media.get(p.id)! } : {}) })) as T
  }

  private async url(id: string, ext: 'jpg' | 'mp4'): Promise<string | null> {
    const kept = this.urls.get(id) ?? {}
    if (!kept[ext]) {
      const f = await clipFile(id, ext).then((h) => h.getFile()).catch(() => null)
      if (!f?.size) return null
      const now = this.urls.get(id) ?? {}
      // Asked twice at once: the first answer stands, or a player's address would change under it.
      this.urls.set(id, Object.assign(now, { [ext]: now[ext] ?? URL.createObjectURL(f) }))
    }
    return this.urls.get(id)![ext]!
  }
  forget(id: string, ext: 'jpg' | 'mp4'): void {
    const u = this.urls.get(id)
    const url = u?.[ext]
    // A <video> that still shows it lets go first: WebKit went on asking for the rest of a file that was gone (WEB-133).
    if (url) for (const v of document.querySelectorAll('video')) if (v.src === url) { v.removeAttribute('src'); v.load() }
    if (url) URL.revokeObjectURL(url)
    if (u) delete u[ext]
  }

  /** All of `ops` or none. `s`: the look they were decided from (WEB-134); they are kept only while it still stands, whatever another tab did. */
  private async commit(ops: Op[], s?: State): Promise<void> {
    if (ops.length) await this.commitAll(['social'], [], () => ops.map((o) => ({ store: 'social', ...o })), s)
  }
  /** The same over other stores too, decided from what `reads` finds in the very transaction: a backup's restore (WEB-157). */
  async commitAll(stores: StoreName[], reads: Parameters<typeof change>[1], decide: (...found: any[]) => Write[], s?: State): Promise<void> {
    let ops: Op[] = []
    await change(stores, [['social', 'rev'], ...reads], (now: Rev | undefined, ...found) => {
      if (s && now?.rev !== s.rev) throw new Stale()
      const all = decide(...found)
      ops = all.filter((o) => o.store === 'social') as Op[]
      const ids = ops.map((o) => (o.put ?? o.add)?.id ?? o.del ?? o.edit![0])
      // Too many to be read one by one: whoever looks next reads everything.
      const log: Rev['log'] = ids.length > LOG_IDS ? [] : [...now?.log ?? [], [now?.rev ?? '', ids] satisfies [string, string[]]].slice(-LOG)
      return [...all, { store: 'social', put: { id: 'rev', rev: crypto.randomUUID(), log } }]
    })
    this.took(ops.flatMap(({ put, del }) => {
      const id = del ?? put?.id ?? '', kind = TAKES.exec(id)?.[2], off = !put || (put as Act).on === false
      return kind && (kind === 'profile' || off === (kind === 'follow' || kind === 'post')) ? id : []
    }))
  }
  /** These records took laps from somebody: what is kept of them for this reader goes, before the next frame. */
  private took(ids: string[], here = true): void {
    if (!ids.length) return
    if (here) tabs?.postMessage(ids)
    const me = this.reader, all = ids.flatMap((id) => { const m = TAKES.exec(id); return m ? [m] : [] })   // a newer tab may know a kind this one does not
    // Another tab deleted its files; the same lap taken in again there has the same id and others (WEB-144).
    if (!here) for (const [, , kind, what] of all) if (kind === 'post') { this.forget(what!, 'jpg'); this.forget(what!, 'mp4') }
    const gone: Gone = ({ id }, from) => all.some(([, by = ME, kind, what]) => {
      if (kind === 'post') return id === what || id === `s-${what}`
      const p = this.known.get(id), a = p?.author.id
      if (!p) return false
      // Home starts over; elsewhere a stranger still sees what is public, and this browser's holder what came in a file.
      if (kind === 'profile') return me === ME && (!!from || (p.visibility !== 'public' && !p.source))
      if (kind === 'shut') return p.id === what && a !== me
      if (by !== me) return kind === 'block' && what === me && a === by
      return a === what && (kind === 'block' || (kind === 'mute' ? !!from : from === 'following' || p.visibility === 'followers'))
    })
    this.toldOf.push(gone)
    tellGone(gone, here)
  }
  async keep(ops: Op[], s?: State): Promise<void> {
    await this.commit(ops, s).catch((e) => this.notKept(e))
  }
  notKept(e: unknown): never {
    if (e instanceof Stale) throw e
    if (isOld()) throw new SocialError('unavailable', OLD)
    console.warn('[social] not saved:', e)
    throw new SocialError('unavailable', "This browser wouldn't save that — its storage is full or switched off.")
  }

  /** The id of a record of the reader's own. */
  mine(kind: string, what = ''): string {
    return `${this.reader === ME ? '' : `by:${this.reader}:`}${kind}${what && `:${what}`}`
  }
  /** Sets, or takes back, what `who` did. */
  act(who: string, kind: Kind, what: string, on: boolean): { put?: Rec; del?: string } {
    const id = `${who === ME ? '' : `by:${who}:`}${kind}:${what}`, at = Date.now()
    if (on) return { put: kind === 'saved' ? { id, savedAt: at } : { id, at } }
    return who === ME ? { del: id } : { put: { id, on: false } }
  }

  /** `or`: what may be done all the same. */
  async signedIn(or?: (s: State) => boolean): Promise<State & { me: User }> {
    const s = await this.state()
    if (!s.me && !or?.(s)) throw new SocialError('signed-out', 'Set up your local profile first.')
    return s as State & { me: User }
  }

  private page(posts: LapPost[], cursor?: string | null): FeedPage {
    return pageOf(posts, cursor, PAGE)
  }

  find(s: State, id: string): LapPost {
    const p = s.posts.find((q) => q.id === id)
    if (!p) throw new SocialError('not-found', "That lap isn't here any more.")
    return p
  }

  /** Whoever the reader may know of: nobody who blocked them. */
  private userOf(s: State, handle: string): User {
    // Signed out, this browser's own laps stay under the default name (state()), and so does their driver's page.
    const u = s.people.find((v) => v.handle === handle)
    if (!u || (s.me && has(s.acts.block, u.id, s.me.id))) throw new SocialError('not-found', `Nobody here is called @${handle}.`)
    return u
  }

  /** The reader's own lap `id`, seen by them or not (a clip may end after they signed out). */
  ownLap(s: State, id: string, line: string): LapPost {
    const p = s.own.find((q) => q.id === id)
    if (p) return p
    this.find(s, id)
    throw new SocialError('forbidden', line)
  }

  // ---- reads -------------------------------------------------------------------------------------

  async feed(cursor?: string | null, q: FeedQuery = {}): Promise<FeedPage> {
    const s = await this.state()
    // The record a lap is measured by is everyone's, so the scope and the muted come last.
    const me = s.me?.id ?? '', all = q.scope !== 'following', club = await this.inClub(s, q.clubId)
    if (q.video) await this.checkFilms(s)
    const page = this.page(feedOf(s.posts, q).filter((p) => club(p) && (all || !!p.source || has(s.acts.follow, me, p.author.id)) && !has(s.acts.mute, me, p.author.id)), cursor)
    // A sample lap's video that was made before is there to be previewed (WEB-114); a list makes none.
    await Promise.all(page.items.map(async (p) => {
      const url = this.filmed.has(p.id) && !isMaking(p.id) ? await this.url(sampleFile(p.id), 'mp4') : null
      if (url) p.media = this.sampleClip(p, url)
    }))
    this.warm(page.items[0], page.items.slice(1, 3))
    return page
  }

  private async inClub(s: State, id: string | undefined): Promise<(p: LapPost) => boolean> {
    return id === undefined ? () => true : (await groups()).isOf(s, id)
  }

  async search(text: string): Promise<SearchResults> {
    const s = await this.state()
    const find = <T,>(all: T[], words: (x: T) => string[], name: (x: T) => string): T[] =>
      all.map((x) => [x, Math.max(...words(x).map((w) => matches(w, text)))] as const).filter(([, m]) => m)
        .sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]))).map(([x]) => x)
    const people = s.people.filter((u) => s.me ? !has(s.acts.block, s.me.id, u.id) && !has(s.acts.block, u.id, s.me.id) : u.id !== ME)
    return { drivers: find(people, (u) => [u.name, u.handle], (u) => u.name).map((u) => this.profile(s, u)),
      tracks: find(s.tracks, (t) => [t.name, t.country], (t) => t.name).map((t) => this.trackPage(s, t)) }
  }

  private async happened(s: State): Promise<ActivityItem[]> {
    if (!s.me) return []
    const { itemsOf } = await import('./items'), sample = (u: User) => u.id !== ME, items = itemsOf(s.me.id, s.posts, s.comments, s.likes, s.follows, sample, s.named, (id) => has(s.acts.mute, s.me!.id, id)), rivals = this.rivalsOf(s)
    const loud = (all: Iterable<[string, number]>) => new Map([...all].filter(([id]) => !has(s.acts.mute, s.me!.id, id) && !has(s.acts.block, id, s.me!.id))), follows = loud(s.acts.follow.get(s.me.id) ?? [])
    const own = s.goals.length || rivals.size || follows.size ? (await strive()).withOwn(items, s.me, s.posts, s.goals, loud(rivals), sample, follows) : items
    if (!s.own.some(ranked)) return own
    // Corners lost (WEB-217): as noted by community/api/corners.ts, which works them out when the page is idle.
    const [all, lost] = await Promise.all([groups().then((g) => g.withChallenges(s, own)), import('../community/api/corners').then((m) => m.cornersLost()).catch(() => [])])
    return lost.length ? [...all, ...lost].sort((a, b) => b.at - a.at) : all
  }
  async activity(cursor?: string | null): Promise<ActivityPage> {
    const s = await this.state()
    return { ...pageAfter(await this.happened(s), (i) => i.at, cursor, 20), seenAt: s.seenAt }
  }
  async unread(): Promise<number> {
    const s = await this.state()
    const off = quiet()
    return (await this.happened(s)).filter((i) => i.at > s.seenAt && !isLater(i.by?.id) && !isQuiet(i.kind, off)).length
  }
  async seen(at: number): Promise<void> {
    const s = await this.state()
    if (at > s.seenAt) await this.keep([{ put: { id: this.mine('seen'), at } }], s)
  }

  async records(): Promise<LapPost[]> {
    const s = await this.state()
    return s.tracks.map((t) => rankLaps(s.posts.filter((p) => p.track.id === t.id))[0]?.post)
      .filter((p): p is LapPost => !!p).sort((a, b) => a.track.name.localeCompare(b.track.name))
  }

  async recordBook(trackId?: string): Promise<TrackRecords[]> {
    const { posts } = await this.state()
    const [{ lined }, { between }] = await Promise.all([import('../boards/lined'), import('../boards/between')])
    return lined((by) => recordBook(trackId === undefined ? posts : posts.filter((p) => p.track.id === trackId), by), between)
  }

  async tracks(): Promise<Track[]> {
    return [...(await this.state()).tracks].sort((a, b) => a.name.localeCompare(b.name))
  }

  async track(id: string): Promise<TrackPage> {
    const s = await this.state()
    const track = s.tracks.find((t) => t.id === id)
    if (!track) throw new SocialError('not-found', "That track isn't here.")
    return this.trackPage(s, track)
  }

  async trackPages(): Promise<TrackPage[]> {
    const s = await this.state()
    return [...s.tracks].sort((a, b) => a.name.localeCompare(b.name)).map((t) => this.trackPage(s, t))
  }

  private trackPage(s: State, track: Track): TrackPage {
    const posts = s.posts.filter((p) => p.track.id === track.id)
    const driven = new Set(posts.map((p) => p.vehicleClass))
    return { track, record: rankLaps(posts)[0]?.post ?? null, laps: posts.length, drivers: new Set(posts.map((p) => p.author.id)).size, classes: VEHICLE_CLASSES.filter((c) => driven.has(c)), mine: s.added.has(track.id) }
  }

  async trackLaps(id: string, cursor?: string | null): Promise<FeedPage> {
    return this.page((await this.state()).posts.filter((p) => p.track.id === id), cursor)
  }

  async leaderboard(trackId: string, filters: LeaderboardFilters = {}): Promise<LeaderboardEntry[]> {
    const { vehicleClass, conditions, since, clubId } = filters, s = await this.state()
    return rankLaps(feedOf(s.posts, { trackId, conditions, since }).filter(await this.inClub(s, clubId)), vehicleClass)
  }

  // WEB-112. How these are counted is in a chunk of its own (discover.ts): Home, which this one is of, has no use for it.
  async regulars(trackId: string): Promise<Regular[]> {
    const s = await this.state()
    return (await discover()).regularsOf(s.posts.filter((p) => p.track.id === trackId))
  }

  async lapClocks(trackId: string, vehicleClass: VehicleClass): Promise<LapClock[]> {
    const s = await this.state(), laps = s.posts.filter((p) => p.track.id === trackId && p.vehicleClass === vehicleClass && ranked(p)).reverse()
    const t = await (await import('./clocks')).clocksOf(laps.filter((p) => !this.full.has(p.id)), (some) => this.dress(some))
    return laps.map(({ id, author, lapTimeS, createdAt }) => ({ id, author, lapTimeS, createdAt, t: t.get(id) ?? this.sample(id)!.t }))
  }

  async versus(handleA: string, handleB: string): Promise<Versus> {
    const s = await this.state(), a = this.userOf(s, handleA), b = this.userOf(s, handleB)
    if (a.id === b.id) throw new SocialError('invalid', 'Pick two different drivers.')
    return { a: this.profile(s, a), b: this.profile(s, b), tracks: (await discover()).sharedTracks(s.posts, a.id, b.id) }
  }

  async explore(): Promise<Explore> {
    const s = await this.state(), { saves } = this.world!
    return (await discover()).exploreOf({ posts: s.posts, comments: s.comments, now: Date.now(), hides: (id) => has(s.acts.mute, s.me?.id ?? '', id),
      saves: (id) => (saves.get(id) ?? 0) + [...s.acts.saved.values()].filter((m) => m.has(id)).length,
      tracks: s.tracks.map((t) => this.trackPage(s, t)), drivers: s.people.filter((u) => !s.friends.includes(u) && (s.me || u.id !== ME)).map((u) => this.profile(s, u)) })
  }

  private profile(s: State, user: User): UserProfile {
    const laps = s.posts.filter((p) => p.author.id === user.id)
    const tracks = [...new Set(laps.map((p) => p.track.id))]
    const me = s.me?.id ?? '', home = s.tracks.find((t) => t.id === user.homeTrackId), did = (k: Kind) => has(s.acts[k], me, user.id)
    return { user, isMe: user.id === me, homeTrack: home ? { id: home.id, name: home.name } : null, following: did('follow'), followers: s.followers.get(user.id) ?? 0,
      stats: { laps: laps.length, tracks: tracks.length,
        records: laps.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length },
      ...(did('mute') ? { muted: true } : {}), ...(did('block') ? { blocked: true } : {}), ...(did('rival') ? { rival: true } : {}) }
  }

  async user(handle: string): Promise<UserProfile> {
    const s = await this.state()
    return this.profile(s, this.userOf(s, handle))
  }

  async progress(handle: string): Promise<TrackProgress[]> {
    const s = await this.state(), u = this.userOf(s, handle)
    return (await strive()).progressOf(s.posts.filter((p) => p.author.id === u.id))
  }

  /** Whom the reader pinned, and when, the first first. */
  private rivalsOf(s: State): Map<string, number> {
    return new Map([...s.acts.rival.get(s.me?.id ?? '') ?? []].filter(([id]) => s.people.some((u) => u.id === id) && !has(s.acts.block, id, s.me!.id)).sort((a, b) => a[1] - b[1]))
  }
  async rivals(): Promise<Versus[]> {
    const s = await this.state(), ids = [...this.rivalsOf(s).keys()]
    if (!ids.length) return []
    const { sharedTracks } = await discover(), me = s.me!
    return ids.map((id) => ({ a: this.profile(s, me), b: this.profile(s, s.people.find((u) => u.id === id)!), tracks: sharedTracks(s.posts, me.id, id) }))
  }

  private async goalsOf(s: State): Promise<Goal[]> {
    return s.goals.length ? (await strive()).goalsOf(s.goals, s.me!.id, s.posts, s.tracks, (id) => has(s.acts.mute, s.me!.id, id)) : []
  }
  async goals(): Promise<Goal[]> {
    return this.goalsOf(await this.state())
  }

  async learnFrom(postId?: string): Promise<LearnFrom | null> {
    const s = await this.state(), lap = postId === undefined ? undefined : this.find(s, postId), me = s.me?.id
    await this.checkFilms(s)
    return me === undefined ? null : (await standing()).learnFromOf(me, s.posts, s.comments, (id) => has(s.acts.mute, me, id), lap)
  }
  async standing(postId: string): Promise<LapPlace> {
    const s = await this.signedIn(), p = this.ownLap(s, postId, 'Only its author is told where a lap stands.')
    return { ...(await standing()).standingOf(p, s.posts), goals: (await this.goalsOf(s)).filter((g) => g.reached?.id === postId) }
  }

  async userLaps(handle: string, cursor?: string | null, limit = PAGE, only: UserLapsQuery = {}): Promise<FeedPage> {
    const s = await this.state(), u = this.userOf(s, handle)
    if (only.video) await this.checkFilms(s)
    return pageOf(feedOf(s.posts.filter((p) => p.author.id === u.id), only), cursor, Math.min(100, limit))
  }
  async userFront(handle: string): Promise<UserFront> {
    const s = await this.state(), u = this.userOf(s, handle)
    await this.checkFilms(s)
    const all = s.posts.filter((p) => p.author.id === u.id), films = feedOf(all, { video: true }), best = finest(all) ?? null
    const at = (l: readonly LapPost[]) => [...new Map(l.map(({ track: { id, name } }) => [id, { id, name }])).values()]
    return { best, cover: finest(films) ?? best, tracks: at(all), filmed: at(films) }
  }

  async myLaps(trackId: string, only: { ranked?: boolean; limit?: number } = {}): Promise<LapPost[]> {
    const s = await this.state()
    return s.me ? s.posts.filter((p) => p.author.id === s.me!.id && p.track.id === trackId && (!only.ranked || ranked(p))).sort((a, b) => a.lapTimeS - b.lapTimeS).slice(0, only.limit) : []
  }

  async saved(cursor?: string | null): Promise<FeedPage> {
    const s = await this.state(), when = s.acts.saved.get(s.me?.id ?? '')
    const all = when ? s.posts.filter((p) => p.savedByMe).sort((a, b) => when.get(b.id)! - when.get(a.id)! || (a.id < b.id ? 1 : -1)) : []
    return pageAfter(all, (p) => when!.get(p.id)!, cursor, PAGE)
  }

  private lessonOf(s: State, id: string): Lesson {
    const m = (s.tried.get(id) ?? []).sort((a, b) => a.at - b.at)
    return { tried: m.map((t) => t.n).sort((a, b) => a - b), of: m[m.length - 1]?.of ?? 0 }
  }
  async lesson(postId: string): Promise<Lesson> {
    const s = await this.state()
    this.find(s, postId)
    return this.lessonOf(s, postId)
  }
  async lessons(cursor?: string | null): Promise<Page<StudiedLap>> {
    const s = await this.state(), at = (p: LapPost) => Math.max(...s.tried.get(p.id)!.map((m) => m.at))
    const { items, next } = pageAfter(s.posts.filter((p) => s.tried.has(p.id)).sort((a, b) => at(b) - at(a) || (a.id < b.id ? 1 : -1)), at, cursor, PAGE)
    return { items: items.map((post) => ({ post, ...this.lessonOf(s, post.id) })), next }
  }

  async post(id: string): Promise<LapPost> {
    const p = await this.dress(this.find(await this.state(), id))
    return this.filmed.has(id) ? { ...p, media: await this.sampleMedia(p) } : p
  }

  private warmed = false
  /** What draws the sample's videos is made ready once the first laps are on the page (WEB-226). */
  private warm(first: LapPost | undefined, then: LapPost[]): void {
    if (this.warmed || !first || !this.filmed.has(first.id) || !canStream()) return
    this.warmed = true
    setTimeout(() => void import('./sampleClip').then((m) => m.warm(first, this.full.get(first.id)!())).catch((e) => console.warn('[sample]', e)), 600)
    // The next two, quietly: the last asked for is made first.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => { for (const p of then.reverse()) if (this.filmed.has(p.id)) void this.post(p.id).catch(() => {}) }, 2500)
  }

  private sampleClip({ trace }: Pick<LapPost, 'trace'>, url: string): LapMedia {
    return { ...LISTED, video: { url, bytes: 0, width: SAMPLE_W, height: SAMPLE_H, fps: SAMPLE_FPS, durationS: sampleFrames(trace.t[trace.t.length - 1]!) / SAMPLE_FPS, t: trace.t } }
  }

  /** The video of a sample lap: drawn by this browser when its lap is first opened, then kept as any clip is. */
  private async sampleMedia(p: LapPost): Promise<LapMedia> {
    const { id, trace } = p
    if (reels.get(id)?.failed === false && canStream()) return this.sampleClip({ trace }, reelUrl(id))   // the address a player has stays
    const url = isMaking(id) ? null : await this.url(sampleFile(id), 'mp4')
    if (url) return this.sampleClip({ trace }, url)
    const line = this.filmed.get(id)
    if (line) return { state: 'failed', line, posterUrl: null, video: null }
    const { makeSample } = await import('./sampleClip'), stream = canStream()
    if (!stream && isMaking(id)) return { state: 'preparing', posterUrl: null, video: null }
    if (!stream) claim(id)
    const { url: now, made } = makeSample(p, this.full.get(id)!())
    made?.then((gone) => { for (const old of gone) this.forget(old, 'mp4') }, (e) => { console.warn('[sample]', e); this.filmed.set(id, `This sample's video couldn't be made${e instanceof NoFiles ? `: ${e.message}` : ' in this browser'}.`) })
      .finally(() => { if (!stream) { release(id); tell(id) } })
    if (stream) return this.sampleClip({ trace }, now)   // it plays while it is drawn
    return { state: 'preparing', posterUrl: null, video: null }
  }

  async telemetry(postId: string): Promise<LapTelemetry> {
    const p = this.find(await this.state(), postId)
    // A lap shared before WEB-102 has its trace alone.
    return (await this.whole(postId)) ?? (await this.dress(p)).trace
  }
  /** The sample laps asked for last, 40 KB each (WEB-257): Me and Home ask for the same few dozen over and over, and what is compared is known by the object. */
  private readonly samples = new Map<string, LapTelemetry>()
  private sample(id: string): LapTelemetry | undefined {
    const t = this.samples.get(id) ?? this.full.get(id)?.()
    if (!t) return undefined
    this.samples.delete(id)
    this.samples.set(id, t)
    if (this.samples.size > 64) this.samples.delete(this.samples.keys().next().value!)
    return t
  }
  private async whole(id: string): Promise<LapTelemetry | undefined> {
    return this.sample(id) ?? (await get<{ telemetry: LapTelemetry }>('social', `~tele:${id}`).catch(() => undefined))?.telemetry
  }

  async comments(postId: string): Promise<Comment[]> {
    const s = await this.state()
    this.find(s, postId)
    return s.comments.filter((c) => c.postId === postId).sort((a, b) => a.createdAt - b.createdAt).map((c) => ({ ...c }))
  }

  async me(): Promise<User | null> {
    return (await this.state()).me
  }

  async hidden(): Promise<Hidden> {
    const s = await this.state(), of = (k: Kind) => [...s.acts[k].get(s.me?.id ?? '') ?? []].sort((a, b) => b[1] - a[1]).flatMap(([id]) => s.people.find((u) => u.id === id) ?? [])
    return { muted: of('mute'), blocked: of('block') }
  }
  async reports(): Promise<Report[]> {
    const s = await this.state()
    return s.me ? [...s.reports].sort((a, b) => b.at - a.at) : []
  }
  async privacy(): Promise<Privacy> {
    const s = await this.state()
    return s.me ? s.privacy : DEFAULTS
  }

  // ---- writes ------------------------------------------------------------------------------------

  /** Follow, mute and block: each a state between two drivers. */
  private async set(kind: Kind, handle: string, on: boolean, line: string): Promise<UserProfile> {
    const s = await this.signedIn(), u = this.userOf(s, handle), me = s.me.id
    if (u.id === me) throw new SocialError('invalid', line)
    if ((kind === 'follow' || kind === 'rival') && on && has(s.acts.block, me, u.id)) throw new SocialError('forbidden', `You blocked ${u.name}: unblock them first.`)
    if (kind === 'rival' && on && !has(s.acts.rival, me, u.id) && this.rivalsOf(s).size >= RIVALS_MAX) throw new SocialError('invalid', `You have ${RIVALS_MAX} rivals: unpin one first.`)
    // Said again, it stays as it was, with its time.
    if (on !== has(s.acts[kind], me, u.id)) await this.keep([this.act(me, kind, u.id, on), ...(kind === 'block' && on ? (['follow', 'rival'] as const).flatMap((k) => [this.act(me, k, u.id, false), this.act(u.id, k, me, false)]) : [])], s)
    return this.profile(await this.state(), u)
  }
  follow(handle: string, on = true): Promise<UserProfile> {
    return this.set('follow', handle, on, "You can't follow yourself.")
  }
  mute(handle: string, on = true): Promise<UserProfile> {
    return this.set('mute', handle, on, "You can't mute yourself.")
  }
  block(handle: string, on = true): Promise<UserProfile> {
    return this.set('block', handle, on, "You can't block yourself.")
  }

  rival(handle: string, on = true): Promise<UserProfile> {
    return this.set('rival', handle, on, "You can't be your own rival.")
  }

  async setGoal(d: GoalDraft): Promise<Goal> {
    const s = await this.signedIn(), lap = 'postId' in d ? this.find(s, d.postId) : null
    const { trackId, vehicleClass, timeS } = 'postId' in d ? { trackId: lap!.track.id, vehicleClass: lap!.vehicleClass, timeS: lap!.lapTimeS } : d
    if (!s.tracks.some((t) => t.id === trackId)) throw new SocialError('not-found', "That track isn't here.")
    const targetS = ms(timeS) / 1000
    if (!(targetS > 0) || !Number.isFinite(targetS) || !VEHICLE_CLASSES.includes(vehicleClass)) throw new SocialError('invalid', 'Give a lap time to beat, as 47.2 or 1:02.5.')
    // Its id says what it is about, so the same one asked for twice, or at once, is one.
    const id = lap ? `lap-${lap.id}-${vehicleClass}` : `time-${trackId}-${vehicleClass}-${ms(targetS)}`
    if (!s.goals.some((g) => g.id === id)) {
      const best = s.posts.filter((p) => p.author.id === s.me.id && driven(p) && p.track.id === trackId && p.vehicleClass === vehicleClass).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
      if (best && best.lapTimeS < targetS) throw new SocialError('invalid', `Your best ${vehicleClass} lap there, ${best.lapTimeS.toFixed(3)} s, is quicker already.`)
      const goal: KeptGoal = { id, trackId, vehicleClass, targetS, setAt: Date.now(), ...(lap ? { lap: lap.id } : {}) }
      await this.keep([{ put: { id: this.mine('goal', id), goal } }], s)
    }
    const made = (await this.goals()).find((g) => g.id === id)
    if (!made) throw new SocialError('not-found', "That goal isn't here any more.")
    return made
  }
  async dropGoal(id: string): Promise<void> {
    await this.signedIn()
    await this.keep([{ del: this.mine('goal', id) }])
  }

  // WEB-126. All of it is in groups.ts, with this store's own reading and writing (so what it uses is not private).
  async clubs(): Promise<Club[]> { return (await groups()).clubs(this) }
  async club(id: string): Promise<ClubPage> { return (await groups()).club(this, id) }
  async makeClub(d: ClubDraft): Promise<Club> { return (await groups()).makeClub(this, d) }
  async joinClub(id: string, on = true): Promise<Club | null> { return (await groups()).joinClub(this, id, on) }
  async editClub(id: string, d: ClubEdit): Promise<Club> { return (await groups()).editClub(this, id, d) }
  async closeClub(id: string): Promise<void> { return (await groups()).closeClub(this, id) }
  async editChallenge(id: string, d: ChallengeEdit): Promise<ChallengePage> { return (await groups()).editChallenge(this, id, d) }
  async closeChallenge(id: string): Promise<ChallengePage> { return (await groups()).closeChallenge(this, id) }
  async hideGroup(kind: 'club' | 'challenge', id: string, on = true): Promise<void> { return (await groups()).hideGroup(this, kind, id, on) }
  async hiddenGroups(): Promise<HiddenGroups> { return (await groups()).hiddenGroups(this) }
  async challenges(clubId?: string): Promise<Challenge[]> { return (await groups()).challenges(this, clubId) }
  async challenge(id: string): Promise<ChallengePage> { return (await groups()).challenge(this, id) }
  async makeChallenge(d: ChallengeDraft): Promise<ChallengePage> { return (await groups()).makeChallenge(this, d) }
  async dropChallenge(id: string): Promise<void> { return (await groups()).dropChallenge(this, id) }
  async challengesOf(postId: string): Promise<LapStanding[]> { return (await groups()).challengesOf(this, postId) }

  async report(kind: ReportKind, id: string, reason: ReportReason, why?: string): Promise<Report> {
    const s = await this.signedIn()
    if (!REPORT_REASONS.includes(reason)) throw new SocialError('invalid', 'Pick a reason from the list.')
    const words = why ? (await import('./outside')).plainText(why) : '', note = words ? { note: words } : {}
    if (words.length > NOTE_MAX) throw new SocialError('invalid', NOTE_LONG)
    if (kind === 'club' || kind === 'challenge') {
      const report: Report = { id: `${kind}:${id}`, kind, reason, at: Date.now(), ...note, ...(await groups()).reported(s, kind, id) }
      await this.keep([{ put: { id: this.mine('report', report.id), report } }], s)
      return report
    }
    // Of the sample's messages, stories and comparisons a browser by itself keeps no report: there it is about whoever made them (Moderate.tsx).
    if (kind !== 'driver' && kind !== 'lap' && kind !== 'comment') throw new SocialError('invalid', 'That cannot be reported.')
    const said = kind === 'comment' ? s.comments.find((c) => c.id === id && s.posts.some((p) => p.id === c.postId)) : null
    if (kind === 'comment' && !said) throw new SocialError('not-found', "That comment isn't here any more.")
    const lap = kind === 'driver' ? null : this.find(s, said?.postId ?? id), who = said?.author ?? lap?.author ?? this.userOf(s, id)
    if (who.id === s.me.id) throw new SocialError('invalid', "You can't report yourself.")
    const report: Report = { id: `${kind}:${kind === 'driver' ? who.id : id}`, kind, reason, at: Date.now(), who, ...note,
      ...(lap ? { lap: { id: lap.id, trackName: lap.track.name, lapTimeS: lap.lapTimeS } } : {}), ...(said ? { text: said.text } : {}) }
    await this.keep([{ put: { id: this.mine('report', report.id), report } }], s)
    return report
  }
  async unreport(id: string): Promise<void> {
    await this.signedIn()
    await this.keep([{ del: this.mine('report', id) }])
  }

  async setPrivacy(d: Partial<Privacy>): Promise<Privacy> {
    const s = await this.signedIn(), compare = d.compare ?? s.privacy.compare, messages = d.messages ?? s.privacy.messages
    const privacy: Privacy = { visibility: d.visibility ?? s.privacy.visibility, comments: d.comments ?? s.privacy.comments, ...(compare ? { compare } : {}), ...(messages ? { messages } : {}) }
    if (!VISIBILITIES.includes(privacy.visibility) || !COMMENTERS.includes(privacy.comments) || (compare && !COMMENTERS.includes(compare)) || (messages && !MESSAGERS.includes(messages))) throw new SocialError('invalid', "That can't be chosen here.")
    const was = s.recs.find((r) => r.id === this.mine('privacy')) as { since: number } | undefined
    // Since when the rule about comments holds: what was said before stays.
    await this.keep([{ put: { id: this.mine('privacy'), privacy, since: was && privacy.comments === s.privacy.comments ? was.since : Date.now() } }], s)
    return privacy
  }

  async like(postId: string, on = true): Promise<Pick<LapPost, 'likedByMe' | 'likeCount'>> {
    const s = await this.signedIn(), p = this.find(s, postId)
    if (on !== p.likedByMe) await this.keep([this.act(s.me.id, 'like', postId, on)], s)
    return { likedByMe: on, likeCount: p.likeCount + (on ? 1 : 0) - (p.likedByMe ? 1 : 0) }
  }

  async save(postId: string, on = true): Promise<Pick<LapPost, 'savedByMe'>> {
    const s = await this.signedIn(), p = this.find(s, postId)
    // Said again, it keeps its place on the shelf.
    if (on !== p.savedByMe) await this.keep([this.act(s.me.id, 'saved', postId, on)], s)
    return { savedByMe: on }
  }

  async tryCorner(postId: string, corner: number, of: number, on = true): Promise<Lesson> {
    const s = await this.signedIn(), id = this.mine('tried', `${corner}:${postId}`)
    this.find(s, postId)
    if (!Number.isInteger(corner) || !Number.isInteger(of) || corner < 1 || corner > of || of > CORNERS_MAX) throw new SocialError('invalid', "That corner isn't on this lap.")
    // Said again, it stays as it was, with its time.
    if (on !== !!s.tried.get(postId)?.some((m) => m.n === corner)) await this.keep([on ? { put: { id, at: Date.now(), of } } : { del: id }], s)
    return this.lessonOf(await this.state(), postId)
  }

  /** Keeps what a request made, once (WEB-111): the ids of what is answered. The key's record is added in the same
   *  transaction, so of two at once with one key the second undoes itself, and is answered with the first's. */
  async once(key: string | undefined, of: string, ops: { put?: Rec }[], s: State): Promise<string> {
    const id = key === undefined ? '' : this.mine('key', key)
    const made = () => (id ? get<{ of: string }>('social', id).then((r) => r?.of, () => undefined) : undefined)
    const was = await made()
    if (was) return was
    try {
      await this.commit([...(id ? [{ add: { id, key: key!, of } satisfies Rec }] : []), ...ops], s)
      return of
    } catch (e) {
      return (await made()) ?? this.notKept(e)
    }
  }
  checked(key: string | undefined): void {
    if (key !== undefined && !KEY_RE.test(key)) throw new SocialError('invalid', "That request can't be told from another.")
  }

  /** The comment `id`, on a lap the reader may see. */
  private said(s: State, id: string): Comment {
    const c = s.comments.find((x) => x.id === id)
    if (!c || !s.posts.some((p) => p.id === c.postId)) throw new SocialError('not-found', "That comment isn't here any more.")
    return c
  }

  async comment(postId: string, text: string, atM?: number, key?: string, replyTo?: string): Promise<Comment> {
    const s = await this.signedIn(), p = this.find(s, postId), by = this.reader, W = await words()
    this.checked(key)
    const said = W.checked(text), top = replyTo === undefined ? null : this.said(s, replyTo)
    if (top && (top.postId !== postId || atM !== undefined)) throw new SocialError('invalid', 'A reply is on the lap of what it answers, and about nothing else.')
    if (atM !== undefined && !(atM >= 0 && atM <= (await this.dress(p)).trace.lengthM)) throw new SocialError('invalid', "That place isn't on this lap.")
    const c: KeptComment = { id: crypto.randomUUID(), postId, text: said, createdAt: Date.now(), ...(atM === undefined ? {} : { atM: Math.round(atM * 10) / 10 }), ...(top ? { replyTo: top.replyTo ?? top.id } : {}), ...W.names(s, said) }
    // Asked again after the author closed the comments, it is still answered with what it made.
    if (!(key && s.recs.some((r) => r.id === this.mine('key', key)))) W.mayComment(p)
    const id = await this.once(key, c.id, [{ put: { id: `comment:${c.id}`, comment: c, ...(by === ME ? {} : { by }) } }], s)
    return this.said(await this.state(), id)
  }
  async editComment(id: string, text: string, was?: string): Promise<Comment> {
    const s = await this.signedIn(), c = this.said(s, id)
    await this.keep((await words()).editComment(s, c, this.find(s, c.postId), text, was), s)
    return this.said(await this.state(), id)
  }
  async deleteComment(id: string): Promise<void> {
    const s = await this.signedIn(), c = this.said(s, id)
    await this.keep((await words()).deleteComment(s, c, this.find(s, c.postId)), s)
  }
  async restoreComment(id: string): Promise<Comment> {
    const s = await this.signedIn()
    // Asked again: it is back already (SRV-87).
    if (!s.gone.has(id)) { const c = this.said(s, id); if (c.author.id === s.me.id || this.find(s, c.postId).author.id === s.me.id) return c }
    await this.keep((await words()).restoreComment(s, id), s)
    return this.said(await this.state(), id)
  }
  async likeComment(id: string, on = true): Promise<Pick<Comment, 'likedByMe' | 'likeCount'>> {
    const s = await this.signedIn(), c = this.said(s, id)
    if (on !== !!c.likedByMe) await this.keep([this.act(s.me.id, 'cheer', id, on)], s)
    return { likedByMe: on, likeCount: (c.likeCount ?? 0) + (on ? 1 : 0) - (c.likedByMe ? 1 : 0) }
  }
  async mentionable(text: string): Promise<User[]> {
    const s = await this.state()
    return s.me ? (await words()).mentionable(s as State & { me: User }, text) : []
  }

  // WEB-162: a name typed is cleaned as one out of a file is (plainText): a name of nothing but signs nobody sees is none.
  async renameTrack(id: string, to: string): Promise<Track> {
    const { typed } = await words(), s = await this.signedIn(), track = s.tracks.find((t) => t.id === id), name = typed(to, TRACK_NAME_MAX)
    if (!track) throw new SocialError('not-found', "That track isn't here.")
    if (!s.added.has(id)) throw new SocialError('forbidden', 'Only a track you added can be renamed.')
    if (!name) throw new SocialError('invalid', 'Give the track a name.')
    if (s.tracks.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) throw new SocialError('taken', `There is a track called ${name} already.`)
    const now = { ...track, name }
    await this.keep([{ edit: [`track:${id}`, (r: { id: string; track: Track }) => ({ ...r, track: now })] }], s)
    return now
  }

  async share(d: ShareDraft): Promise<LapPost> {
    const { names, typed, changed } = await words(), s = await this.signedIn(), whole = d.telemetry, by = this.reader === ME ? {} : { by: this.reader }
    this.checked(d.key)
    if (!(d.lapTimeS > 0) || !traceHolds(d.trace, d.lapTimeS) || (whole && !traceHolds(whole, d.lapTimeS, true)) ||
      !VEHICLE_CLASSES.includes(d.vehicleClass) || !CONDITIONS.includes(d.conditions) || !VISIBILITIES.includes(d.visibility)) {
      throw new SocialError('invalid', "This lap has no telemetry that can be shared.")
    }
    const session = d.session && sessionOf(d.session, d.lapTimeS)
    if (session === null) throw new SocialError('invalid', 'This session has no laps that can be shared.')
    const setup = d.setup === undefined ? undefined : changed(undefined, d.setup, true), ops: { put: Rec }[] = []
    let track: Track | undefined
    if ('id' in d.track) {
      const { id } = d.track
      track = s.tracks.find((t) => t.id === id)
      if (!track) throw new SocialError('not-found', "That track isn't here.")
    } else {
      const name = typed(d.track.name, TRACK_NAME_MAX)
      if (!name) throw new SocialError('invalid', 'Give the new track a name.')
      // The same name again is the same track.
      track = s.tracks.find((t) => t.name.toLowerCase() === name.toLowerCase())
      if (!track) {
        track = { id: `u-${crypto.randomUUID()}`, name, country: '', lengthM: Math.round(d.trace.lengthM),
          outline: d.trace.x.slice(0, -1).map((x, i) => [x, d.trace.y[i]!]) }
        ops.push({ put: { id: `track:${track.id}`, track, ...by } })
      }
    }
    const caption = typed(d.caption, CAPTION_MAX)
    const post: KeptPost = { id: `u-${crypto.randomUUID()}`, trackId: track.id, lapTimeS: ms(d.lapTimeS) / 1000, createdAt: Date.now(), ...by,
      vehicleClass: d.vehicleClass, conditions: d.conditions, ...(setup ? { setup } : {}), caption, visibility: d.visibility,
      sectorsS: sectorsOf(d.trace), ...asked(d.trace), ...names(s, caption), ...(session ? { session } : {}), ...(d.demo ? { demo: true as const } : {}), ...(d.video ? { media: { state: 'preparing' as const } } : {}) }
    ops.push({ put: { id: `post:${post.id}`, post } }, { put: { id: `~trace:${post.id}`, trace: d.trace } })
    if (whole) ops.push({ put: { id: `~tele:${post.id}`, telemetry: whole } })
    if (d.video) claim(post.id)     // this page's to make, from before the post can be read
    const id = await this.once(d.key, post.id, ops, s).catch((e) => { release(post.id); throw e })
    if (id !== post.id) release(post.id)
    return this.find(await this.state(), id)
  }

  async setMedia(postId: string, u: MediaUpdate): Promise<LapPost> { return (await import('./setMedia')).setMedia(this, postId, u) }

  async exportPost(postId: string, withWeight = false): Promise<{ lap: SharedLap } & LapFiles> {
    const s = await this.signedIn(), p = await this.dress(this.ownLap(s, postId, 'Only its author can save a lap as a file.')), track = s.tracks.find((t) => t.id === p.track.id)!
    const { telemetry } = (await get<{ telemetry: LapTelemetry }>('social', `~tele:${postId}`).catch(() => undefined)) ?? {}
    const file = (ext: 'jpg' | 'mp4') => clipFile(postId, ext).then((h) => h.getFile()).catch(() => undefined), video = p.media?.video
    const clip = video ? await file('mp4') : undefined, poster = clip && p.media?.posterUrl ? await file('jpg') : undefined
    const [{ checkLap }, { unweighed }] = await Promise.all([import('./lapFile'), import('./setup')])
    // Named one by one there: a field the contract does not know stays here.
    return { lap: checkLap({ ...p, setup: withWeight ? p.setup : unweighed(p.setup), track, telemetry, sharedAt: p.createdAt, clip: clip && video }, "This lap can't go in a file"), ...(clip ? { clip } : {}), ...(poster ? { poster } : {}) }
  }

  async importPost(lap: SharedLap, files?: LapFiles): Promise<{ post: LapPost; added: boolean }> { return (await inOut()).importPost(this, lap, files) }

  async editPost(postId: string, d: PostEdit): Promise<LapPost> {
    const s = await this.signedIn()
    this.ownLap(s, postId, 'Only its author can change a lap.')
    await this.keep((await words()).editPost(s, postId, d), s)
    return this.ownLap(await this.state(), postId, '')
  }

  async weighed(): Promise<number> { const s = await this.state(); return s.me ? (await words()).weighed(s).length : 0 }
  async unweigh(): Promise<number> {
    const s = await this.signedIn(), ops = (await words()).unweigh(s)
    await this.keep(ops, s)
    return ops.length
  }

  async setVisibility(postId: string, visibility: Visibility): Promise<LapPost> {
    this.ownLap(await this.signedIn(), postId, 'Only its author can change who sees a lap.')
    if (!VISIBILITIES.includes(visibility)) throw new SocialError('invalid', "That can't be chosen here.")
    const now = Date.now()
    await this.keep([{ edit: [`post:${postId}`, ({ post, ...r }: { id: string; post: KeptPost }) => {
      const was: Open | undefined = post.open ?? (post.visibility === 'public' ? [post.createdAt] : undefined)
      const open: Open | undefined = visibility === 'public' ? [was?.[0] ?? now] : was && [was[0], was[1] ?? now]
      return { ...r, post: { ...post, visibility, open } }
    }] }])
    if (visibility !== 'public') this.took([`shut:${postId}`])
    return this.ownLap(await this.state(), postId, '')
  }

  async remove(postId: string): Promise<void> { return (await inOut()).remove(this, postId) }
  async removeAll(): Promise<{ laps: number; comments: number }> { return (await inOut()).removeAll(this) }

  // ---- the local profile: stubs for a real sign-in -------------------------------------------------

  private async keepProfile(asked: ProfileDraft, s: State): Promise<User> {
    if (this.reader !== ME) throw new SocialError('forbidden', "A sample driver's profile stays as it is.")
    const { typed, profileOf } = await words(), d = s.me ? profileOf(asked, s.me) : asked, handle = d.handle.trim().replace(/^@/, '').toLowerCase(), name = typed(d.name, DRIVER_NAME_MAX)
    if (!HANDLE_RE.test(handle)) throw new SocialError('invalid', 'A username is 2 to 20 letters, digits or underscores.')
    if (!name) throw new SocialError('invalid', 'Give yourself a name to show.')
    if ([...this.world!.users, ...s.friends].some((u) => u.handle === handle)) throw new SocialError('taken', `@${handle} is taken.`)
    const was = s.me ?? GUEST, { avatarSeed = was.avatarSeed, homeTrackId = was.homeTrackId, vehicleClass = was.vehicleClass ?? null } = d
    if (homeTrackId !== was.homeTrackId && homeTrackId !== null && !s.tracks.some((t) => t.id === homeTrackId)) throw new SocialError('not-found', "That track isn't here.")
    if (!Number.isFinite(avatarSeed) || (vehicleClass !== null && !VEHICLE_CLASSES.includes(vehicleClass))) throw new SocialError('invalid', "That profile can't be kept.")
    const user: User = { ...was, handle, name, avatarSeed, homeTrackId, vehicleClass, bio: typed(d.bio ?? was.bio, 160), kart: typed(d.kart ?? was.kart ?? '', KART_MAX) }
    await this.keep([{ put: { id: 'profile', user } }], s)
    return user
  }

  async updateMe(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d, await this.signedIn())
  }
  async signIn(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d, await this.state())
  }
  async signOut(): Promise<void> {
    if (this.reader !== ME) throw new SocialError('forbidden', 'A sample driver stays signed in.')
    await this.keep([{ put: { id: 'profile', user: null } }])
  }
}

/** What is decided from a look at the store and says so to `keep`: asked again as long as another tab was quicker (WEB-134). */
for (const name of ['follow', 'mute', 'block', 'rival', 'setGoal', 'seen', 'report', 'setPrivacy', 'like', 'save', 'tryCorner', 'comment', 'editComment', 'deleteComment', 'restoreComment', 'likeComment', 'renameTrack',
  'share', 'importPost', 'editPost', 'unweigh', 'remove', 'removeAll', 'updateMe', 'signIn', 'makeClub', 'joinClub', 'makeChallenge', 'dropChallenge', 'editClub', 'closeClub', 'editChallenge', 'closeChallenge', 'hideGroup'] as const) {
  const f = LocalApi.prototype[name] as (...a: unknown[]) => Promise<unknown>
  LocalApi.prototype[name] = async function (this: LocalApi, ...a: unknown[]) {
    for (let n = 0; ; n++) {
      try { return await f.apply(this, a) } catch (e) { if (!(e instanceof Stale)) throw e; if (n > 30) throw new SocialError('unavailable', 'Another tab is changing the same things. Try again.') }
    }
  } as never
}
/** Every answer with laps in it is dressed on its way out (WEB-148); one with a lap that went meanwhile is asked for again, but for what changed something. */
for (const name of ['feed', 'search', 'records', 'track', 'trackPages', 'trackLaps', 'leaderboard', 'versus', 'explore', 'rivals', 'learnFrom', 'userLaps', 'userFront', 'myLaps', 'saved', 'lessons', 'post', 'challenge', 'share', 'setMedia', 'editPost', 'setVisibility'] as const) {
  const f = LocalApi.prototype[name] as (...a: unknown[]) => Promise<unknown>, once = /^(share|set|edit)/.test(name)
  LocalApi.prototype[name] = async function (this: LocalApi, ...a: unknown[]) {
    for (let left = once ? 0 : 5; ; left--) {
      try { return await this.dress(await f.apply(this, a)) } catch (e) {
        if (!(e instanceof Stale)) throw e
        if (left <= 0) throw new SocialError('not-found', "That lap isn't here any more.")
      }
    }
  } as never
}
