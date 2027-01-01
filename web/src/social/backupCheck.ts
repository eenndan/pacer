// What a backup may bring into the store (WEB-157). The file may be anybody's, so a record is made anew out of what is known
// here: each field by its name, held to its range; what is not named is not kept, and a record that does not hold is left out and
// counted. Laps and tracks go through the very check a lap file does (lapFile.ts), every text through `plainText` (outside.ts).

import { QUIET_RE } from './shelves'
import { asked } from '../compare/level'
import type { Kept } from '../compare/plainKept'
import { INTS, NOTES_MAX, NUMS, TAGS, TEXT_MAX, TEXTS, UNITS, tidy, type Diary } from '../analysis/diary'
import { MAX_ITEMS, type Item } from '../analysis/focus'
import { COLOURS, type OwnMark, TYPES } from '../analysis/ownMarks'
import type { TrackSeed } from '../analysis/track'
import type { Circuit } from '../store/tracks'
import type { PbRecord, PbRow } from '../store/pbs'
import { type SessionRecord, sessionId } from '../store/sessions'
import { sessionOf } from './checks'
import {
  ABOUT_MAX, CAPTION_MAX, CLUB_NAME_MAX, COMMENTERS, MESSAGERS, COMMENT_MAX, CONDITIONS, CORNERS_MAX, DRIVER_NAME_MAX, HANDLE_RE, KART_MAX, MENTIONS_MAX, NOTE_MAX, REPORT_REASONS, TITLE_MAX, VEHICLE_CLASSES, VISIBILITIES,
  type ClipFigures, type LapTelemetry, type Report, type SharedLap, type User,
  OPEN_MOST_MS,
} from './contracts'
import { checkLap } from './lapFile'
import { ME, TRACK_NAME_MAX, invented, type KeptChallenge, type KeptClub, type KeptComment, type KeptGoal, type KeptPost, type Named, type Rec, type Span } from './localApi'
import { plainText } from './outside'
import { restored } from './setup'

/** Thrown at a record that does not hold; it never leaves this file. */
const no = (): never => { throw new Error('no') }
const held = <T,>(f: () => T): T | null => { try { return f() } catch { return null } }
type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : no())
const num = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && v >= lo && v <= hi ? v : no())
const int = (v: unknown, lo: number, hi: number): number => (Number.isInteger(v) ? num(v, lo, hi) : no())
const one = <T extends string>(v: unknown, all: readonly T[]): T => (all.includes(v as T) ? v as T : no())
const list = <T,>(v: unknown, max: number, f: (x: unknown) => T): T[] => (Array.isArray(v) && v.length <= max ? v.map(f) : no())
const maybe = <K extends string, T>(k: K, v: unknown, f: (v: unknown) => T): { [P in K]?: T } => (v === undefined || v === null ? {} : { [k]: f(v) } as { [P in K]?: T })
const text = (v: unknown, max: number, min = 0): string => {
  const s = typeof v === 'string' && v.length <= 16 * max ? plainText(v).slice(0, max) : no()   // its length before it is gone through
  return s.length < min ? no() : s
}
/** What is here, as it would come out of a file: so that the same is the same. */
export const shown = (s: string): string => plainText(s).replace(/\p{Zs}+/gu, ' ')
/** A name: its blanks are all one blank, as a lap file's. */
const name = (v: unknown, max: number): string => text(v, max, 1).replace(/\p{Zs}+/gu, ' ')
const key = (v: unknown, re: RegExp): string => (typeof v === 'string' && re.test(v) ? v : no())
/** Any id: it is only ever compared. In one line, or the record of a block could not be read back (WEB-152). */
const ANY = /^[^\p{Cc}\p{Zl}\p{Zp}]{1,200}$/u
/** A lap of the user's own, or one out of a lap file. It names files, and must never be a sample lap's. */
export const LAP = /^[uf]-[0-9a-z-]{1,80}$/
const FAR_MS = 1e13, FAR_M = 1e5, DAY_S = 86400
/** Nothing here happened later than now: it would stand above everything for good. Not always a whole number: `seen` is the time of something a sample
 *  driver did (WEB-164). */
const when = (v: unknown): number => Math.min(num(v, 0, FAR_MS), Date.now())
const ids = (v: unknown) => key(v, ANY)
const HUE = 2 ** 32

function user(v: unknown, id: RegExp): User {
  const u = obj(v)
  return { id: key(u.id, id), handle: key(u.handle, HANDLE_RE), name: name(u.name, DRIVER_NAME_MAX), avatarSeed: num(u.avatarSeed, -HUE, HUE), homeTrackId: u.homeTrackId === null ? null : ids(u.homeTrackId), bio: text(u.bio ?? '', 160),
    ...(u.vehicleClass === null ? { vehicleClass: null } : maybe('vehicleClass', u.vehicleClass, (c) => one(c, VEHICLE_CLASSES))), ...maybe('kart', u.kart, (k) => text(k, KART_MAX)) }
}
/** The driver of a lap out of a file: nobody but the reader is "You". */
const friend = (v: unknown): User => { const u = user(v, /^f:[^\p{Cc}\p{Zl}\p{Zp}]{1,80}$/u); return { id: u.id, handle: u.handle, name: /^you$/i.test(u.name) ? 'A friend' : u.name, avatarSeed: u.avatarSeed, homeTrackId: null, bio: '' } }
const named = (v: unknown): Named[] => list(v, MENTIONS_MAX, (x) => { const n = obj(x); return { handle: key(n.handle, HANDLE_RE), id: ids(n.id), at: when(n.at) } })
const from = (v: unknown): [number, number?] => { const [a, b] = list(v, 2, when); return b === undefined ? [a ?? no()] : [a ?? no(), b] }

/** What `checkLap` asks for beside the part that is to be checked: a lap of 1 s, by nobody. */
const NOBODY = { author: { handle: 'nobody', name: 'x', avatarSeed: 0 }, track: { name: 'x', country: '', lengthM: 100, outline: [[0, 0], [50, 0]] }, lapTimeS: 1, sharedAt: Date.UTC(2026, 0), vehicleClass: VEHICLE_CLASSES[0], conditions: CONDITIONS[0],
  visibility: VISIBILITIES[0], caption: '', trace: { lengthM: 100, t: [0, 1], speed: [1, 1], x: [0, 50], y: [0, 0] } }

/** A lap is kept with its line ending within the same ms as its time (`traceHolds`), and a lap file is held to the very number: then it ends there. */
const ending = (c: unknown, lapTimeS: unknown): unknown => {
  const t = (c as Partial<LapTelemetry> | null | undefined)?.t, end = Array.isArray(t) ? t[t.length - 1] : undefined
  return typeof end === 'number' && typeof lapTimeS === 'number' && end !== lapTimeS && Math.round(end * 1000) === Math.round(lapTimeS * 1000) ? { ...c as object, t: [...t!.slice(0, -1), lapTimeS] } : c
}
/** One lap: the post as it is kept, its telemetry, and what its video says of itself. */
export interface Lap { post: KeptPost & Pick<SharedLap, 'trace'>; telemetry?: LapTelemetry; clip?: ClipFigures }
export const lap = (v: unknown): Lap | null => held(() => {
  const { post, telemetry } = obj(v), p = obj(post), media = p.media === undefined ? null : obj(p.media)
  // Its words apart: a tag in one's own caption is no reason to lose the lap.
  const all = { ...NOBODY, ...p, author: NOBODY.author, track: NOBODY.track, caption: '', sharedAt: p.createdAt, setup: undefined, trace: ending(p.trace, p.lapTimeS), telemetry: ending(telemetry ?? undefined, p.lapTimeS), clip: media?.video ?? undefined }
  // Nor is telemetry that does not hold: the line and the times are there without it.
  const l = held(() => checkLap(all)) ?? checkLap({ ...all, telemetry: undefined }), session = l.session && (sessionOf(l.session, l.lapTimeS) ?? no())
  const by = p.source === undefined && p.by === undefined ? null : one(p.source, ['file']) && friend(p.by), with_ = restored(p.setup), { weightFor: _, ...its } = with_ ?? {}, setup = by ? with_ && its : with_
  return { ...(l.telemetry ? { telemetry: l.telemetry } : {}), ...(l.clip ? { clip: l.clip } : {}), post: {
    id: key(p.id, LAP), trackId: ids(p.trackId), lapTimeS: l.lapTimeS, createdAt: when(p.createdAt), vehicleClass: l.vehicleClass, conditions: l.conditions, visibility: l.visibility, caption: text(p.caption, CAPTION_MAX),
    sectorsS: l.sectorsS, trace: l.trace, ...asked(l.trace), ...(session ? { session } : {}), ...(setup ? { setup } : {}), ...maybe('mentions', p.mentions, named), ...maybe('editedAt', p.editedAt, when), ...maybe('open', p.open, from), ...maybe('first', p.first, (c) => one(c, VEHICLE_CLASSES)),
    ...maybe('tags', p.tags, (t) => list(t, 1000, (x) => { const [at, c, d] = list(x, 3, (y) => y); return [when(at), one(c, VEHICLE_CLASSES), one(d, CONDITIONS)] as [number, KeptPost['vehicleClass'], KeptPost['conditions']] })),
    ...(by ? { source: 'file' as const, by } : {}), ...(l.demo ? { demo: true as const } : {}),
    // Whether it has a video again is known once the file has shown one.
    ...(media ? { media: { state: media.state === 'still' ? 'still' as const : 'failed' as const, ...maybe('line', media.line, (s) => text(s, 300)), ...(media.poster === true ? { poster: true } : {}) } } : {}),
  } }
})

const atLeast = <T,>(n: number, all: T[]): T[] => (all.length < n ? no() : all)
const spans = (v: unknown): Span[] => atLeast(1, list(v, 1000, from))
/** The club or the challenge a report is of. */
const called = (v: unknown): { id: string; name: string } => { const g = obj(v); return { id: ids(g.id), name: name(g.name, TITLE_MAX) } }
/** The kinds of record by the start of their id; `what`: the rest of it. */
const KINDS: Record<string, (r: Obj, id: string, what: string) => object> = {
  profile: (r, id) => ({ id, user: r.user === null ? null : user(r.user, /^me$/) }),
  privacy: (r, id) => { const p = obj(r.privacy); return { id, privacy: { visibility: one(p.visibility, VISIBILITIES), comments: one(p.comments, COMMENTERS), ...(p.compare === undefined ? {} : { compare: one(p.compare, COMMENTERS) }), ...(p.messages === undefined ? {} : { messages: one(p.messages, MESSAGERS) }) }, since: when(r.since) } },
  seen: (r, id) => ({ id, at: when(r.at) }),
  track: (r, id, what) => {
    const t = obj(r.track), { lengthM, outline } = checkLap({ ...NOBODY, track: { ...NOBODY.track, lengthM: t.lengthM, outline: t.outline } }).track
    return { id, track: { id: key(what, /^u-[0-9a-z-]{1,80}$/), name: name(t.name, TRACK_NAME_MAX), country: text(t.country, 60), lengthM, outline } }
  },
  comment: (r, id, what) => {
    const c = obj(r.comment), comment: KeptComment = { id: invented(what) ? no() : key(what, /^[0-9a-z][\w-]{0,63}$/i), postId: ids(c.postId), text: text(c.text, COMMENT_MAX, 1), createdAt: when(c.createdAt),
      ...maybe('atM', c.atM, (m) => num(m, 0, FAR_M)), ...maybe('replyTo', c.replyTo, ids), ...maybe('mentions', c.mentions, named), ...maybe('editedAt', c.editedAt, when) }
    return { id, comment }
  },
  // That something an invented driver said was deleted: of one's own there is nothing left to say it of.
  gone: (r, id, what) => ({ id: invented(what) ? id : no(), gone: ids(r.gone), by: one(r.by, [ME]), at: when(r.at) }),
  report: (r, id, what) => {
    const p = obj(r.report), l = p.lap === undefined ? null : obj(p.lap)
    const kind = one(p.kind, ['driver', 'lap', 'comment', 'club', 'challenge'])
    const report: Report = { id: what, kind, reason: one(p.reason, REPORT_REASONS), at: when(p.at), ...(kind === 'club' || kind === 'challenge' ? { ...maybe('who', p.who, (w) => user(w, ANY)), about: called(p.about) } : { who: user(p.who, ANY) }),
      ...(l ? { lap: { id: ids(l.id), trackName: text(l.trackName, TRACK_NAME_MAX), lapTimeS: num(l.lapTimeS, 0, DAY_S) } } : {}), ...maybe('text', p.text, (t) => text(t, COMMENT_MAX)), ...maybe('note', p.note, (t) => text(t, NOTE_MAX)) }
    return { id, report }
  },
  goal: (r, id, what) => {
    const g = obj(r.goal), goal: KeptGoal = { id: key(what, /^(lap|time)-/), trackId: ids(g.trackId), vehicleClass: one(g.vehicleClass, VEHICLE_CLASSES), targetS: num(g.targetS, 0.001, DAY_S), setAt: when(g.setAt), ...maybe('lap', g.lap, ids) }
    return { id, goal }
  },
  club: (r, id) => { const c = obj(r.club), club: KeptClub = { name: name(c.name, CLUB_NAME_MAX), about: text(c.about, ABOUT_MAX), homeTrackId: c.homeTrackId === null ? null : ids(c.homeTrackId), createdAt: when(c.createdAt), ...(c.by === ME ? { by: ME } : {}) }; return { id, club } },
  member: (r, id) => ({ id, spans: spans(r.spans) }),
  challenge: (r, id) => {
    const c = obj(r.challenge), startsAt = int(c.startsAt, 0, FAR_MS), challenge: KeptChallenge = { title: text(c.title, TITLE_MAX, 1), trackId: ids(c.trackId), vehicleClass: one(c.vehicleClass, VEHICLE_CLASSES), ...maybe('conditions', c.conditions, (d) => one(d, CONDITIONS)),
      ...maybe('clubId', c.clubId, ids), startsAt, endsAt: int(c.endsAt, startsAt, FAR_MS), by: one(c.by, [ME]), ...(c.closed === true ? { closed: true as const } : {}) }
    return { id, challenge }
  },
  saved: (r, id) => ({ id, savedAt: when(r.savedAt) }),
  tried: (r, id, what) => ({ id: /^\d{1,3}:/.test(what) ? id : no(), at: when(r.at), of: int(r.of, 1, CORNERS_MAX) }),
  // Which recording a lap was shared from, and which track that is (mine.ts).
  from: (r, id) => ({ id, from: key(r.from, /^[0-9a-f]{1,8}$/), lapN: int(r.lapN, 0, 1e6) }),
  at: (r, id, what) => ({ id: /^[0-9a-f]{1,8}$/.test(what) ? id : no(), at: ids(r.at) }),
}
/** A place on the Earth, and a line there no longer than one across a track may be: a saved track's and a recording's own are the only ones here. */
const at = (v: unknown): [number, number] => { const [a, b] = list(v, 2, (x) => num(x, -180, 180)); return [num(a, -90, 90), b ?? no()] }
const across = (v: unknown): TrackSeed['start'] => { const [a, b] = list(v, 2, at); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1 ? [a, b] : no() }
/** WEB-172: a track of the user's own. WEB-187: one named before a name was cleaned comes under the clean one, as its recordings and best do. */
KINDS.circuit = (r, _id, what) => {
  const c = obj(r.circuit)
  const called = name(what, 60)
  const circuit: Circuit = { name: c.name === what ? called : no(), centroid: at(c.centroid), start: across(c.start), savedAt: when(c.savedAt), ...maybe('sectors', c.sectors, (l) => list(l, 50, across)),
    ...maybe('bbox', c.bbox, (b) => { const [s, w, n, e] = list(b, 4, (x) => num(x, -180, 180)); return e === undefined ? no() : [s!, w!, n!, e] as [number, number, number, number] }),
    ...maybe('shape', c.shape, (v) => { const o = obj(v); return { lengthM: num(o.lengthM, 1, 1e5), outline: list(o.outline, 64, (p) => { const [x, y] = list(p, 2, (n) => num(n, -1e5, 1e5)); return [x!, y ?? no()] as [number, number] }) } }) }
  return { id: `circuit:${called}`, circuit }
}
// WEB-227: the corners a driver works on at a track, each with what it measured the day it was picked (store/focus.ts, WEB-210).
KINDS.focus = (r, id, what) => {
  const part = (x: unknown) => num(x, 0, 1), few = (x: unknown) => int(x, 0, 1e6), yes = (x: unknown) => (typeof x === 'boolean' ? x : no())
  const items = atLeast(1, list(r.items, MAX_ITEMS, (v): Item => { const i = obj(v); return { cid: int(i.cid, 1, CORNERS_MAX), direction: int(i.direction, -1, 1), enter: part(i.enter), exit: part(i.exit), median: num(i.median, 0, DAY_S), iqr: num(i.iqr, 0, DAY_S), ...maybe('best', i.best, (x) => num(x, 0, DAY_S)), n: few(i.n), of: few(i.of),
    fp: text(i.fp, 300, 1), date: i.date === null ? null : key(i.date, /^\d{4}-\d\d-\d\d$/), startMs: num(i.startMs, 0, FAR_MS), lapTotal: num(i.lapTotal, 1, FAR_M), rotation: int(i.rotation, -1, 1), verified: yes(i.verified), degraded: yes(i.degraded) } }))
  return { id: r.track === what ? id : no(), track: name(what, 120), items }
}
for (const k of ['like', 'cheer', 'follow', 'block', 'mute', 'rival', 'hide']) KINDS[k] = (r, id) => ({ id, ...maybe('at', r.at, when) })
const ALONE = ['profile', 'privacy', 'seen']
/** The names of all fields that a record of each kind may have, at any depth, those left out on purpose too: any other is of a newer build. Held to
 *  the types by scripts/contract/backup_check.ts, which prints what belongs here. */
export const FIELDS: Record<string, string> = {
  lap: 'across alone along at avatarSeed bestN bio by byS bytes caption commentsFor conditions createdAt demo drift durationS editedAt first fps g goal handle height holder homeTrackId honour id kart kartType kind lapTimeS laps lengthM levelS line logger maxSpeed media mentions minSpeed n name of off offRecord open openMs post poster savedByMe sectorsS session setup source speed stands state t tags telemetry timeS toRecordS trace trackId tyres vehicleClass video visibility weightFor weightKg width x y',
  recording: 'air_temp_c asked at axle by byFilm bytes cached chapter chapters chassis cold_front cold_rear colour conditions created date diary dir driver earth fastestN fastestS fileDate film first handle heat hot_front hot_rear humidity_pct id idealS kart_no key kind lapCount lapTimes lastModified lengthM lib lineMode linesAt mark marks name note notes of on out outline pressure_unit provisional rules savedAt seat sectorFrame sectorLines sectors shape sigma size sprocket_front sprocket_rear stale start startLine steadier stint sum sure t t_end title track track_temp_c trust type tyre_laps tyre_set updated v wall way x y',
  best: 'date files key laps openMs rows sessionId startMs timeS track way',
  film: 'at bare files frame id lap lapS lastModified marks name post size t took track turn who',
  profile: 'avatarSeed bio handle homeTrackId id kart name user vehicleClass',
  privacy: 'comments compare id messages privacy since visibility',
  seen: 'at id',
  track: 'by country id lengthM name outline track',
  comment: 'at atM by comment createdAt editedAt handle id mentions postId replyTo sample text',
  gone: 'at by gone id',
  report: 'about at avatarSeed bio handle homeTrackId id kart kind lap lapTimeS name note reason report text trackName vehicleClass who',
  goal: 'goal id lap setAt targetS trackId vehicleClass',
  club: 'about by club createdAt homeTrackId id name',
  member: 'id spans',
  challenge: 'by challenge closed clubId conditions endsAt id startsAt title trackId vehicleClass',
  saved: 'id on savedAt',
  tried: 'at id of',
  from: 'from id lapN',
  at: 'at id',
  focus: 'best cid date degraded direction enter exit fp id iqr items lapTotal median n of rotation startMs track verified',
  circuit: 'bbox centroid circuit id lengthM name outline savedAt sectors shape start',
}
for (const k of ['like', 'cheer', 'follow', 'block', 'mute', 'rival', 'hide']) FIELDS[k] = 'at id on'
/** Whether a record has a field, at any depth, that this build knows nothing of. */
export function strange(kind: string, v: unknown): boolean {
  const known = new Set(FIELDS[kind]!.split(' '))
  const look = (x: unknown, deep: number): boolean => typeof x === 'object' && x !== null && deep < 9 && (Array.isArray(x) ? typeof x[0] === 'object' && x.some((y) => look(y, deep + 1)) : Object.entries(x).some(([k, y]) => !known.has(k) || look(y, deep + 1)))
  return look(v, 0)
}
/** The records of the social store that a backup has, but for the laps: the kind, and the rest of the id. Null: none of them. */
export function kindOf(id: string): [kind: string, what: string] | null {
  const [, kind = '', what] = /^([a-z]+)(?::(.+))?$/.exec(id) ?? []
  return Object.hasOwn(KINDS, kind) && ALONE.includes(kind) === (what === undefined) ? [kind, what ?? ''] : null
}
export const record = (v: unknown): Rec | null => held(() => { const r = obj(v), id = ids(r.id), [kind, what] = kindOf(id) ?? no(); return KINDS[kind]!(r, id, what) as Rec })

/** One of the driver's marks (WEB-161). One that does not hold costs itself, not the recording. */
const mark = (v: unknown): OwnMark | null => held(() => {
  const m = obj(v), t = num(m.t, 0, DAY_S), end = m.t_end === null ? null : num(m.t_end, t, DAY_S)
  return { id: ids(m.id), kind: one(m.kind, ['manual']), chapter: text(m.chapter, 255, 1), t, t_end: end, type: one(m.type, TYPES), colour: one(m.colour, [...COLOURS, 'warn', 'bad']), note: text(m.note, 10_000),
    created: m.created === null ? null : key(m.created, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/) }
})

/** A text of several lines: each as any other text. */
const lines = (v: unknown): string => (typeof v === 'string' && v.length <= 2 * NOTES_MAX ? v.split(/\r?\n/).map(plainText).join('\n').slice(0, NOTES_MAX) : no())
/** WEB-172: the driver's session record. A field that does not hold costs itself: what stands was typed by hand. */
const diary = (v: unknown): Diary | undefined => {
  const d = obj(v), is: Obj = { conditions: held(() => one(d.conditions, TAGS)), pressure_unit: held(() => one(d.pressure_unit, UNITS)) }
  for (const k of TEXTS) is[k] = held(() => (k === 'notes' ? lines(d[k]) : text(d[k], TEXT_MAX)))
  for (const [k, [lo, hi]] of Object.entries({ ...NUMS, ...INTS })) is[k] = held(() => num(d[k], lo, hi))
  return tidy(is, when(d.updated)) ?? undefined
}

/** A recording: what is said of it, without the computed Session and without the way to its files, which no file can hold. */
export const recording = (v: unknown): SessionRecord | null => held(() => {
  const r = obj(v), timeS = (x: unknown) => num(x, 0, DAY_S), n = (x: unknown) => int(x, 0, 1e6), pair = (x: unknown) => { const [a, b] = list(x, 2, (k) => num(k, -FAR_M, FAR_M)); return [a ?? no(), b ?? no()] as [number, number] }
  const chapters = list(r.chapters, 1000, (x) => { const c = obj(x); return { name: text(c.name, 255, 1), size: int(c.size, 0, 1e15), lastModified: num(c.lastModified, -FAR_MS, FAR_MS) } })
  const k = text(r.key, 200, 1), lib = r.lib === undefined ? null : obj(r.lib), savedAt = when(r.savedAt), shape = lib?.shape ? obj(lib.shape) : null, line = (x: unknown) => { const l = list(x, 4, (y) => num(y, -1e7, 1e7)); return l.length === 4 ? l as [number, number, number, number] : no() }
  const frame = r.sectorFrame === undefined ? [] : list(r.sectorFrame, 3, (x) => num(x, -1e9, 1e9))
  return { id: sessionId(k, chapters[0] ?? no()) === r.id ? r.id : no(), key: k, name: text(r.name, 255, 1), date: num(r.date, -FAR_MS, FAR_MS), bytes: int(r.bytes, 0, 1e15), track: r.track === null ? null : text(r.track, 120, 1),
    lapCount: n(r.lapCount), fastestS: r.fastestS === null ? null : timeS(r.fastestS), fastestN: r.fastestN === null ? null : n(r.fastestN), lapTimes: list(r.lapTimes, 5000, timeS), chapters, savedAt, cached: false,
    ...(frame.length === 3 ? { sectorFrame: frame as [number, number, number], ...maybe('linesAt', r.linesAt, when), ...maybe('sectorLines', r.sectorLines, (l) => list(l, 50, line)), ...maybe('startLine', r.startLine, (l) => { const [a, b, c, d, sure] = list(l, 5, (y) => num(y, -1e7, 1e7)); return sure === 0 || sure === 1 ? [a!, b!, c!, d!, sure] as [number, number, number, number, 0 | 1] : no() }) } : {}),
    ...(typeof r.provisional === 'boolean' ? { provisional: r.provisional } : {}), ...(typeof r.steadier === 'boolean' ? { steadier: r.steadier } : {}), ...maybe('film', r.film, (v) => { const x = obj(v); return { at: num(x.at, -DAY_S, DAY_S), by: one(x.by, ['hand', 'clocks']), ...(typeof x.mark === 'number' ? { mark: num(x.mark, 0, DAY_S) } : {}), ...(typeof x.on === 'number' ? { on: num(x.on, 0, 8.64e15) } : {}) } }), ...maybe('lineMode', r.lineMode, (m) => key(m, /^[\w-]{1,24}$/)), ...maybe('at', r.at, (t) => text(t, 120, 1)), ...maybe('title', r.title, (t) => name(t, 60)), ...maybe('driver', r.driver, (t) => name(t, 40)), ...maybe('marks', r.marks, (l) => list(l, 10_000, mark).filter((m) => m !== null)), ...maybe('wall', r.wall, (w) => num(w, 0, FAR_MS)), ...maybe('first', r.first, when), ...maybe('out', r.out, (l) => list(l, 5000, (t) => num(t, -DAY_S, 1e7))), ...maybe('diary', r.diary, diary),
    ...maybe('sum', r.sum, (v) => { const x = obj(v); return { idealS: x.idealS === null ? null : timeS(x.idealS), trust: one(x.trust, ['', 'estimated', 'dropout']), way: int(x.way, -1, 1) } }),
    ...maybe('earth', r.earth, (v) => { const x = obj(v), by = list(x.by, 3, (y) => num(y, -1e9, 1e9)); return { by: by.length === 3 ? by as [number, number, number] : no(), sure: x.sure === 0 || x.sure === 1 ? x.sure : no(), ...maybe('start', x.start, across), sectors: list(x.sectors, 50, across) } }),
    // Its shape is laid over others point by point: as few as layouts.ts makes.
    ...(lib && lib.at === savedAt ? { lib: { at: savedAt, bytes: num(lib.bytes, 0, 1e12), wall: num(lib.wall, 0, FAR_MS), shape: shape && { lengthM: num(shape.lengthM, 1, FAR_M), outline: atLeast(2, list(shape.outline, 256, pair)) },
      ...(lib.idealS === null ? { idealS: null } : maybe('idealS', lib.idealS, timeS)), ...maybe('trust', lib.trust, (t) => one(t, ['', 'estimated', 'dropout'])), ...maybe('way', lib.way, (w) => int(w, -1, 1)),
      ...maybe('heat', lib.heat, (h) => { const o = obj(h), x = atLeast(2, list(o.x, 256, (k) => num(k, -FAR_M, FAR_M))), y = list(o.y, 256, (k) => num(k, -FAR_M, FAR_M)), v = list(o.v, 256, (k) => num(k, 0, 1000)); return y.length === x.length && v.length === x.length ? { x, y, v } : no() }) } } : {}) } as SessionRecord
})

export const best = (v: unknown): PbRecord | null => held(() => {
  const p = obj(v), row = (x: unknown): PbRow => { const r = obj(x); return { key: text(r.key, 200, 1), timeS: num(r.timeS, 0.001, DAY_S), startMs: num(r.startMs, 0, FAR_MS), way: int(r.way, -1, 1), laps: int(r.laps, 0, 1e6), ...maybe('files', r.files, (l) => list(l, 1000, (f) => text(f, 255, 1))), ...maybe('openMs', r.openMs, (o) => int(o, 1, OPEN_MOST_MS)) } }
  return { track: text(p.track, 120, 1), timeS: num(p.timeS, 0.001, DAY_S), date: num(p.date, -FAR_MS, FAR_MS), sessionId: text(p.sessionId, 300, 1), ...maybe('rows', p.rows, (r) => list(r, 20_000, row)) }
})

/** The settings of this browser, by their names in localStorage, and what each may say. */
export const SETTINGS: Record<string, RegExp> = { 'pacer.units': /^(mph|kmh)$/, 'pacer.cues': /^(cb|standard)$/, 'pacer.previews': /^off$/, 'pacer.land': /^analysis$/, 'pacer.tools': /^[01]$/, 'pacer.theme': /^(dark|light|system)$/, 'pacer.own-kart': /^[01]$/, 'pacer.follow': /^[01]$/, 'pacer.small-video': /^[01]$/, 'pacer.keys': /^[01]$/, 'pacer.quiet': QUIET_RE, 'pacer.compare-export': /^\d( \d){0,9}$/, 'pacer.export': /^\d [01] [01]$/, 'pacer.laps.cols': /^\{("(sectors|dist|entry)":(true|false),?){1,3}\}$/, 'pacer.layout': /^\{("(a|top|side|map)":\d{1,4}(\.\d{1,20})?,?){1,4}\}$/, 'pacer.compare.view': /^[a-z]{1,12}$/, 'pacer.compare.align': /^\{("[^"\\]{3,600}":\[-?[\de.-]{1,12}(,-?[\de.-]{1,12}){3}\],?){0,60}\}$/, 'pacer.chart': /^\{("(ideal|brakes|band)":(true|false),?){1,3}\}$/ }
export const setting = (v: unknown): [string, string] | null =>
  (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && Object.hasOwn(SETTINGS, v[0]) && typeof v[1] === 'string' && SETTINGS[v[0]]!.test(v[1]) ? [v[0], v[1]] : null)
/** The marks on a video without telemetry (compare/plainKept.ts). The file's name stays as it is, or the file would not be known by it again: one with signs
 *  that turn a line about is refused. A mark further round the lap is later in the video. */
export const film = (v: unknown): Kept | null => held(() => {
  const k = obj(v), marks = list(k.marks, 200, (x) => { const m = obj(x); return { id: key(m.id, /^[\w-]{1,20}$/), at: num(m.at, 0, 1), t: num(m.t, 0, FAR_M), frame: num(m.frame, 0, 60) } })
  const inOrder = [...marks].sort((a, b) => a.at - b.at)
  if (!marks.length || new Set(marks.map((m) => m.id)).size < marks.length || inOrder.some((m, i) => i && m.t < inOrder[i - 1]!.t)) no()
  return { lap: key(k.lap, /^\d{1,6}\.\d{3} \d{1,6}$/), name: key(k.name, /^[^\p{Cc}\p{Zl}\p{Zp}\u200e\u200f\u202a-\u202e\u2066-\u2069]{1,400}$/u), size: int(k.size, 0, 1e14), turn: int(k.turn, 0, 3) as 0 | 1 | 2 | 3, marks,
    ...maybe('post', k.post, (p) => key(p, /^[\w:.-]{1,120}$/)), ...maybe('who', k.who, (w) => text(w, 80, 1)), ...maybe('track', k.track, (w) => text(w, 120, 1)), ...maybe('lapS', k.lapS, (s) => num(s, 0.001, DAY_S)),
    ...maybe('took', k.took, (t) => { const [s, off] = list(t, 2, (x) => num(x, 0, DAY_S)); return [s ?? no(), off ?? no()] as [number, number] }) }
})
