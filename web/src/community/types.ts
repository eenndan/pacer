// The community's shapes (WEB-204; docs/next/community.md §3-§4), frozen before the features are built so that they can be built at once.
// Plain JSON, as everything in social/contracts.ts; additive changes only. Times are epoch ms unless the name says seconds.
import type { Club, Comment, Commenters, Conditions, LapPlace, LapPost, LapRef, LapTrace, LeaderboardFilters, Page, ProgressLap, Teacher, Track, User, VehicleClass, Visibility } from '../social/contracts'
import type { Drawing } from '../compare/drawing'
import type { Talk } from '../talk/clock'

import type { Part, Through } from '../compare/types'

export type { LapPost, LapRef, Page, User }

// ---- shared pieces (§3) ---------------------------------------------------------------------------------

/** A place or a stretch of a lap, metres from the line; toM absent: a point. toM < atM is 'invalid' (no stretch over the line). */
export interface Place { atM: number; toM?: number }
/** SRV-95: how the table stood where a comparison was sent or posted from. `more`: the further laps on it, in their order; a reader has those of them that they may see. `standsM`: where both films stood
 *  still, metres along b. SRV-104: `seat`: which lap on the table `a` was, from 0, where it was not the one after the first: colour and number are its place there. `look`: what else an address of
 *  Compare says of the view (compare/address.ts `lookOf`), of LOOKS alone. */
export interface Stood { more?: string[]; standsM?: number; seat?: number; look?: string }
/** The parts of an address that say how a table is looked at: speed, tab, view of the films, map, rows and axis of the charts, a stretch, race. Whoever writes them, no other gets through. */
const LOOKS: Record<string, RegExp> = { r: /^0\.(25|5)$/, t: /^(map|charts|corners)$/, v: /^(side|stack|wipe|ghost|pip)$/, m: /^(quicker|gain|speed|lines)$/, x: /^s$/, ch: /^[a-z]{1,8}(\.[a-z]{1,8}){0,5}$/, w: /^[01]\.\d{1,4}-[01]\.\d{1,4}$/, sync: /^moment$/, race: /^1$/, loop: /^0$/ }
export const lookIn = (s: string | undefined): string => { const q = new URLSearchParams(s ?? ''); return new URLSearchParams(Object.entries(LOOKS).flatMap(([k, is]) => { const v = q.get(k); return v !== null && is.test(v) ? [[k, v]] : [] })).toString() }
export const BESIDE_MAX = 2
/** Of what came, what a table can be: ids, each once, and a place. In the first metre it is the beginning, and an address has a share of the lap there. */
export const tableOf = (d: Stood): Stood => {
  const more = [...new Set(d.more)].slice(0, BESIDE_MAX), look = lookIn(d.look)
  return { ...(more.length ? { more } : {}), ...(d.standsM !== undefined && d.standsM > 1 ? { standsM: d.standsM } : {}), ...(d.seat && d.seat > 1 && d.seat <= more.length + 1 ? { seat: d.seat } : {}), ...(look ? { look } : {}) }
}
/** As somebody sees it: the further laps that are there for them, on the same track. Of one that is not, not even its place is told. */
export const tableSeen = (t: Stood | undefined, laps: ReadonlyMap<string, { track: { id: string } }>, trackId: string): Stood => {
  const there = (ids: readonly string[] = []) => ids.filter((id) => laps.get(id)?.track.id === trackId)
  return tableOf({ more: there(t?.more), standsM: t?.standsM, seat: there(t?.more?.slice(0, (t.seat ?? 1) - 1)).length + 1, look: t?.look })
}
/** The laps as they lie on the table: b first, `a` in its seat, the others round it. */
export const seatsOf = ({ a, b, more = [], seat = 1 }: { a: string; b: string } & Stood): string[] => [b, ...more.slice(0, seat - 1), a, ...more.slice(seat - 1)]
/** What can be put in a message, story, post or review. It is resolved for each reader (attach.ts). */
export type Attach =
  | { kind: 'lap'; postId: string; at?: Place }
  | { kind: 'compare'; a: string; b: string; at?: Place } & Stood        // a, b: post ids; a is the learner
  | { kind: 'analysis' | 'duel' | 'challenge' | 'story' | 'review' | 'collection'; id: string }
/** gone: deleted, closed or blocked, the same answer for all three. */
/** Of something that is gone: nothing of what lay beside it, or a reader has the ids of laps that they may not see. */
export const bareOf = (ref: Attach): Attach => { if (ref.kind !== 'compare') return ref; const { more: _, standsM: __, seat: ___, look: ____, ...two } = ref; return two }
export type Attached = { ref: Attach; gone: true } | { ref: Attach; gone?: false; laps: LapPost[]; title: string; /** The further laps on its table (`Stood.more`), as far as they were read with it. */ more?: LapPost[]; /** Of a posted comparison: its `seat`. */ seat?: number; /** And that the two change places for this reader (analyses/turned.ts): it is laid on the first of them. Else on the second, but a review (CompareCard.tsx). */ turned?: true }

export const REACTIONS = ['fire', 'clean', 'late', 'how', 'ouch'] as const
export type Reaction = (typeof REACTIONS)[number]
export const REACTION_WORD: Record<Reaction, string> = { fire: 'Fire', clean: 'Smooth', late: 'Brave', how: 'How?', ouch: 'Ouch' }
export interface Reacted { counts: Partial<Record<Reaction, number>>; mine?: Reaction }

// ---- 1 comments and reactions at a place -----------------------------------------------------------------
// (Comment's own new fields are in social/contracts.ts.)

export interface PlaceReaction { atM: number; what: Reaction; user: Pick<User, 'id' | 'handle' | 'name'>; at: number; mine?: true; sample?: boolean }
/** One reaction a person in each stretch of so many metres. */
export const REACTION_BIN_M = 25

// ---- 2 analysis posts ------------------------------------------------------------------------------------

export interface NoteMark { shape: 'arrow' | 'ring'; x: number; y: number; x2?: number; y2?: number }   // lap's local metres
/** Places and marks are on b, the quicker lap: it stays when somebody answers with a lap of their own. `drawing`: on the paused video (compare/drawing.ts). */
export interface AnalysisNote extends Place { id: string; text: string; mark?: NoteMark; drawing?: Drawing }
export interface Analysis extends Stood {
  id: string; author: User; title: string; text: string; a: LapPost; b: LapPost; notes: AnalysisNote[]
  createdAt: number; visibility: Visibility; answers?: string /* analysis id */; answerCount: number
  likeCount: number; likedByMe: boolean; commentCount: number; mine?: boolean; sample?: boolean; editedAt?: number
  /** Its author sent a file with others' laps and has no page here (WEB-287). */
  guest?: true
  /** Its author talks over it (WEB-252); the sound is talk/keep.ts's, by the analysis's id. */
  talk?: Talk
}
export interface AnalysisDraft extends Stood { key?: string; a: string; b: string; title: string; text?: string; notes: Omit<AnalysisNote, 'id'>[]; visibility: Visibility; answers?: string; talk?: Talk; /** The talk's. */ sound?: Blob }
/** `talk`: its words, or null: it goes, and its sound. */
export type AnalysisEdit = Partial<Pick<AnalysisDraft, 'title' | 'text' | 'notes' | 'visibility'>> & { talk?: Talk | null; /** What the form began with (social/meanwhile.ts). */ was?: Partial<Pick<AnalysisDraft, 'title' | 'text' | 'notes' | 'visibility'>> & { /** Of the voice. */ words?: string } }
/** One of `lapId`, `handle`, `trackId`, or none for all. */
export interface AnalysisQuery { lapId?: string; handle?: string; trackId?: string }
export const NOTES_MAX = 8

/** What Home shows. A new kind: add it here and one file in community/feed/. */
export type FeedItem =
  | { kind: 'lap'; id: string; at: number; post: LapPost }
  | { kind: 'analysis'; id: string; at: number; analysis: Analysis }
  | { kind: 'duel'; id: string; at: number; duel: Duel }

// ---- 3 corner kings --------------------------------------------------------------------------------------

/** `shared`: within 0.01 s of the one above, so the place is shared. */
export interface CornerEntry { rank: number; lap: LapRef; timeMs: number; gapMs: number; shared?: true; /** The same lap from here to the next corner. */ onwardMs?: number; /** What the lap asks for there: compare/types.ts partLevel. */ levelMs: number }
export interface CornerBoard { corner: number; enter: number; apex: number; exit: number /* fractions of the lap */; drivers: number; top: CornerEntry[]; around: CornerEntry[]; mine?: CornerEntry }
export type CornerFilters = LeaderboardFilters & { vehicleClass: VehicleClass }

// ---- 4 messages ------------------------------------------------------------------------------------------

/** `talk`: over the comparison that is attached (WEB-268); its sound is talk/keep.ts's, by the message's id. */
export interface Message { id: string; threadId: string; from: User; at: number; text: string; attach?: Attached; talk?: Talk; reacted?: Reacted; replyTo?: string; deleted?: true; mine?: boolean; sample?: boolean }
export interface Thread { id: string; people: User[] /* without the reader */; /** Not of two, however few are left in it. */ group?: true; name?: string; last: Message | null; unread: number; request?: true; muted?: boolean; sample?: boolean }
export interface MessageDraft { key?: string; text: string; attach?: Attach; talk?: Talk; sound?: Blob; replyTo?: string }
export const MESSAGE_MAX = 1000
export const GROUP_MAX = 8, GROUP_NAME_MAX = 40

// ---- 5 duels ---------------------------------------------------------------------------------------------

export const DUEL_FORMATS = ['best', 'improved', 'corners'] as const
export type DuelFormat = (typeof DUEL_FORMATS)[number]
export type DuelState = 'asked' | 'running' | 'finished' | 'declined' | 'lapsed'
export interface DuelSide { user: User; startBestS: number | null; lap: LapRef | null; score: number | null }  // s, s gained, or corners
export interface Duel {
  id: string; track: LapPost['track']; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; from: DuelSide; to: DuelSide
  askedAt: number; startsAt?: number; endsAt: number; state: DuelState; winner?: 'from' | 'to' | 'level'; decidedAt?: number; sample?: boolean
  /** Which side the reader is; absent: neither. */
  me?: 'from' | 'to'
  /** WEB-221: how long it runs, and the corners each side is quicker through (the rest are level), once they were counted. */
  days?: number
  corners?: { from: number; to: number; level: number }
  /** WEB-275: under this many seconds the two scores are level, and at the end nobody has won; from both sides' laps, so both read the same.
   *  Absent: corners are counted, there are no two scores, or the result was kept: then `winner` says it. */
  levelS?: number
}
/** WEB-221: one line of a duel's talk. */
export interface DuelWord { id: string; duelId: string; author: User; text: string; at: number; mine?: boolean; sample?: boolean }
export const DUEL_DAYS = [3, 7, 14, 30] as const
export interface DuelDraft { key?: string; handle: string; trackId: string; vehicleClass: VehicleClass; conditions?: Conditions; format: DuelFormat; days: (typeof DUEL_DAYS)[number] }
export const DUELS_MAX = 5

// ---- 6 reviews -------------------------------------------------------------------------------------------

export type NoteKind = 'keep' | 'try' | 'question'
export interface ReviewNote extends Place { id: string; kind: NoteKind; text: string; done?: true }
export interface Review { id: string; by: User; at: number; notes: ReviewNote[]; first: number /* corner */; summary: string; /** An answer by voice (WEB-268), over laps `a` and `b`; its sound goes by the review's id. */ spoken?: { a: string; b: string; talk: Talk }; helped?: true; sample?: boolean; /** When it was last put right. */ changed?: number }
export interface ReviewRequest {
  id: string; lap: LapPost; vs?: LapPost; ask: string; corners: number[]; to: { users?: User[]; club?: Pick<Club, 'id' | 'name'>; anyone?: true }
  at: number; state: 'open' | 'answered' | 'closed'; reviews: Review[]; after?: LapRef /* the asker's quickest since the first answer, in the same class and weather */; mine?: boolean; sample?: boolean; /** Its driver did not ask: the review was written of itself, `ask` is empty. */ offered?: true
}
export interface ReviewAsk { key?: string; postId: string; vs?: string; ask: string; corners?: number[]; to: { handles?: string[]; clubId?: string; anyone?: true } }
export interface ReviewDraft { key?: string; notes: Omit<ReviewNote, 'id' | 'done'>[]; first: number; summary: string; spoken?: { a: string; b: string; talk: Talk }; sound?: Blob }
/** One's own, put right. A note that stays as it was keeps what its reader said of it. */
export type ReviewChange = Pick<ReviewDraft, 'notes' | 'first' | 'summary'> & { /** As AnalysisEdit.was. */ was?: Partial<Pick<ReviewDraft, 'notes' | 'first' | 'summary'>> }
export type ReviewBox = 'open' | 'asked' | 'mine'

// ---- between two people (SRV-101) -------------------------------------------------------------------------

/** The drivers somebody looks after, on a list of their own that nobody else sees (SRV-97.9). */
/** `laps`: the quickest of every quarter of an hour and weather, so that whoever reads them can make days of them by their own calendar (social/came.ts). */
export interface MyBest { track: { id: string; name: string }; vehicleClass: VehicleClass; laps: Pick<ProgressLap, 'id' | 'lapTimeS' | 'createdAt' | 'conditions' | 'levelS' | 'openMs'>[] }
/** What the reader told one of them last, two of every track and class, the newest first, a corner once. `first`: the corner to begin with. `lap`: the one it was about when they were told of that corner first, at `from`. `since`: their quickest lap driven after it, in the same weather, that the reader may see;
 *  `other`: there is none, but one in this weather. */
export interface MyTold { id: string; at: number; first: number; lap: string; track: string; vehicleClass: VehicleClass; from: number; /** Of `lap`. */ weather: Conditions; since?: string; other?: Conditions; /** What was said, by the reader, where it was one thing: of several it is not sure here which is of that corner. */ words?: string }
/** `reviewed`: whether the reader ever reviewed a lap of theirs, be it among `told` or out of their sight now. The server alone says either: without one everybody else is invented. */
export interface MyDriver { user: User; bests: MyBest[]; told?: MyTold[]; reviewed?: boolean; /** By place, when the reader reviewed a lap of theirs last, be that lap here still or not: `<track> <class>`. */ spoke?: Record<string, number>; /** They take no reviews from the reader. */ closed?: true }
export const MINE_MAX = 30
/** Of one in a club the public laps at one track and in one class that say how far they came: those of the first day, the quickest and the last. */
export interface ClubCame { user: User; laps: MyBest['laps'] }
/** One thing that stands between the reader and `who`, for their conversation: a review asked for by name, an answer to one, a duel. `at`: when it was last so. */
export interface BesideRow {
  kind: 'ask' | 'review' | 'duel'; /** Of the request, or the duel: where it leads. */ of: string; id: string; at: number; who: User; mine: boolean; text: string; sample?: true
  /** Of an answer: its notes, and the lap they are about. */
  notes?: { atM: number; text: string }[]; lap?: string
  waits?: 'me' | 'them'
  duel?: Duel
}

// ---- 7 recap ---------------------------------------------------------------------------------------------

export interface Recap {
  of: { session: string } | { from: number; to: number }; laps: number; tracks: number; bestLap: LapRef | null; place?: LapPlace
  /** The session's laps, first to last, seconds. */
  times?: number[]
  gain?: { firstS: number; bestS: number; byS: number; corner?: { n: number; ms: number } }; near?: Teacher; next?: { corner: number; ms: number }
  /** WEB-221: whose it is, and the best lap whole. */
  by?: User
  best?: LapPost
}

// ---- 8 stories -------------------------------------------------------------------------------------------

export type StoryBody = { kind: 'attach'; attach: Attached; words?: string } | { kind: 'poll'; ask: string; a: Attached; b: Attached; votes?: [number, number] /* once voted */; mine?: 0 | 1 }
export interface Story { id: string; author: User; at: number; until: number; body: StoryBody; seen?: boolean; views?: number /* own only */; reacted?: Reacted; mine?: boolean; sample?: boolean; /** Not here yet: only the page itself says so (stories/near.ts). */ wait?: boolean }
export interface StoryRing { author: User; stories: Story[]; unseen: number }
export interface Highlight { id: string; title: string; stories: Story[]; mine?: boolean }
export interface StoryDraft { key?: string; attach?: Attach; words?: string; poll?: { ask: string; a: Attach; b: Attach } }
export const STORY_MS = 864e5

// ---- 9 the day's puzzle ----------------------------------------------------------------------------------

/** `corner`: absent where only the lap was asked, as on Home (WEB-330). */
export interface PuzzleGuess { quicker: 'a' | 'b'; corner?: number }
export interface Puzzle {
  id: string; /** Since 30 November 2026, UTC. */ day: number; track: LapPost['track']; vehicleClass: VehicleClass; a: LapTrace; b: LapTrace; corners: { n: number; enter: number; apex: number; exit: number }[]
  guesses?: { /** Who named both, and who the lap. */ right: number; quicker: number; of: number; byCorner: Record<number, number> }; mine?: PuzzleGuess
  /** Absent until guessed. */
  answer?: { quicker: 'a' | 'b'; corner: number; ms: number; laps: [LapRef, LapRef] /* a's, b's */
    /** What the quicker lap gains in each corner, ms; below 0: it loses there. And both through the corner, m/s and metres. */
    gains?: { n: number; ms: number; /** Under it: level. */ level: number }[]; through?: [Through, Through]; totalMs?: number; parts?: Part[] }
}

// ---- 10 collections --------------------------------------------------------------------------------------

export interface Collection { id: string; owner: User; title: string; about: string; visibility: Visibility; items: { post: LapPost; note?: string }[]; /** How many, where `items` are its first alone. */ of?: number; mine?: boolean; sample?: boolean; /** The reader said that they looked at it. From a server alone, as the next. */ looked?: boolean; /** For whose it is: who said so. */ lookers?: { user: User; at: number }[] }
export interface ShelfPage { items: Collection[]; next: string | null; total: number }
export interface CollectionDraft { id?: string; key?: string; title: string; about?: string; visibility: Visibility; /** With a server: a new one has this lap in it at once. */ lap?: string; /** As AnalysisEdit.was, of one that is there. */ was?: { title?: string; about?: string; visibility?: Visibility } }
export const COLLECTION_MAX = 100

// ---- 12 clubs (WEB-256; what a club is: social/contracts.ts) ----------------------------------------------
/** What the maker of a club says to everybody in it (SRV-99, with a server alone), and one answer of each. */
export const CLUB_POST_MAX = 600, CLUB_ANSWER_MAX = 200
/** `before`: what they said of another date, before it was changed. */
export interface ClubAnswer { id: string; user: User; at: number; yes?: boolean; before?: { yes: boolean; on: string }; /** Written before the day was moved, with no answer to the date it is on. */ old?: true; text: string }
/** What it was when the reader said whether they come: `at` and `track` as they were then, where there was one; an empty name is a track they may not see, and null none. */
export interface ClubWas { yes: boolean; on: string; at?: string; track?: string | null }
export interface ClubPost {
  id: string; by: User; at: number; /** When it was changed last. */ changed?: number; text: string; /** Results of a race that were changed since. */ old?: true
  /** Two laps compared, one, or a posted comparison, as this reader may see it. */
  attach?: Attached
  /** It asks who comes that day: `on` 2026-12-20, `at` 09:00, as the track's clock has it. */
  day?: { on: string; at?: string; track?: { id: string; name: string }; yes: number; no: number; /** Said that they come to another date, and nothing of this one yet. */ before?: number }
  /** How many answered; `answers` are the reader's own and the last few of them. */
  of: number; answers: ClubAnswer[]; mine?: true; me?: { yes?: boolean; /** What it was, where it is another now. */ was?: ClubWas; text: string }
}
/** `ahead`, with the first page: the days to come that are further down, the next first. */
export interface ClubPosts { items: ClubPost[]; next: string | null; quiet?: true; ahead?: ClubPost[] }
export interface ClubPostDraft { text: string; on?: string; at?: string; trackId?: string; attach?: Attach }


/** Of one note of a review, and of its line: at 280 a tip ended in the middle of a word (SRV-97.26). */
export const NOTE_MAX = 500
export const CLUB_NOTE_MAX = 280

// ---- 13 a day at a track (SRV-46; docs/BACKEND-PLAN.md) ----------------------------------------------------

export const DAY_PEOPLE_MAX = 50, DAY_WORDS_MAX = 300, DAY_CLOSES_MS = 2 * 864e5, DAY_LATE_MS = 30 * 864e5
/** `<track>~<midnight, ms>` of one that is only found, and `~<minutes>` where the clocks were changed that day. */
export const foundDay = (trackId: string, from: number, to = from + 864e5): string => `${trackId}~${from}${to - from === 864e5 ? '' : `~${(to - from) / 6e4}`}`
export interface DayCard {
  /** 'dy-…' once somebody made it, else as `foundDay` has it: a view of the reader's alone. */
  id: string; made: boolean; track: Pick<Track, 'id' | 'name' | 'country' | 'lengthM'>
  /** 'YYYY-MM-DD', by the clock of whoever made it. */
  date: string; from: number; to: number
  /** 'over': DAY_CLOSES_MS after its midnight. */
  state: 'open' | 'over'
  /** 'left': they were in it, or said no. Absent: found, or here by a link. */
  me?: 'in' | 'asked' | 'left'
  /** Who asked the reader, or whose link it is. */
  by?: User
  /** In it, as far as the reader may know, the first few; and how many. */
  people: User[]; drivers: number; sample?: boolean
}
/** The one day that has to do with where the reader is. `fits`: their own lap is not in it, and could be put in. */
export interface DayNear extends DayCard { fits?: true }
export interface DayPage extends DayCard {
  /** Only for who is not in it: there are more than those. */
  more?: true
  laps: number
  /** Each driver's quickest in each class and weather, the quickest first. */
  bests: LapPost[]
  /** The reader's own laps at the track: of the day, or shared since and fit to be put in. */
  own: { id: string; lapTimeS: number; at: number; vehicleClass: VehicleClass; within: boolean; visibility: Visibility }[]
  /** Whom the reader may ask; those with a lap there that the reader may see come first. */
  askable: { user: User; there: boolean }[]
  /** Asked, and not answered yet. */
  waiting: User[]
}
export interface DayWord { id: string; author: User; text: string; at: number; mine?: boolean; sample?: boolean }

/** Who may publish comparisons with my laps, and who may write to me (contracts.ts Privacy.compare, .messages). */
export type Compares = Commenters

/** Who has stories, and how they are shown before they are opened. `record`: one of them, not seen yet, is of their record. */
export interface Ring { author: User; count: number; unseen: number; mine?: true; record?: true }
export const ringOf = (r: StoryRing): Ring => ({ author: r.author, count: r.stories.length, unseen: r.unseen, ...(r.stories[0]?.mine ? { mine: true } : {}),
  ...(r.stories.some((s) => !s.seen && s.body.kind === 'attach' && !s.body.attach.gone && s.body.attach.laps.some((p) => p.author.id === r.author.id && (p.toRecordS === 0 || (p.honour?.kind === 'record' && p.honour.stands)))) ? { record: true } : {}) })

/** A lap's comments in an order (SRV-75). */
export type Order = 'top' | 'new' | 'lap'
/** `total`: how many there are, of which these are some where `next` says so. */
export interface CommentPage { items: Comment[]; total: number; next: string | null }
