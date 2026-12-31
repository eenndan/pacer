// What a backup may bring into the community's store (WEB-235). The file may be anybody's, so a record is made anew out of what its collection
// names here, each field held to its range, as social/backupCheck.ts does for the laps: one of another shape would stop every page that lists it,
// at every start. A new collection, or a new field of one, belongs here too; scripts/contract/backup_check.ts looks for the collections. Pure, no DOM.
import { EXCHANGE_ID, MORE_MAX, TURN_ID } from '../friends/exchange'
import { drawingOf } from '../compare/drawing'
import { markOf, personOf, NOTE_MAX, TITLE_MAX, WORDS_MAX } from '../friends/letter'
import { keyOf, meetOf } from '../clubs/rules'
import { CONDITIONS, CORNERS_MAX, VEHICLE_CLASSES, VISIBILITIES } from '../social/contracts'
import { plainText } from '../social/outside'
import { readTalk } from '../talk/clock'
import type { Dump, Kept } from './store'
import { BESIDE_MAX, lookIn, CLUB_NOTE_MAX, DAY_WORDS_MAX, DUEL_DAYS, DUEL_FORMATS, GROUP_MAX, MESSAGE_MAX, NOTES_MAX, REACTIONS } from './types'

type Obj = Record<string, unknown>
type Of = (v: unknown) => unknown
const no = (): never => { throw new Error('no') }
const obj: (v: unknown) => Obj = (v) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : no())
const num = (lo: number, hi: number): Of => (v) => (typeof v === 'number' && v >= lo && v <= hi ? v : no())
const int = (lo: number, hi: number): Of => (v) => (Number.isInteger(v) ? num(lo, hi)(v) : no())
const one = (...all: readonly unknown[]): Of => (v) => (all.includes(v) ? v : no())
const list = (of: Of, most: number): Of => (v) => (Array.isArray(v) && v.length <= most ? v.map(of) : no())
const two = (of: Of): Of => (v) => (Array.isArray(v) && v.length === 2 ? v.map(of) : no())
const text = (most: number, least = 0): Of => (v) => { const s = typeof v === 'string' && v.length <= 16 * most ? plainText(v).slice(0, most) : no(); return s.length < least ? no() : s }
/** Only ever compared, or looked up. */
const id: Of = (v) => (typeof v === 'string' && /^[^\p{Cc}\p{Zl}\p{Zp}]{1,200}$/u.test(v) ? v : no())
/** Nothing here happened later than now: it would stand above everything for good. */
const at: Of = (v) => Math.min(num(0, 1e13)(v) as number, Date.now())
const yes = one(true), or = (of: Of, none: unknown): Of => (v) => (v === none ? none : of(v))
/** The fields by their names; one that ends in `?` may be absent. Any other is not kept. */
const of = (fields: Record<string, Of>): Of => (v) => {
  const o = obj(v), out: Obj = {}
  for (const [k, is] of Object.entries(fields)) { const name = k.replace('?', ''); if (o[name] !== undefined) out[name] = is(o[name]); else if (name === k) no() }
  return out
}

const M = num(0, 1e5), place = { atM: M, 'toM?': M }, S = num(0, 86400), corner = int(1, CORNERS_MAX), drawing: Of = (v) => drawingOf(v, (p) => id(p) === p) ?? no()
const table = { 'more?': list(id, BESIDE_MAX), 'standsM?': M, 'seat?': int(2, 1 + BESIDE_MAX), 'look?': (v: unknown) => (typeof v === 'string' ? lookIn(v) : no()) }
const attach: Of = (v) => {
  const { kind } = obj(v), ref = { kind: one(kind) }
  return (kind === 'lap' ? of({ ...ref, postId: id, 'at?': of(place) }) : kind === 'compare' ? of({ ...ref, a: id, b: id, 'at?': of(place), ...table }) : of({ kind: one('analysis', 'duel', 'challenge', 'story', 'review', 'collection'), id }))(v)
}
const notes = list(of({ ...place, id, text: text(WORDS_MAX), 'mark?': (m) => markOf(m) ?? no(), 'drawing?': drawing }), NOTES_MAX)
const said = { id, by: id, at }, liked = { ...said, of: id }, side = or(of({ id, at, s: S }), null), score = two(or(num(-86400, 86400), null))

/** Its drawings are on the two laps it is about. */
const talked = (f: Of): Of => (v) => { const o = f(v) as Obj; return o.talk === undefined ? o : { ...o, talk: readTalk(o.talk, (p) => p === o.a || p === o.b) ?? no() } }, any: Of = (v) => v
/** WEB-268. A message's is over the comparison in it; a review's names its two laps. */
const spoke: Of = (v) => { const o = v as Obj, on = o.attach as Obj | undefined; if (o.talk === undefined) return o; if (on?.kind !== 'compare' || o.deleted) return no(); return { ...o, talk: (talked(any)({ a: on.a, b: on.b, talk: o.talk }) as Obj).talk } }
const answered: Of = (v) => { const o = v as Obj; return (o.talk === undefined) !== (o.a === undefined) || (o.a === undefined) !== (o.b === undefined) || (o.a !== undefined && o.a === o.b) ? no() : o }
/** WEB-282: a corner of the card for the next session, and what it measured on a recording (analysis/focus.ts). */
const F = num(0, 1), flag = one(true, false), few = int(0, 1e6)
const base = of({ cid: corner, direction: int(-1, 1), enter: F, exit: F, median: S, 'best?': S, iqr: S, n: few, of: few, fp: text(300, 1), date: or((v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : no()), null), startMs: num(0, 1e13), lapTotal: num(1, 1e5), rotation: int(-1, 1), verified: flag, degraded: flag })
const picked: Of = (v) => { const c = of({ id, n: corner, left: flag, at, 'auto?': yes, 'words?': text(280, 1), 'theirs?': yes, 'tip?': text(140, 1), 'pair?': of({ vs: id, own: id, apex: F, here: F }), 'base?': base, 'spot?': F })(v) as Obj; return c.pair || c.base || c.spot !== undefined ? c : no() }
export const SHAPES: Record<string, Of> = {
  'session-cards': (v) => { const c = of({ ...said, name: text(150, 1), 'trackId?': id, 'home?': two(num(-180, 180)), corners: list(picked, 12 /* three are picked; of two devices there may be more (social/meanwhile.ts) */) })(v) as Obj; return (c.corners as unknown[]).length ? c : no() },
  analyses: talked(of({ ...said, a: id, b: id, title: text(TITLE_MAX, 1), text: text(NOTE_MAX), notes, visibility: one(...VISIBILITIES), 'answers?': id, 'editedAt?': at, 'talk?': any, ...table })),
  'analysis-likes': of(liked), 'analysis-saves': of(liked), 'analysis-talk': of({ ...liked, text: text(500, 1), 'atM?': M }),
  'my-drivers': of(liked),
  sets: of({ ...said, title: text(60, 1), about: text(160), visibility: one(...VISIBILITIES) }), 'set-items': of({ ...said, set: id, post: id, 'note?': text(140) }),
  'place-reactions': of({ ...said, postId: id, atM: M, what: one(...REACTIONS) }), reactions: of({ ...liked, what: one(...REACTIONS) }), 'comment-more': of({ id, by: id, 'toM?': M, 'vs?': id, 'drawing?': drawing, 'answered?': one(true, false) }),
  'friend-letters': of({ ...said, post: id, ref: id, note: text(NOTE_MAX), 'drivenOn?': (v) => (typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) ? v : no()), 'answers?': id, 'from?': (v) => personOf(v) ?? no(), 'analysis?': talked(of({ title: text(TITLE_MAX, 1), text: text(NOTE_MAX), a: id, b: id, notes, 'talk?': any })) }),
  'friend-talks': (v) => { const k = of({ id, by: id, at, talk: (x) => (typeof x === 'string' && EXCHANGE_ID.test(x) ? x : no()), people: list((x) => personOf(x) ?? no(), 200), turns: list(of({ id: (x) => (typeof x === 'string' && TURN_ID.test(x) ? x : no()), by: int(0, 199), at, note: text(NOTE_MAX), 'lap?': id, 'analysis?': talked(of({ title: text(TITLE_MAX, 1), text: text(NOTE_MAX), a: id, b: id, notes, 'talk?': any })), 'mine?': yes, 'out?': one('saved', 'shared', 'sent'), 'more?': (x) => (typeof x === 'string' && x.length <= MORE_MAX ? x : no()) }), 60) })(v) as Obj; return (k.turns as { by: number }[]).every((t) => t.by < (k.people as unknown[]).length) ? k : no() },
  'friend-sent': of({ id, by: id, of: id }), 'friend-more': of({ id, by: id, 'seed?': num(0, 2e10), 'sentMs?': int(1, 864e5), 'out?': one('saved', 'shared', 'sent'), 'seen?': at }), 'friend-same': of({ id, by: id, as: id }),
  stories: (v) => { const s = of({ ...said, 'attach?': attach, 'words?': text(140), 'poll?': of({ ask: text(80, 1), a: attach, b: attach, 'votes?': two(int(0, 1e6)) }) })(v) as Obj; return s.attach || s.poll ? s : no() },
  votes: of({ id, by: id, of: id, side: one(0, 1) }), highlights: of({ ...said, title: text(30, 1), stories: list(id, 1000) }),
  'review-asks': of({ ...said, postId: id, 'vs?': id, ask: text(200, 1), corners: list(corner, 3), 'people?': list(id, 3), 'clubId?': id, 'anyone?': yes, 'closed?': yes }),
  reviews: (v) => answered(talked(of({ ...liked, 'a?': id, 'b?': id, 'talk?': any, first: corner, summary: text(500), notes: list(of({ ...place, id, kind: one('keep', 'try', 'question'), text: text(WORDS_MAX), 'done?': yes }), 20) }))(v)), 'review-marks': of(liked),
  threads: of({ ...said, people: list(id, GROUP_MAX), 'name?': text(80, 1) }), messages: (v) => spoke(of({ ...said, 'talk?': any, thread: id, text: text(MESSAGE_MAX), 'attach?': attach, 'replyTo?': id, 'deleted?': yes })(v)),
  'thread-marks': of({ id, by: id, thread: id, 'seen?': at, 'muted?': yes, 'left?': at, 'accepted?': yes }),
  // Laps the sample opponent drove for it are in no backup: while it runs they drive again (WEB-261).
  duels: (v) => { const { drove, ...k } = of({ id, by: id, to: id, trackId: id, vehicleClass: one(...VEHICLE_CLASSES), 'conditions?': one(...CONDITIONS), format: one(...DUEL_FORMATS), days: one(...DUEL_DAYS), askedAt: at, 'answer?': of({ at, yes: one(true, false) }), 'drove?': int(0, 1000),
    'result?': of({ from: side, to: side, scores: score, starts: score, 'winner?': one('from', 'to', 'level'), 'corners?': of({ from: int(0, CORNERS_MAX), to: int(0, CORNERS_MAX), level: int(0, CORNERS_MAX) }) }) })(v) as Obj; return k.result && drove !== undefined ? { ...k, drove } : k },
  'duel-talk': of({ ...said, duelId: id, text: text(500, 1) }),
  days: of({ ...said, trackId: id, from: at }), 'day-asks': of({ ...said, day: id, user: id }), 'day-laps': of({ ...said, day: id, lap: id, within: one(true, false) }), 'day-words': of({ ...said, day: id, text: text(DAY_WORDS_MAX, 1) }),
  'club-days': of({ ...said, club: id, day: (v) => (typeof v === 'string' && meetOf(v) ? id(v) : no()), 'title?': text(TITLE_MAX, 1) }), 'club-corners': of({ ...said, club: id, week: int(0, 1e5), track: id, vehicleClass: one(...VEHICLE_CLASSES), corner }),
  'club-notes': of({ ...said, club: id, track: id, vehicleClass: one(...VEHICLE_CLASSES), corner, text: text(CLUB_NOTE_MAX, 1) }), 'club-guests': of({ ...said, club: id, user: id }), 'club-covers': of({ ...said, track: id }),
  guesses: of({ id, by: id, week: int(0, 1e5), a: id, b: id, quicker: one('a', 'b'), corner: int(0, CORNERS_MAX) }),
}
/** A record out of a backup, made anew; null: it does not hold; undefined: a collection this build knows nothing of. */
export function shaped(r: unknown, by: string): Dump[number] | null | undefined {
  const { c, v } = (r ?? {}) as { c?: unknown; v?: Obj }
  if (typeof c !== 'string') return null
  if (!Object.hasOwn(SHAPES, c)) return /^[a-z][a-z-]{1,30}$/.test(c) ? undefined : null
  try { return obj(v).by === by ? { c, v: SHAPES[c]!(v) as Kept } : null } catch { return null }
}

/** A record at a track that is here under another id (WEB-261): `trackId`, `track`, and the first word of a club day's key. */
export function atTracks<T extends object>(v: T, tracks: ReadonlyMap<string, string>): T {
  const was = v as { trackId?: unknown; track?: unknown; day?: unknown }, to = (id: unknown): string | undefined => (typeof id === 'string' ? tracks.get(id) : undefined)
  const a = to(was.trackId), b = to(was.track), m = typeof was.day === 'string' ? meetOf(was.day) : null, c = m && to(m.track)
  return a || b || c ? { ...v, ...(a ? { trackId: a } : {}), ...(b ? { track: b } : {}), ...(c ? { day: keyOf({ ...m!, track: c }) } : {}) } : v
}
