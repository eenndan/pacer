// What a backup keeps of the store (WEB-164): one record of every kind the app writes, with every field its type has, and what of them a
// restore leaves out on purpose, with the reason. `Full` makes `npm run typecheck` fail at a new field until it stands here; then
// `npm run check` (backup_check.ts) fails until backupCheck.ts takes it or `LEFT` says why not. A new kind is found by
// `npm run contract`, which puts every record its cases left in the store through `lostOf` (page.ts).

import { COLOURS, TYPES } from '../../src/analysis/ownMarks'
import type { Kept } from '../../src/compare/plainKept'
import type { SessionRecord } from '../../src/store/sessions'
import type { PbRecord } from '../../src/store/pbs'
import type { FocusRec } from '../../src/store/focus'
import type { Circuit } from '../../src/store/tracks'
import type { LapTelemetry, LapTrace, SessionLap, User } from '../../src/social/contracts'
import { best, film, kindOf, lap, record, recording } from '../../src/social/backupCheck'
import { ME, invented, type KeptChallenge, type KeptClub, type KeptComment, type KeptGoal, type KeptMedia, type KeptPost, type Rec, type Span } from '../../src/social/localApi'

/** All of `T`, whatever may be absent or null in it. */
export type Full<T> = T extends FileSystemHandle ? object : T extends readonly unknown[] ? { [K in keyof T]: Full<T[K]> } : T extends object ? { [K in keyof T as K extends 'byFile' ? never : K]-?: Full<NonNullable<T[K]>> } : T
/** A field that a member of the union `Rec` has, for each: a new shape of record has a new one. */
type Field<R = Rec> = R extends unknown ? keyof R : never

const AT = Date.UTC(2026, 5, 1), N = 101, S = 50, R = 100, at = (f: (q: number) => number) => Array.from({ length: N }, (_, i) => f(i / (N - 1)))
const line: Full<LapTrace> = { lengthM: 2 * Math.PI * R, t: at((q) => q * S), speed: at(() => 12), x: at((q) => R * Math.cos(2 * Math.PI * q)), y: at((q) => R * Math.sin(2 * Math.PI * q)), minSpeed: 12, maxSpeed: 12, logger: true, openMs: 400, drift: Array.from({ length: 66 }, (_, i) => i - 30) }
const telemetry: Full<LapTelemetry> = { ...line, g: { across: at(() => 0.5), along: at(() => 0.1), source: 'gps' } }
const user = (id: string): Full<User> => ({ id, handle: 'anna_oz', name: 'Anna', avatarSeed: 7, homeTrackId: 'u-track', bio: 'Karts', vehicleClass: 'Junior', kart: 'Blue' })
const mentions = [{ handle: 'bo', id: 's-1', at: AT }]
const laps: Full<SessionLap>[] = [{ n: 1, timeS: S + 1, sectorsS: [17, 17, 17], off: true }, { n: 2, timeS: S, sectorsS: [17, 17, 16], off: true }]
const media: Full<KeptMedia> = { state: 'ready', line: 'It said this.', poster: true, video: { bytes: 9, width: 320, height: 180, durationS: S, fps: 30, t: line.t } }
/** `by` and `source`: of a lap out of a file. */
const post: Full<KeptPost> = { id: 'f-1', trackId: 'u-track', lapTimeS: S, createdAt: AT, vehicleClass: 'Junior', conditions: 'Dry', setup: { kartType: 'Gearbox', tyres: { n: 3, of: 'sessions' }, weightKg: 162.5, weightFor: 'followers' }, caption: 'Late', visibility: 'public', sectorsS: [S / 3, S / 3, S / 3], trace: line, media, session: { bestN: 2, laps },
  mentions, editedAt: AT, first: 'Senior', tags: [[AT, 'Senior', 'Wet']], source: 'file', demo: true, by: user('f:bo:1'), holder: 's-1', open: [AT, AT],
  savedByMe: true, goal: 'x', honour: { kind: 'best', byS: 1, stands: true, levelS: 1 }, levelS: 1, openMs: 400, toRecordS: 1, alone: true, commentsFor: 'nobody', offRecord: 1 }
const comment: Full<KeptComment> = { id: '3f2b8c1e-aaaa', postId: 'f-1', text: 'Brake', createdAt: AT, atM: 5, replyTo: 'c', mentions, editedAt: AT, sample: true }
const goal: Full<KeptGoal> = { id: 'time-u-track-Junior-45000', trackId: 'u-track', vehicleClass: 'Junior', targetS: 45, setAt: AT, lap: 'f-1' }
const club: Full<KeptClub> = { name: 'Club', about: 'On Sundays', homeTrackId: 'u-track', createdAt: AT, by: ME }, spans: Full<Span>[] = [[AT, AT]]
const challenge: Full<KeptChallenge> = { title: 'June', trackId: 'u-track', vehicleClass: 'Junior', conditions: 'Dry', clubId: 'c', startsAt: AT, endsAt: AT + 9e6, by: ME, closed: true }
const circuit: Full<Circuit> = { name: 'Our field', centroid: [50, 14], bbox: [49.9, 13.9, 50.1, 14.1], start: [[50, 14], [50.0001, 14]], sectors: [[[50, 14.001], [50.0001, 14.001]]], shape: { lengthM: 800, outline: [[0, 0], [100, 0], [100, 100]] }, savedAt: AT }
const focus: Full<FocusRec> = { id: 'focus:Our field', track: 'Our field', items: [{ cid: 3, direction: -1, enter: 0.2, exit: 0.3, median: 4.2, best: 3.9, iqr: 0.1, n: 9, of: 10, fp: 'GX010001:9:5', date: '2026-06-01', startMs: AT, lapTotal: 900, rotation: 1, verified: true, degraded: true }] }
const mark = (id: string) => ({ id, at: AT, on: false as const })

const SOCIAL = {
  profile: { id: 'profile', user: user(ME) }, privacy: { id: 'privacy', privacy: { visibility: 'followers', comments: 'nobody', compare: 'followers', messages: 'nobody' }, since: AT }, seen: { id: 'seen', at: AT },
  track: { id: 'track:u-track', track: { id: 'u-track', name: 'Bowl', country: 'Czechia', lengthM: line.lengthM, outline: line.x.map((x, i): [number, number] => [x, line.y[i]!]) }, by: ME },
  comment: { id: 'comment:3f2b8c1e-aaaa', comment, by: ME }, gone: { id: 'gone:~f-1-1', gone: 'f-1', by: ME, at: AT },
  report: { id: 'report:club:c', report: { id: 'club:c', kind: 'club', reason: 'Spam', note: 'Sells tyres', at: AT, who: user('s-1'), lap: { id: 's1', trackName: 'Bowl', lapTimeS: S }, about: { id: 'c', name: 'Club' }, text: 'Rude' } },
  goal: { id: `goal:${goal.id}`, goal }, club: { id: 'club:c', club }, member: { id: 'member:c', spans }, challenge: { id: 'challenge:h', challenge },
  saved: { id: 'saved:s1', savedAt: AT, on: false }, tried: { id: 'tried:2:f-1', at: AT, of: 9 }, from: { id: 'from:f-1', from: 'abc', lapN: 3 }, at: { id: 'at:abc', at: 'u-track' }, circuit: { id: 'circuit:Our field', circuit }, focus,
  like: mark('like:s1'), cheer: mark('cheer:sc1'), follow: mark('follow:s-1'), block: mark('block:s-1'), mute: mark('mute:s-1'), rival: mark('rival:s-1'), hide: mark('hide:club:c'),
} satisfies Record<string, object>
const drive: Full<SessionRecord> = { id: 'GX010001:9:5', key: 'GX010001', name: 'GX010001.MP4', date: AT, bytes: 9, track: 'Bowl', at: 'Bowl', lapCount: 1, fastestS: S, fastestN: 1, lapTimes: [S], provisional: false, chapters: [{ name: 'GX010001.MP4', size: 9, lastModified: 5, handle: {}, fileDate: 6 }], dir: {}, savedAt: AT, cached: true,
  sectorLines: [[1, 2, 3, 4]], sectorFrame: [50, 14, 0], linesAt: AT, startLine: [5, 6, 7, 8, 1], earth: { by: [50, 14, 1], start: [[50, 14], [50.0001, 14]], sure: 1, sectors: [[[50, 14.001], [50.0001, 14.001]]] }, sum: { idealS: S - 1, trust: 'estimated', way: 1 }, lineMode: 'accel', steadier: true, out: [12.5], rules: 1, asked: 1, stale: 1, film: { at: -7.5, by: 'hand', mark: 61.2, on: 1_767_200_000_000 }, byFilm: { of: 'x', t: [1], stint: [0], sigma: [0], at: [1], sure: [true], on: true }, title: 'Tuesday', driver: 'Pavel', first: 1_790_000_000_000, wall: AT, marks: [{ id: 'm1', kind: 'manual', chapter: 'GX010001.MP4', t: 5, t_end: 6, type: TYPES[0]!, colour: COLOURS[0]!, note: 'Late', created: '2026-06-01T10:00:00' }], lib: { at: AT, bytes: 9, wall: AT, shape: { lengthM: 9, outline: [[0, 0], [1, 1]] }, heat: { x: [0, 1], y: [0, 1], v: [9, 9] }, idealS: S - 1, trust: 'estimated', way: -1 },
  diary: { conditions: 'mixed', kart_no: '12', air_temp_c: 24.5, track_temp_c: 38, humidity_pct: 41, tyre_set: 'MG Yellow #3', tyre_laps: 42, pressure_unit: 'bar', cold_front: 0.7, cold_rear: 0.75, hot_front: 1, hot_rear: 1.05, chassis: 'OTK 401R', sprocket_front: 11, sprocket_rear: 82, axle: 'H', seat: '5 mm back', notes: 'Late into C3', updated: AT } }
const pb: Full<PbRecord> = { track: 'Bowl', timeS: S, date: AT, sessionId: drive.id, rows: [{ key: 'GX010001', timeS: S, startMs: AT, way: 1, laps: 2, files: ['GX010001.MP4'], openMs: 400 }] }
const marked: Full<Kept> = { lap: '50.000 900', name: 'Bo\u202fon board.mov', size: 9, turn: 1, marks: [{ id: 'start', at: 0, t: 1.5, frame: 0.04 }, { id: 'c3', at: 0.4, t: 21.5, frame: 0.04 }], post: 's-1', who: 'Ann', track: 'Bowl', lapS: S, took: [S + 1, 0.14], files: [{ name: 'on board.mov', size: 9, lastModified: 5 }], bare: true }
export const SAMPLES: Record<string, object> = { lap: { post, telemetry }, recording: drive, best: pb, film: marked, ...SOCIAL }

const OF_READER = 'made for whoever reads it, never kept', SAMPLE = "a sample driver's, of `?social-as=`", MINE = 'whose is not said in the file: the user\'s'
/** The fields that are left out, by their path in a record of the kind. */
export const LEFT: Record<string, Record<string, string>> = {
  lap: { 'post.setup.weightFor': 'of a lap out of a file: whom its driver shows the weight to is not told (WEB-283)', 'post.levelS': 'worked out again from its trace, not believed from a file', 'post.openMs': 'goes with its trace', 'post.media.video': 'comes back as `clip`, and is kept once the video is there and plays', 'post.holder': SAMPLE, 'post.savedByMe': OF_READER, 'post.goal': OF_READER, 'post.honour': OF_READER, 'post.toRecordS': OF_READER, 'post.alone': OF_READER, 'post.commentsFor': OF_READER, 'post.offRecord': OF_READER,
    'post.by.vehicleClass': 'a lap file has none of its driver', 'post.by.kart': 'a lap file has none of its driver', 'post.by.homeTrackId': 'a lap file has none of its driver' },
  recording: { byFilm: 'read off the film again, which has to be there anyway (SRV-48)', rules: 'its laps are read from the files again, by the rules of then (SRV-100)', asked: 'they are read by the rules of then (SRV-100)', stale: 'found out again when they are (SRV-100)', 'chapters.handle': 'no file can hold a way to another', 'chapters.fileDate': 'of the file that way leads to, and goes with it (SRV-100)', dir: 'no file can hold a way to another' },
  film: { files: 'the copies of them in this browser, which no backup has', bare: 'that such a copy was taken out' },
  comment: { 'comment.sample': OF_READER, by: MINE }, track: { by: MINE },
  ...Object.fromEntries(['saved', 'like', 'cheer', 'follow', 'block', 'mute', 'rival', 'hide'].map((k) => [k, { on: 'says that a sample driver took it back; the user\'s own record is deleted instead' }])),
}
/** The kinds that are in no backup, by the start of the id. */
export const LEFT_KINDS: Record<string, string> = { rev: 'the mark of the last change, of this browser alone', key: 'which request was answered already', by: SAMPLE, '~restoring': 'what a restore has put down so far', '~clock': 'a copy of a column of its telemetry, made again when it is asked for (WEB-195)', '~tele': 'with its lap', '~trace': 'with its lap' }
/** The names in localStorage that are in a backup as records of a kind, and not as a setting. */
export const AS_RECORDS: Record<string, string> = { 'pacer.compare.films': 'film' }
/** The names in localStorage that are in no backup. */
export const LEFT_SETTINGS: Record<string, string> = { 'pacer.film': 'where a film was put by hand, on its way into the record of its recording, which is in a backup (SRV-103)', 'pacer.lines': 'sector lines on their way into the record of their recording, which is in a backup: some tenths of a second (SRV-97)', 'pacer.plain.name': 'the name last put into a film of both, to be changed before the next (SRV-104)', 'pacer.lap.seen': 'which lap was looked at last, for as long as the tab is open (SRV-104)', 'pacer.line.slow': 'that the line here was a slow one the last time (SRV-99)', 'pacer.pace': 'how fast this machine made its last film (SRV-100)', 'pacer.films.lone': 'which kept films have no recording any more (SRV-100)', 'pacer.pace.upright': 'how fast it made its last upright clip (SRV-100)', 'pacer.away': 'that they are away until a day: put back later, or by somebody else, it would silence who is there', 'pacer.left': 'the page one left in the app on a home screen: of this device, and for twelve hours', 'pacer.place': 'where on the page one was as a new version came: used at once, and gone', 'pacer.opening': 'what this tab was reading when it was thrown away: said once, and gone', 'pacer.asked': 'under which key a draft was last sent, so that it is not there twice: of no use once it was answered', 'pacer.day.aside': 'days put aside on Home: a day is told of there for three days at most', 'pacer.thanked': 'whom a debrief here has thanked already: a second thanks is the same message', 'pacer.hi': 'that the first-visit card was seen here: another browser may show it once more', 'pacer.pictures': 'which two pictures Home opened with, to have them ready: found again at the next visit', 'pacer.watch': 'how Watch is looked at: of this device', 'pacer.places': "whether others' comments come up over a playing lap here: this browser's own view", 'pacer.compare.view': 'how two videos stand: chosen again in a press', 'pacer.compare.channels': "Compare's charts: chosen again in a press", 'pacer.compare.axis': "Compare's charts by distance or time: chosen again in a press", 'pacer.compare.recent': 'the last comparisons, a list of links', 'pacer.sampleWorld': "how far the sample's days have come: in the file as a row of its own ('sample'), joined with what is here (later.ts joinClock)", 'pacer.visit': 'when Home was last looked at here: another browser has its own last visit', 'pacer.recent': 'how many recordings there are: counted anew', 'pacer.export-studio': "the Export dialog's last choices: made again in a press", 'pacer.backup': 'when the last backup was made: the file says when it was', 'pacer.analysis-draft': 'a comparison not posted yet: of this tab' }
/** Here only to be held against the types: every field of `Rec`. */
export const ALL: Record<Field, 1> = { id: 1, user: 1, post: 1, track: 1, by: 1, comment: 1, gone: 1, at: 1, telemetry: 1, trace: 1, clock: 1, key: 1, of: 1, report: 1, privacy: 1, since: 1, savedAt: 1, goal: 1, club: 1, spans: 1, challenge: 1, on: 1, rev: 1, log: 1, circuit: 1 }

/** The paths of all fields in `v`; a list's are those of what is in it. */
export function paths(v: unknown, up = '', out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) { if (typeof x === 'object') paths(x, up, out) }
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (x !== undefined && x !== null) { out.add(up + k); paths(x, `${up}${k}.`, out) }
  return out
}
const RESTORED: Record<string, (v: unknown) => object | null> = { lap: (v) => { const l = lap(v); return l && { ...l, telemetry: l.telemetry, post: l.post } }, recording, best, film }
/** What of `v`, a record of the kind, a restore would lose and `LEFT` says nothing of; '' alone: all of it. */
export function lostIn(kind: string, v: object): string[] {
  const got = (RESTORED[kind] ?? record)(v), left = Object.keys(LEFT[kind] ?? {})
  if (!got) return ['']
  const there = paths(got)
  return [...paths(v)].filter((p) => !there.has(p) && !left.some((l) => p === l || p.startsWith(`${l}.`)))
}
/** The same of everything in a store, by `<store> <key>`: a line for each thing that would be lost. */
export function lostOf(all: Record<string, unknown>): string[] {
  const out: string[] = [], look = (what: string, kind: string, v: object) => { for (const p of lostIn(kind, v)) out.push(`${what}: ${p ? `its ${p}` : 'all of it'}`) }
  for (const [at, r] of Object.entries(all) as [string, any][]) {
    const [store, id] = [at.slice(0, at.indexOf(' ')), at.slice(at.indexOf(' ') + 1)], kind = id.split(':')[0]!
    if (store === 'cache' || (store === 'social' && Object.hasOwn(LEFT_KINDS, kind))) continue
    if (store === 'sessions') look(at, 'recording', r)
    else if (store === 'pbs') look(at, 'best', r)
    // The driver of shapes.ts's f-115: no build wrote such an id, which has been `f:<handle>:<name>` since the first lap file.
    else if (r.post?.by?.id === 'x-115') continue
    else if (kind === 'post') { if (typeof r.post.by !== 'string' && !r.post.holder) { const has = (k: string) => (all[`social ~${k}:${r.post.id}`] as any)?.[k === 'tele' ? 'telemetry' : k]; look(at, 'lap', { post: { ...r.post, trace: r.post.trace ?? has('trace') }, telemetry: has('tele') }) } }
    else if (!kindOf(id)) out.push(`${at}: a kind that backupCheck.ts does not know`)
    else if (!(r.by && r.by !== ME) && !(kind === 'gone' && !invented(r.id.slice(5)))) look(at, kind, r)
  }
  return out
}
/** Each kind's field names, as `FIELDS` has to have them. */
export const names = (v: object): string => [...new Set([...paths(v)].map((p) => p.slice(p.lastIndexOf('.') + 1)))].sort().join(' ')
