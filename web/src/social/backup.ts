// Everything the user made here, in one file, and back (WEB-157): what goes in, what a restore would do, and doing it whole or not
// at all. The file's layout is backupFile.ts's and what may come out of one backupCheck.ts's; BACKUP.md says both. Nothing is sent.

import { atTracks, shaped } from '../community/shape'
import { dump, restore as putBack, takeBack, type Dump } from '../community/store'
import { SOUND_MAX } from '../talk/clock'
import { dropSounds, soundsOf, takeSounds, without } from '../talk/keep'
import { setCues, setUnits } from '../app/format'
import type { OwnMark } from '../analysis/ownMarks'
import { MOST, keyOf, read as readMarked, takeIn, type Kept } from '../compare/plainKept'
import { store as app } from '../app/store'
import { change, get, getAll, write as put, type Write } from '../store/db'
import { leavePb, sameRecording, type PbRecord, type PbRow } from '../store/pbs'
import { hasHandles, setCount, type SessionRecord } from '../store/sessions'
import { api } from './api'
import { FIELDS, LAP, SETTINGS, best, film, kindOf, lap, record, recording, setting, shown, strange, type Lap } from './backupCheck'
import { damaged, head, listOf, part, read, write, type Part } from './backupFile'
import { holding } from './clipState'
import { canWriteFiles, clipFile, removeClip, whyNoFiles } from './clipStore'
import type { FocusRec } from '../store/focus'
import type { Circuit, CircuitRec } from '../store/tracks'
import { RIVALS_MAX, type ClipFigures, type LapTelemetry, type LapTrace, type Track, type User } from './contracts'
import { refreshFeed } from './kept'
import { checkClip, checkPoster, free, trackLike } from './lapFile'
import { joinClock, readClock } from './later'
import { readKept, type Clock } from './sampleEpoch'
import { sameSetup, unweighed } from './setup'
import { ONLINE, brought, mine as whoseNow, whoseIn, type Whose } from './whose'
import { ME, TRACK_NAME_MAX, invented, type KeptGoal, type KeptPost, type LocalApi, type Rec } from './localApi'
import { told } from './mine'

type Of<K extends string> = Extract<Rec, Record<K, unknown>>
type Step = (done: number) => void
/** The online app (SRV-18): laps, people, words and messages are the server's, so of the social store only what is about recordings goes into a file or comes out
 *  of one, and the laps that wait here to be brought there. Nothing a restore does is told the server. */
const LOCAL = ONLINE ? /^(circuit|focus|track|from)(:|$)/ : null
/** Not by its field alone: the corners in focus at a track (store/focus.ts) say one too, by its name. */
const isTrack = (r: Rec): r is Of<'track'> => r.id.startsWith('track:')
/** Laps in one part, and in one transaction: some 50 KB each with their telemetry. */
const FEW = 16
/** So many bytes of records that are not laps: a season's are under one MB. So many tracks, and so many drivers of laps from files: each is held
 *  against all the others. So many things of any kind: 256 MB of the shortest would be ten million (WEB-235). And so many messages, stories, reactions and the like: all of them are read for a page of one kind (WEB-235). */
const RECS_MAX = 256e6, NEW_MAX = 2000, COMMUNITY_MAX = 100_000, THINGS_MAX = 500_000
/** What a video says that was left out of the file, or that this browser does not play. */
const LEFT_OUT = 'The video was left out of the backup.', NOT_PLAYED = "The backup's video can't be played in this browser."
/** When the last backup was made, or the one that was restored: ms, in this browser. */
const LAST = 'pacer.backup'

export const lastBackup = (): number => { try { return Number(localStorage.getItem(LAST)) || 0 } catch { return 0 } }
const made = (at: number): void => { try { localStorage.setItem(LAST, String(Math.max(at, lastBackup()))) } catch { /* storage off: there was nothing to back up */ } }

/** One backup or restore at a time in this browser. */
const alone = async <T,>(f: () => Promise<T>): Promise<T> => {
  if (!navigator.locks) return f()
  // What fails goes round the lock, as in clipState.ts's `holding`.
  const r = await navigator.locks.request('pacer-backup', { ifAvailable: true }, async (lock) => (lock ? f().then((v) => ({ v }), (e: unknown) => ({ e })) : { e: new Refused('another tab is backing up or restoring. Wait until it is done') }))
  if ('e' in r) throw r.e
  return r.v
}
/** Why it was not done, in words that end a sentence. */
export class Refused extends Error {}

// ---- what there is ---------------------------------------------------------------------------------------

/** What is counted for the reader, in this order. */
const COUNTED = { recordings: 'recording', best: 'best time', laps: 'shared lap', files: 'lap from a file', videos: 'video', comments: 'comment', goals: 'goal', community: 'message, story or comparison', clubs: 'club', challenges: 'challenge', tracks: 'track', circuits: 'saved track', focus: 'track with corners in focus', marks: 'mark', marked: 'set of marks on a video without telemetry', settings: 'setting' } as const
export type Counts = Partial<Record<keyof typeof COUNTED, number>>
const SEVERAL: Partial<Record<keyof typeof COUNTED, string>> = { files: 'laps from files', focus: 'tracks with corners in focus', community: 'messages, stories and comparisons', marked: 'sets of marks on videos without telemetry' }
/** "12 recordings, 3 best times, 1 shared lap"; '' for nothing. */
export const counted = (c: Counts): string => (Object.keys(COUNTED) as (keyof typeof COUNTED)[]).flatMap((k) => (c[k] ? [`${c[k].toLocaleString('en')} ${c[k] === 1 ? COUNTED[k] : SEVERAL[k] ?? `${COUNTED[k]}s`}`] : [])).join(', ')
const KIND: Record<string, keyof typeof COUNTED> = { comment: 'comments', goal: 'goals', club: 'clubs', challenge: 'challenges', track: 'tracks', circuit: 'circuits', focus: 'focus', like: 'marks', cheer: 'marks', follow: 'marks', block: 'marks', mute: 'marks', rival: 'marks', hide: 'marks', saved: 'marks', tried: 'marks' }
const add = (c: Counts, k: keyof typeof COUNTED | undefined, n = 1): void => { if (k && n) c[k] = (c[k] ?? 0) + n }

/** What there is to save here. The sample's laps, tracks and drivers are in no record, and what one of its drivers did (`?social-as=`) stays here. */
export interface Here { posts: KeptPost[]; recs: Rec[]; recordings: SessionRecord[]; best: PbRecord[]; settings: [string, string][]; /** The marks on videos without telemetry. */ marked: Kept[]; community: Dump; films: { name: string; file: File }[]; pictures: { name: string; file: File }[]; sounds: { id: string; bytes: Blob }[]; /** Talks whose sound can't go. */ mute: number; counts: Counts; bytes: number; filmBytes: number; /** The laps with a weight. */ weights: number }
const settings = (): [string, string][] => { try { return Object.keys(SETTINGS).flatMap((k) => { const s = setting([k, localStorage.getItem(k)]); return s ? [s] : [] }) } catch { return [] } }
/** Only what would come out of a file again. */
const marked = (): Kept[] => readMarked().flatMap((k) => film(k) ?? [])
export async function look(): Promise<Here> {
  const [all, recordings, bests] = await Promise.all([getAll<Rec>('social', IDBKeyRange.upperBound('~')), getAll<SessionRecord>('sessions'), getAll<PbRecord>('pbs')])
  const community = ONLINE ? [] : (await dump()).filter((r) => (r.v as { by?: string }).by === ME)   // WEB-204
  const gone = new Set(all.flatMap((r) => ('gone' in r ? r.id.slice(5) : [])))
  const posts = all.flatMap((r) => ('post' in r && typeof r.post.by !== 'string' && !r.post.holder ? r.post : []))
  const recs = all.filter((r) => {
    const [kind, what = ''] = kindOf(r.id) ?? []
    return kind && !(LOCAL && !LOCAL.test(r.id)) && !('by' in r && r.by !== ME) && !(kind === 'comment' && gone.has(what)) && !(kind === 'gone' && !invented(what))
  })
  const h: Here = { posts, recs, recordings, best: bests, settings: settings(), marked: marked(), community, films: [], pictures: [], sounds: (await soundsOf(ME)).filter((s) => s.bytes.size <= SOUND_MAX), mute: 0, counts: {}, bytes: 0, filmBytes: 0, weights: posts.filter((p) => p.setup?.weightKg !== undefined).length }, file = (n: string, ext: 'mp4' | 'jpg') => clipFile(n, ext).then((f) => f.getFile()).catch(() => null)
  if (canWriteFiles()) for (const { id, media } of posts) {
    const film = media?.state === 'ready' ? await file(id, 'mp4') : null, picture = media?.poster ? await file(id, 'jpg') : null
    if (film?.size) { h.films.push({ name: `${id}.mp4`, file: film }); h.filmBytes += film.size }
    if (picture?.size) { h.pictures.push({ name: `${id}.jpg`, file: picture }); h.bytes += picture.size }
  }
  h.mute = without(community, new Set(h.sounds.map((s) => s.id)))
  add(h.counts, 'recordings', recordings.length)
  add(h.counts, 'community', community.length)
  add(h.counts, 'best', bests.length)
  add(h.counts, 'settings', h.settings.length)
  add(h.counts, 'marked', h.marked.length)
  add(h.counts, 'videos', h.films.length)
  for (const p of posts) add(h.counts, p.source ? 'files' : 'laps')
  for (const r of recs) add(h.counts, KIND[kindOf(r.id)![0]])
  // The size, without making all of it: a few laps' text stands for the rest.
  const size = (v: unknown) => new Blob([JSON.stringify(v)]).size, some = posts.slice(0, 4)
  h.bytes += size(recs) + size(recordings) + size(bests) + size(community) + h.sounds.reduce((n, s) => n + s.bytes.size, 0)
  if (some.length) h.bytes += Math.round(size(await whole(some)) / some.length * posts.length)
  return h
}

/** These laps with what is kept apart from them. One that another tab deleted since is not among them. */
async function whole(posts: readonly KeptPost[]): Promise<{ post: KeptPost; telemetry?: LapTelemetry }[]> {
  const all = await Promise.all(posts.map(async (post) => {
    const [t, line] = await Promise.all([get<{ telemetry: LapTelemetry }>('social', `~tele:${post.id}`), post.trace ? null : get<{ trace: LapTrace }>('social', `~trace:${post.id}`)])
    return post.trace || line ? [{ post: line ? { ...post, trace: line.trace } : post, ...(t ? { telemetry: t.telemetry } : {}) }] : []
  }))
  return all.flat()
}

async function* pieces(h: Here, films: boolean, weights: boolean): AsyncGenerator<Blob> {
  yield head()
  const clock = readKept()   // which of the sample's held laps had come out: what is liked, saved or said may be about one (WEB-331)
  yield part('RECS', JSON.stringify([ONLINE ? ['made', Date.now(), await whoseNow()] : ['made', Date.now()], ...(clock ? [['sample', clock]] : []), ...h.settings.map((s) => ['setting', s])]))
  const rows: unknown[] = [...h.recs.map((r) => ['social', r]), ...h.recordings.map(({ dir: _, ...r }) => ['recording', { ...r, chapters: r.chapters.map(({ handle: __, ...c }) => c) }]), ...h.best.map((b) => ['best', b]), ...h.marked.map((k) => ['film', k]), ...h.community.map((r) => ['community', r])]
  for (let i = 0; i < rows.length; i += 500) yield part('RECS', JSON.stringify(rows.slice(i, i + 500)))
  const there = new Set((films ? h.films : []).map((f) => f.name.slice(0, -4)))
  for (let i = 0; i < h.posts.length; i += FEW) yield part('LAPS', JSON.stringify((await whole(h.posts.slice(i, i + FEW))).map(({ post: { media, setup: all, ...post }, ...more }) => { const setup = weights ? all : unweighed(all); return (
    { ...more, post: { ...post, ...(setup ? { setup } : {}), ...(media ? { media: there.has(post.id) || media.state === 'still' ? media : { ...media, state: 'failed', line: media.state === 'ready' ? LEFT_OUT : media.line } } : {}) } }) })))
  for (const f of [...h.pictures, ...(films ? h.films : [])]) yield part('FILE', f.file, f.name)
  for (const s of h.sounds) yield part('TALK', s.bytes, s.id)
  yield part('END ')
}
export const nameNow = (): string => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); return `Pacer backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.pacerbackup` }

/** Writes it into the file that was picked, whole or not at all: the browser puts it there once it is closed. Without one, answers it for a download. */
export const backUp = (h: Here, films: boolean, weights: boolean, to: FileSystemFileHandle | null, step: Step, signal: AbortSignal): Promise<{ bytes: number; blob: Blob | null }> => alone(async () => {
  const about = h.bytes + (films ? h.filmBytes : 0)
  let out: FileSystemWritableFileStream | null = null
  try {
    out = await to?.createWritable() ?? null
    const r = await write(pieces(h, films, weights), out, (n) => step(Math.min(1, n / about)), signal)
    await out?.close()
    if (to && (await to.getFile()).size !== r.bytes) throw new Refused('the file is not as long as what was written')
    made(Date.now())
    return r
  } catch (e) {
    await out?.abort().catch(() => {})
    // The dialog has made an empty file; one that was there before is left as it was.
    if (to && !(await to.getFile().catch(() => null))?.size) await (to as { remove?: () => Promise<void> }).remove?.().catch(() => {})
    throw e
  }
})

// ---- what a file holds ------------------------------------------------------------------------------------

export interface Held { made: number; /** Online: whose account it was made in. */ whose?: Whose; /** How far the sample's days had come. */ sample?: Clock; community: Dump; laps: Map<string, { post: KeptPost; clip?: Lap['clip'] }>; recs: Map<string, Rec>; recordings: Map<string, SessionRecord>; best: Map<string, PbRecord>; settings: Map<string, string>; marked: Map<string, Kept>; files: Map<string, Blob>; /** Of talks, by the id of the comparison, the message or the review. */ sounds: Map<string, Blob>; parts: Part[]; counts: Counts; /** Those that did not hold. */ bad: number; /** Those that are, or have in them, what this build knows nothing of: a newer one's. */ strange: number; bytes: number }
/** Kinds that no backup has, and this build knows. */
const KNOWN = ['rev', 'key', 'by', 'post']
/** Reads a file whole, but for the videos, whose bytes stay where they are. Throws `Unreadable`. */
export async function open(f: Blob, step: Step, signal: AbortSignal): Promise<Held> {
  const parts = await read(f, step, signal), h: Held = { made: 0, community: [], laps: new Map(), recs: new Map(), recordings: new Map(), best: new Map(), settings: new Map(), marked: new Map(), files: new Map(), sounds: new Map(), parts: parts.filter((p) => p.kind === 'LAPS'), counts: {}, bad: 0, strange: 0, bytes: f.size }
  if (parts.reduce((n, p) => n + (p.kind === 'RECS' ? p.size : 0), 0) > RECS_MAX) damaged()
  const first = <T,>(all: Map<string, T>, k: string, v: T) => { if (!all.has(k)) all.set(k, v) }, tracks = new Set<string>(), friends = new Set<string>()
  const lost = (kind: string, v: unknown) => { if (kind && !KNOWN.includes(kind) && (!Object.hasOwn(FIELDS, kind) || strange(kind, v))) h.strange++; else h.bad++ }
  const room = (all: Set<string>, id: string) => all.has(id) || (all.size < NEW_MAX && !!all.add(id))
  let things = 0
  const all = async (p: Part): Promise<unknown[]> => { const l = await listOf(p); if ((things += l.length) > THINGS_MAX) damaged(); return l }
  for (const p of parts) {
    signal.throwIfAborted()
    if (!['RECS', 'LAPS', 'FILE', 'TALK', 'END '].includes(p.kind)) h.strange++
    if (p.kind === 'TALK') { if (/^(an|file|ms|rv)-[\w-]{1,80}$/.test(p.name) && p.size <= SOUND_MAX && h.sounds.size < NEW_MAX) first(h.sounds, p.name, p.body()); else h.bad++ }
    if (p.kind === 'FILE') { if (/\.(mp4|jpg)$/.test(p.name) && LAP.test(p.name.slice(0, -4))) first(h.files, p.name, p.body()); else h.bad++ }
    if (p.kind === 'LAPS') for (const v of await all(p)) { const l = lap(v), by = l?.post.by; if (l && (typeof by !== 'object' || room(friends, by.id))) { const { trace: _, ...post } = l.post; first(h.laps, post.id, { post, ...(l.clip ? { clip: l.clip } : {}) }); if (strange('lap', v)) h.strange++ } else lost('lap', v) }
    if (p.kind === 'RECS') for (const v of await all(p)) {
      const [what, r] = Array.isArray(v) ? v as unknown[] : []
      if (ONLINE) {
        if (what === 'made') { const w = whoseIn((v as unknown[])[2]); if (w) h.whose = w }
        if (what === 'community' || what === 'sample' || (what === 'social' && !LOCAL!.test(String((r as { id?: unknown } | null)?.id)))) continue
      }
      if (what === 'made') { if (typeof r === 'number' && r > 0) h.made = Math.min(r, Date.now()); continue }
      if (what === 'sample') { const k = readClock(r); if (k) h.sample ??= k; else h.bad++; continue }
      if (what === 'community') { const k = shaped(r, ME); if (k === undefined) h.strange++; else if (k && h.community.length < COMMUNITY_MAX) h.community.push(k); else h.bad++; continue }
      const s = what === 'setting' ? setting(r) : null, rec = what === 'social' ? record(r) : null, drive = what === 'recording' ? recording(r) : null, b = what === 'best' ? best(r) : null, on = what === 'film' ? film(r) : null
      // A kind of its own, by the start of the id; `lost` tells one that nobody knows from one that is known and does not hold.
      const id = (r as { id?: unknown } | null | undefined)?.id, kind = what === 'social' ? (typeof id === 'string' ? /^[a-z]+(?=:|$)/.exec(id)?.[0] : undefined) ?? '' : typeof what === 'string' ? what : ''
      if (s) first(h.settings, s[0], s[1])
      else if (rec && (!isTrack(rec) || room(tracks, rec.id))) first(h.recs, rec.id, rec)
      else if (drive) first(h.recordings, drive.id, drive)
      else if (b) first(h.best, b.track, b)
      else if (on) { if (h.marked.size < MOST) first(h.marked, keyOf(on), on); else h.bad++ }
      else if (typeof what === 'string' && !['setting', 'social', 'recording', 'best', 'film'].includes(what)) h.strange++
      else if (what === 'setting') { if (Array.isArray(r) && typeof r[0] === 'string' && !Object.hasOwn(SETTINGS, r[0])) h.strange++; else h.bad++ }
      else lost(kind, r)
      if ((rec || drive || b || on) && strange(kind, r)) h.strange++
    }
  }
  add(h.counts, 'recordings', h.recordings.size)
  add(h.counts, 'community', h.community.length)
  add(h.counts, 'best', h.best.size)
  add(h.counts, 'settings', h.settings.size)
  add(h.counts, 'marked', h.marked.size)
  for (const [id, l] of h.laps) { add(h.counts, l.post.source ? 'files' : 'laps'); if (l.clip && h.files.has(`${id}.mp4`)) add(h.counts, 'videos') }
  for (const r of h.recs.values()) add(h.counts, KIND[kindOf(r.id)![0]])
  return h
}

// ---- what a restore does ------------------------------------------------------------------------------------

interface Store { recordings: SessionRecord[]; best: PbRecord[]; recs: Rec[]; settings: Map<string, string>; marked: Kept[]; /** The sample's. */ tracks: Track[]; /** Of its drivers. */ handles: string[]; /** Laps here that have lost their trace (WEB-165). */ torn: Set<string> }
export interface Plan {
  writes: Write[]; settings: [string, string][]; marked: Kept[]; counts: Counts
  /** The laps that are not here yet, and those that get a video with this. */
  laps: string[]; films: string[]
  /** What is another here than in the file, in words. */
  differ: string[]
  /** What could not be put anywhere. */
  out: number
  /** The file's tracks that are here under another id. */
  tracks: Map<string, string>
  /** Of the community's records, those that are not here yet (`preview`). */
  community: Dump
}
/** Of two bests at one track: every recording of both, and the quicker one. Null: nothing new in `b`. */
function both(a: PbRecord, b: PbRecord): PbRecord | null {
  // An older build's has no rows: its own best then stands as one, as in pbs.ts.
  const rows = (p: PbRecord): PbRow[] => p.rows ?? [{ key: p.sessionId.split(':')[0]!, timeS: p.timeS, startMs: 0, way: 0, laps: 0 }], more = rows(b).filter((r) => !rows(a).some((q) => sameRecording(r, q)))
  if (!more.length && b.timeS >= a.timeS) return null
  return { ...(b.timeS < a.timeS ? { track: a.track, timeS: b.timeS, date: b.date, sessionId: b.sessionId } : a), rows: [...rows(a), ...more] }
}

/** Decided from what is here at one moment, and so good for that moment: the page shows one, and the restore makes its own in the very transaction
 *  that keeps it. What is missing is added. What is here stays as it is, but for what the user says (`take`) the file has better. */
export function plan(here: Store, h: Held, take: boolean, films: (id: string) => boolean): Plan {
  const p: Plan = { writes: [], settings: [], marked: [], counts: {}, laps: [], films: [], differ: [], out: 0, tracks: new Map(), community: [] }, differ = new Map<string, number>()
  const now = new Map(here.recs.map((r) => ['circuit' in r ? `circuit:${shown((r as CircuitRec).circuit.name)}` : r.id, r])), mine = <K extends string>(k: K): Of<K>[] => here.recs.filter((r): r is Of<K> => k in r)
  const put = (r: Rec | object) => p.writes.push({ store: 'social', put: r })
  /** Whether to write the file's over what is here. */
  const other = (what: string): boolean => { differ.set(what, (differ.get(what) ?? 0) + 1); return take }

  // The tracks: one that is here under another id is that one, by its shape as for a lap file. A name is one track's.
  const all = [...here.tracks.filter((t) => !now.has(`track:${t.id}`)), ...here.recs.filter(isTrack).map((r) => r.track)], own = all.filter((t) => now.has(`track:${t.id}`)), to = p.tracks, known = new Set(all.map((t) => t.id))
  for (const r of h.recs.values()) if (isTrack(r)) {
    const t = r.track, was = own.find((k) => k.id === t.id), taken = (n: string) => all.some((k) => k.id !== t.id && k.name.toLowerCase() === n.toLowerCase())
    const like = was ? undefined : trackLike(t, own)
    if (like) { to.set(t.id, like.id); continue }
    const name = free(t.name, TRACK_NAME_MAX, ' ', taken)
    if (!was) { put({ id: r.id, track: { ...t, name } }); all.push({ ...t, name }); known.add(t.id); add(p.counts, 'tracks') }
    else if (shown(was.name) !== name && other('the name of a track')) { put({ id: r.id, track: { ...was, name } }); was.name = name }
  }
  const at = (id: string) => to.get(id) ?? id, home = (id: string | null) => (id !== null && known.has(at(id)) ? at(id) : null)

  // The laps.
  const laps = new Map(mine('post').map((r) => [r.post.id, r])), drivers = new Map<string, User>()
  for (const { post } of laps.values()) if (typeof post.by === 'object') drivers.set(post.by.id, post.by)
  // A driver of a lap from a file is one person on all of them: who is here stays as they are, and nobody new takes the handle of somebody
  // here, a sample driver's as little as a friend's (WEB-235).
  const me = now.get('profile') as { user: User | null } | undefined, taken = new Set([...here.handles, ...[...drivers.values()].map((u) => u.handle), me?.user?.handle])
  const by = (u: User): User => { let is = drivers.get(u.id); if (!is) { is = { ...u, handle: free(u.handle, 20, '_', (n) => taken.has(n)) }; taken.add(is.handle); drivers.set(u.id, is) } return is }
  for (const [id, { post, clip }] of h.laps) {
    const r = laps.get(id), was = r?.post, film = !!clip && h.files.has(`${id}.mp4`) && films(id), poster = h.files.has(`${id}.jpg`)
    const media: KeptPost['media'] = film ? { state: 'ready', poster, video: clip } : post.media && { state: 'failed', line: post.media.line ?? (clip ? NOT_PLAYED : LEFT_OUT), ...(poster ? { poster } : {}) }
    if (!r || !was) {
      const { media: _, by: who, trackId, ...rest } = post
      if (!ONLINE && !known.has(at(trackId))) { p.out++; continue }
      put({ id: `post:${id}`, post: { ...rest, trackId: at(trackId), ...(typeof who === 'object' ? { by: by(who) } : {}), ...(media ? { media } : {}) } })
      p.laps.push(id)
      laps.set(id, { id: `post:${id}`, post })
      add(p.counts, post.source ? 'files' : 'laps')
      if (film) { p.films.push(id); add(p.counts, 'videos') }
      continue
    }
    // Another lap under the same id is somebody's doing, not a backup of this one.
    if (was.lapTimeS !== post.lapTimeS || was.createdAt !== post.createdAt || typeof was.by !== typeof post.by) { p.out++; continue }
    // Its line and telemetry come back with it, and it is on the pages again (WEB-175).
    if (here.torn.has(id)) { put(r); p.laps.push(id); add(p.counts, post.source ? 'files' : 'laps') }
    const said = ({ caption, vehicleClass, conditions, visibility }: KeptPost) => JSON.stringify([shown(caption), vehicleClass, conditions, visibility])
    // A backup made without the weights says nothing of one that is here (WEB-283).
    const its = post.setup, kept_ = its?.weightKg === undefined && was.setup?.weightKg !== undefined ? { ...its, weightKg: was.setup.weightKg, ...(was.setup.weightFor ? { weightFor: was.setup.weightFor } : {}) } : its
    const words = (said(was) !== said(post) || !sameSetup(was.setup, kept_)) && other('a lap')
    const video = film && was.media?.state === 'failed'
    if (!words && !video) continue
    const { caption, vehicleClass, conditions, visibility, mentions, editedAt, open, first, tags } = post, { mentions: _, setup: __, ...kept } = was
    put({ ...r, post: { ...(words ? { ...kept, caption, vehicleClass, conditions, visibility, ...(kept_ ? { setup: kept_ } : {}), ...(mentions ? { mentions } : {}), ...(editedAt ? { editedAt } : {}), ...(open ? { open } : {}), ...(first ? { first } : {}), ...(tags ? { tags } : {}) } : was), ...(video ? { media: { ...media, poster: poster || !!was.media?.poster } } : {}) } })
    if (video) { p.films.push(id); add(p.counts, 'videos') }
  }
  /** Of one of these laps that is nowhere, or of the lap a sample driver answered one with. */
  const lost = (id: string) => { const own = id.replace(/^s-(?=[uf]-)/, ''); return LAP.test(own) && !laps.has(own) }

  // All the rest, each by its id.
  let rivals = mine('at').filter((r) => r.id.startsWith('rival:')).length
  for (const r of h.recs.values()) {
    const was = now.get(r.id), [kind, what] = kindOf(r.id)!, plus = (rec: object = r) => { put(rec); add(p.counts, KIND[kind]) }
    if (isTrack(r)) continue
    if (kind === 'profile') {
      const u = (r as { user: User | null }).user, mineNow = me?.user
      if (!u) continue
      const next = { ...u, homeTrackId: home(u.homeTrackId), handle: free(u.handle, 20, '_', (n) => here.handles.includes(n) || [...drivers.values()].some((d) => d.handle === n)) }
      const say = (v: User) => JSON.stringify([shown(v.name), v.handle, v.avatarSeed, v.homeTrackId, shown(v.bio), shown(v.kart ?? ''), v.vehicleClass ?? null])
      if (!me || ((!mineNow || say(next) !== say(mineNow)) && other('your profile'))) put({ id: r.id, user: next })
    } else if ('privacy' in r) {
      const mineNow = (was as Of<'privacy'> | undefined)?.privacy
      // All four rules (WEB-261). One the file says nothing of, an older build's, stays as it is here.
      const next = { ...mineNow, ...r.privacy }, told = other_('visibility', 'comments') ? 'who sees a new lap and may comment' : other_('compare', 'messages') ? 'who may compare with your laps and write to you' : ''
      function other_(...k: (keyof typeof next)[]): boolean { return !!mineNow && k.some((x) => next[x] !== mineNow[x]) }
      if (!mineNow || (told && other(told))) put({ ...r, privacy: next })
    } else if (kind === 'seen') { if ((r as { at: number }).at > ((was as { at: number } | undefined)?.at ?? 0)) put(r) }
    else if ('comment' in r) {
      if (!was) { if (lost(r.comment.postId)) p.out++; else if (!now.has(`gone:${what}`)) plus(); continue }
      if (shown((was as Of<'comment'>).comment.text) !== r.comment.text && other('a comment')) put(r)
    } else if ('goal' in r) {
      const g = r.goal, trackId = at(g.trackId), id = g.id.startsWith(`time-${g.trackId}-`) ? `time-${trackId}-${g.id.slice(6 + g.trackId.length)}` : g.id, goal: KeptGoal = { ...g, id, trackId }
      if (!known.has(trackId) || lost(g.lap ?? '')) p.out++
      else if (!now.has(`goal:${id}`)) plus({ id: `goal:${id}`, goal })
    } else if (was) {
      // WEB-184: a track saved here by other lines is timed by those: the file's are taken where the file is, and said.
      const lies = ({ start, sectors = [], centroid }: Circuit) => JSON.stringify([start, sectors, centroid])
      if ('circuit' in r && lies(r.circuit) !== lies((was as CircuitRec).circuit) && other('the lines of a saved track')) put(r)
      // WEB-227: the corners somebody works on at a track are one list: the one here, or the file's, never both.
      if (kind === 'focus' && JSON.stringify((r as unknown as FocusRec).items) !== JSON.stringify((was as unknown as FocusRec).items) && other('the corners in focus at a track')) put(r)
    }
    else if ('club' in r) plus({ ...r, club: { ...r.club, homeTrackId: home(r.club.homeTrackId) } })
    else if ('challenge' in r) { if (known.has(at(r.challenge.trackId))) plus({ ...r, challenge: { ...r.challenge, trackId: at(r.challenge.trackId) } }); else p.out++ }
    else if (kind === 'at') { const t = (r as unknown as { at: string }).at; if (known.has(at(t))) put({ id: r.id, at: at(t) }) }
    else if (kind === 'follow' || kind === 'rival') {
      // Somebody blocked here is not followed again; and there are so many rivals and no more.
      if (now.has(`block:${what}`) || (kind === 'rival' && rivals >= RIVALS_MAX)) { p.out++; continue }
      if (kind === 'rival') rivals++
      plus()
    } else if (kind === 'block') {
      const ties = [`follow:${what}`, `rival:${what}`].filter((id) => now.has(id))
      if (ties.length && !other('somebody you blocked')) continue
      for (const id of ties) p.writes.push({ store: 'social', del: id })
      plus()
    } else if (['like', 'saved', 'tried', 'from'].includes(kind) && lost(kind === 'tried' ? what.slice(what.indexOf(':') + 1) : what)) p.out++
    else plus()
  }

  // The recordings: their files are found again when they are opened. What the user said of one that is here is added where nothing was said.
  const drives = new Map(here.recordings.map((r) => [r.id, r]))
  for (const [id, r] of h.recordings) {
    const was = drives.get(id)
    if (!was) { p.writes.push({ store: 'sessions', put: r }); add(p.counts, 'recordings'); continue }
    const set: Partial<SessionRecord> = {}, lines = (s: SessionRecord) => JSON.stringify([s.sectorLines ?? [], s.sectorFrame, s.startLine ?? null, s.earth ?? null])
    if (r.title && r.title !== was.title && (!was.title || other('the name of a recording'))) set.title = r.title
    const moved = !!(r.sectorFrame || r.earth) && lines(r) !== lines(was) && (!(was.sectorFrame || was.earth) || other('the lines of a recording'))
    if (r.driver && !was.driver) set.driver = r.driver
    if (r.lineMode && !was.lineMode) set.lineMode = r.lineMode
    if (r.steadier && was.steadier === undefined) set.steadier = true
    const wrote = (d: SessionRecord['diary']) => JSON.stringify(d && Object.entries(d).filter(([k]) => k !== 'updated').map(([k, v]) => [k, typeof v === 'string' ? shown(v) : v]).sort())
    if (r.diary && wrote(r.diary) !== wrote(was.diary) && (!was.diary || other('the session record of a recording'))) set.diary = r.diary
    if (r.marks?.length) {
      // The driver's own marks, each by its id: one that is missing here is added.
      const all = new Map((was.marks ?? []).map((m) => [m.id, m])), say = (m: OwnMark) => JSON.stringify([m.chapter, m.t, m.t_end, m.type, m.colour, shown(m.note)])
      let anyNew = false
      for (const m of r.marks) { const mine = all.get(m.id); if (!mine || (say(mine) !== say(m) && other('a mark on a recording'))) { all.set(m.id, m); anyNew = true } }
      if (anyNew) set.marks = [...all.values()]
    }
    // Only a new scan takes the lines: where the files are linked, the next opening is one. Elsewhere the computed Session is all there is, and
    // stays, and with it the laps the library shows, until the files are chosen again.
    const anew = moved && was.cached && hasHandles(was)
    if (moved) Object.assign(set, { sectorLines: r.sectorLines, sectorFrame: r.sectorFrame, startLine: r.startLine, earth: r.earth, linesAt: Date.now() }, anew || !was.cached ? { lapCount: r.lapCount, fastestS: r.fastestS, fastestN: r.fastestN, provisional: r.provisional, lapTimes: r.lapTimes, sum: r.sum, lib: r.lib } : {})
    if (Object.keys(set).length) p.writes.push({ store: 'sessions', put: { ...was, ...set, ...(anew ? { cached: false } : {}) } }, ...(anew ? [{ store: 'cache' as const, del: id }] : []))
  }
  const bests = new Map(here.best.map((b) => [b.track, b]))
  for (const [track, b] of h.best) { const was = bests.get(track), next = was ? both(was, b) : b; if (next) { p.writes.push({ store: 'pbs', put: next }); add(p.counts, 'best') } }
  for (const [k, v] of h.settings) { const was = here.settings.get(k); if (was === v || (was !== undefined && !other('a setting'))) continue; p.settings.push([k, v]); add(p.counts, 'settings') }
  // None that is here makes way for one out of the file.
  const sets = new Map(here.marked.map((k) => [keyOf(k), k]))
  for (const [id, k] of h.marked) {
    const was = sets.get(id), say = (x: Kept) => JSON.stringify([x.turn, [...x.marks].sort((a, b) => a.at - b.at)])
    if (was ? say(was) === say(k) || !other('the marks on a video without telemetry') : sets.size >= MOST) { if (!was) p.out++; continue }
    sets.set(id, k)
    p.marked.push(k)
    add(p.counts, 'marked')
  }
  p.differ = [...differ].map(([what, n]) => (n === 1 ? what : `${n} × ${what}`))
  return p
}

const STORES = ['sessions', 'cache', 'pbs', 'social'] as const, READS: [('sessions' | 'pbs' | 'social'), IDBKeyRange | null][] = [['sessions', null], ['pbs', null], ['social', IDBKeyRange.upperBound('~')]]
/** What is here and in no record of the user's: the tracks, and the handles of the sample drivers. */
interface There { tracks: Track[]; handles: string[] }
const there = async (): Promise<There> => {
  if (ONLINE) return { tracks: [], handles: [] }
  const a = api as LocalApi, tracks = await api.tracks(), s = await a.state(), own = new Set([ME, ...s.friends.map((u) => u.id)]); return { tracks, handles: s.people.flatMap((u) => (own.has(u.id) ? [] : u.handle)) } }
const store = (t: There, recordings: SessionRecord[], bests: PbRecord[], recs: Rec[], torn: Set<string>): Store => ({ recordings, best: bests, recs, ...t, torn, settings: new Map(settings()), marked: marked() })
/** Of the file's laps, those that are here without a trace. */
async function tornOf(h: Held): Promise<Set<string>> {
  const ids = [...h.laps.keys()], torn = new Set<string>()
  if (ids.length) await change(['social'], [['social', IDBKeyRange.bound('post:', 'post;')], ...ids.map((id) => ['social', `~trace:${id}`, 'count'] as ['social', string, 'count'])], (posts: { post: KeptPost }[], ...n: number[]) => {
    const bare = new Set(posts.flatMap(({ post }) => (post.trace ? [] : post.id)))
    ids.forEach((id, i) => { if (!n[i] && bare.has(id)) torn.add(id) })
    return []
  })
  return torn
}
export async function preview(h: Held, take: boolean, torn?: Set<string>): Promise<Plan> {
  const [t, a, b, c, d] = await Promise.all([there(), getAll<SessionRecord>('sessions'), getAll<PbRecord>('pbs'), getAll<Rec>('social', IDBKeyRange.upperBound('~')), dump()])
  const keeps = !(await whyNoFiles()), p = plan(store(t, a, b, c, torn ?? await tornOf(h)), h, take, () => keeps), has = new Set(d.map((r) => `${r.c} ${r.v.id}`))
  // A duel is at a track, as a club's days, corners and notes are, and that may be here under another id (WEB-261).
  p.community = h.community.filter((r) => !has.has(`${r.c} ${r.v.id}`)).map((r) => ({ c: r.c, v: atTracks(r.v, p.tracks) }))
  add(p.counts, 'community', p.community.length)
  return p
}

/** What a restore has put down before the records that make it seen: were the page closed then, the next one clears it away. */
interface Staged { id: string; laps: string[]; files: string[] }
const STAGED = '~restoring'
async function undo({ laps, files }: Staged): Promise<void> {
  const posts = new Map(await Promise.all([...new Set([...laps, ...files.map((f) => f.slice(0, -4))])].map(async (id) => [id, (await get<{ post: KeptPost }>('social', `post:${id}`))?.post] as const)))
  for (const f of files) { const [id, ext] = [f.slice(0, -4), f.slice(-3)], m = posts.get(id)?.media; if (ext === 'mp4' ? m?.state !== 'ready' : !m?.poster) await removeClip(id, ext) }
  await put([...laps.filter((id) => !posts.get(id)).flatMap((id): Write[] => [{ store: 'social', del: `~tele:${id}` }, { store: 'social', del: `~trace:${id}` }, { store: 'social', del: `~clock:${id}` }]), { store: 'social', del: STAGED }])
}
/** After a page that was closed half-way through a restore; nothing while one is under way. */
export const tidy = (): Promise<void> => alone(async () => { const s = await get<Staged>('social', STAGED); if (s) await undo(s) }).catch(() => {})

/** All of it or nothing. Traces, telemetry and videos go first, where nothing shows them (and so past `commit`, as inOut.ts's `setApart`), a few at a time; then every record in one transaction. */
export const restore = (h: Held, take: boolean, step: Step, signal: AbortSignal): Promise<Plan & { unplayed: number; /** Why its videos stayed out, where this browser can keep none. */ none: string | null; /** Talks that came without their sound. */ mute: number }> => alone(async () => {
  const left = await get<Staged>('social', STAGED)
  if (left) await undo(left)
  const here = await there(), days = readKept(), torn = await tornOf(h), first = await preview(h, take, torn), wanted = new Set(first.laps), unplayed = new Set<string>(), none = await whyNoFiles()
  const files = first.films.map((id) => `${id}.mp4`).concat([...first.laps.filter((id) => !torn.has(id)), ...first.films].map((id) => `${id}.jpg`).filter((n, i, all) => h.files.has(n) && all.indexOf(n) === i && !none))
  const bytes = files.reduce((n, f) => n + h.files.get(f)!.size, 0) + [...h.sounds.values()].reduce((n, b) => n + b.size, 0) + 1, { quota, usage } = await navigator.storage?.estimate?.().catch(() => null) ?? {}
  if (quota !== undefined && quota - (usage ?? 0) < bytes) throw new DOMException('no room', 'QuotaExceededError')
  const staged: Staged = { id: STAGED, laps: first.laps, files }
  let more: Dump = []
  const heard: string[] = []
  try {
    await put([{ store: 'social', put: staged }])
    for (const p of h.parts) {
      const ops: Write[] = []
      signal.throwIfAborted()
      if (wanted.size) for (const v of await listOf(p)) { const l = lap(v); if (!l || !wanted.delete(l.post.id)) continue; ops.push({ store: 'social', put: { id: `~trace:${l.post.id}`, trace: l.post.trace } }, { store: 'social', del: `~clock:${l.post.id}` }, ...(l.telemetry ? [{ store: 'social' as const, put: { id: `~tele:${l.post.id}`, telemetry: l.telemetry } }] : [])) }
      await put(ops)
    }
    let done = 0
    for (const f of files) {
      signal.throwIfAborted()
      const b = h.files.get(f)!, id = f.slice(0, -4), film = f.endsWith('mp4')
      // As a lap file's: a picture and at most a sound, and it plays.
      if (await (film ? checkClip(b, h.laps.get(id)!.clip as ClipFigures) : checkPoster(b)).then(() => true, () => false)) {
        const save = async () => { await b.stream().pipeTo(await (await clipFile(id, film ? 'mp4' : 'jpg', true)).createWritable(), { signal }) }
        await holding(id, save)
      } else if (film) unplayed.add(id)
      else h.files.delete(f)
      step((done += b.size) / bytes)
    }
    signal.throwIfAborted()
    // Of another database, so before the one transaction that decides (WEB-261): no room for these, and nothing else has changed yet.
    more = await putBack(first.community)
    await takeSounds(ME, h.sounds, more, heard)
    let kept = first
    // Through the one way that open pages and other tabs hear of (localApi.ts).
    await (ONLINE ? change : (api as LocalApi).commitAll.bind(api))([...STORES], READS, (a: SessionRecord[], b: PbRecord[], c: Rec[]) => {
      kept = plan(store(here, a, b, c, torn), h, take, (id) => !none && !unplayed.has(id))
      // Another tab may have taken in, or deleted, one of the laps meanwhile: its telemetry or its video would be missing.
      if (kept.laps.join() !== first.laps.join() || kept.films.some((id) => !first.films.includes(id))) throw new Refused('another tab changed the same laps. Try again')
      return [...kept.writes, { store: 'social', del: STAGED }]
    })
    for (const [k, v] of kept.settings) { try { localStorage.setItem(k, v) } catch { /* for as long as the page is open */ } if (k === 'pacer.units') setUnits(v === 'mph'); else if (k === 'pacer.cues') setCues(v === 'cb') }
    if (kept.marked.length && !takeIn(kept.marked)) delete kept.counts.marked
    if (kept.settings.length) {
      dispatchEvent(new Event('pacer-units'))
      app.set({ late: (app.get().late ?? 0) + 1 })   // an open recording's panels are drawn again, as after a choice on Me (WEB-177)
    }
    dispatchEvent(new Event('pacer-marks'))   // an open recording's marks are read again (app/myMarks.ts)
    made(h.made)
    if (ONLINE && h.whose) brought(h.whose)
    if (h.sample && days) { joinClock(h.sample, days, Date.now()); (api as LocalApi).anew() }
    add(kept.counts, 'community', more.length)
    const drives = await getAll<SessionRecord>('sessions')
    setCount(drives.length)
    for (const r of drives) if (r.driver && r.track) await leavePb(r, r.track).catch((e) => console.warn('[backup]', e))   // of before it was said, or of a browser where it was not: somebody else's is no best of one's own
    refreshFeed()
    told()
    return { ...kept, unplayed: unplayed.size, none: none && [...h.files.keys()].some((f) => f.endsWith('mp4')) ? none : null, mute: without(more, new Set(heard)) }
  } catch (e) {
    await takeBack(more).catch(() => {})
    await dropSounds(...heard).catch(() => {})
    await undo(staged).catch((why) => console.warn('[backup] left for the next start:', why))
    throw e
  }
})
