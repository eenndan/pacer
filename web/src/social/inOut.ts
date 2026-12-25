// What comes into the store from outside and what goes from it for good, with the files that belong to it (WEB-134): a lap out of a
// file (WEB-115), a lap deleted, words whose undo has passed, and the clean-up after a page that was closed half-way. Its own
// chunk: Home only reads.

import { asked } from '../compare/level'
import { collection, wipe } from '../community/store'
import { settle } from '../store/card'
import { reader } from '../community/reader'
import { SOUNDS, dropOwnSounds, sweepTalks } from '../talk/keep'
import { change, get, getAll } from '../store/db'
import { sessionOf } from './checks'
import { LOCK, holding, release } from './clipState'
import { canWriteFiles, clipFile, clipNames, isSampleFile, removeClip, whyNoFiles } from './clipStore'
import { SocialError, type LapFiles, type LapPost, type SessionLaps, type SharedLap, type Track } from './contracts'
import { ME, TRACK_NAME_MAX, has, type KeptMedia, type KeptPost, type LocalApi, type Op, type Rec, type State } from './localApi'
import { sectorsOf } from './maths'

/** What friends sent: asked for before anything is deleted, so that where it does not load nothing is (WEB-299: Home does without it). */
const theirs = async () => ({ ...await import('../friends/letters'), ...await import('../friends/talks') })

export async function importPost(a: LocalApi, given: SharedLap, { clip, poster: still }: LapFiles = {}): Promise<{ post: LapPost; added: boolean }> {
  const poster = clip && still   // a picture of no video is nobody's: it would be a file nothing points to
  const F = await import('./lapFile'), lap = F.ofItsTrack(F.checkLap(given)), session = lap.session && sessionOf(lap.session, lap.lapTimeS)
  if (session === null) F.refuse("its session's laps are not a session")
  if (!clip !== !lap.clip) F.refuse('its video is missing')
  if (clip) await F.checkClip(clip, lap.clip!)
  if (poster) await F.checkPoster(poster)
  await a.state()   // who reads is known from here on
  const films = !clip || !(await whyNoFiles())   // a private window, Safari before 26: the lap comes without its video (WEB-270)
  const holder = a.reader === ME ? {} : { holder: a.reader }, id = `${holder.holder ? `${holder.holder}-` : ''}${await F.idOf(lap)}`
  // Its files are written before its record, so one at a time in this browser: a second one that failed would take the first one's
  // files along, and the clean-up would find files of no lap (WEB-134).
  return holding(id, () => take(a, { lap, ...(films ? { clip, poster } : {}), session: session ?? undefined, holder, id, F }))
}
const driver = (l: SharedLap): string => `f:${l.author.handle}:${l.author.name}`
/** This lap as it is here already: my own, or this very driver's out of a file. By its line and its clock, whatever day it was sent (WEB-229). */
async function twin(a: LocalApi, s: State, lap: SharedLap): Promise<LapPost | undefined> {
  const same = new Set((await a.dress([...s.own, ...s.posts.filter((p) => p.source)].filter((p) => p.lapTimeS === lap.lapTimeS))).filter((p) => p.trace.t.join() === lap.trace.t.join()).map((p) => p.id))
  return s.own.find((p) => same.has(p.id)) ?? s.posts.find((p) => same.has(p.id) && p.author.id === driver(lap))
}
export async function known(a: LocalApi, lap: SharedLap): Promise<LapPost | null> {
  const p = await twin(a, await a.state(), lap)
  return p ? a.post(p.id) : null
}
interface Taken { lap: SharedLap; clip?: Blob; poster?: Blob; session?: SessionLaps; holder: { holder?: string }; id: string; F: typeof import('./lapFile') }
async function take(a: LocalApi, { lap, clip, poster, session, holder, id, F }: Taken): Promise<{ post: LapPost; added: boolean }> {
  const s = await a.state()
  // Sent back to who shared it, or sent again on another day (WEB-229), it is still the one lap.
  const at = s.posts.find((p) => p.id === id), here = at ?? await twin(a, s, lap)
  // Under another name it is no second lap, and neither its words nor its video go to the driver whose it is here (WEB-235).
  if (at?.source && at.author.id !== driver(lap)) F.refuse(`it is here already, from ${at.author.name}`)
  if (here && (!clip || !here.source || (await a.dress(here)).media?.state === 'ready')) return { post: await a.post(here.id), added: false }
  if (here && here.id !== id) return holding(here.id, () => take(a, { lap, clip, poster, session, holder, id: here.id, F }))   // its video, for the lap that is here
  const media: KeptMedia | undefined = clip && { state: 'ready', poster: !!poster, video: lap.clip! }, ops: Op[] = []
  if (here) ops.push({ edit: [`post:${id}`, (r: Extract<Rec, { post: unknown }>) => ({ ...r, post: { ...r.post, media } })] })
  else {
    const { track: t, telemetry, sharedAt, author, sectorsS: _, clip: __, session: ___, trace, ...rest } = lap
    let track = F.trackLike(t, s.tracks)   // "My track" is what the sender's own nameless one is called: here it is somebody else's (WEB-310)
    if (!track) {
      track = { id: `u-${crypto.randomUUID()}`, ...t, name: F.free(/^My track( \d+)?$/.test(t.name) ? 'Unnamed track' : t.name, TRACK_NAME_MAX, ' ', (n) => s.tracks.some((k) => k.name.toLowerCase() === n.toLowerCase())) }
      ops.push({ put: { id: `track:${track.id}`, track, ...(holder.holder ? { by: holder.holder } : {}) } })
    }
    const by = F.driverOf(author, s.friends, s.people.filter((u) => !s.friends.includes(u)))
    if (s.me && has(s.acts.block, s.me.id, by.id)) throw new SocialError('forbidden', `You blocked ${by.name}: unblock them first.`)
    ops.push({ put: { id: `post:${id}`, post: { ...rest, id, trackId: track.id, createdAt: Math.min(sharedAt, Date.now()), sectorsS: sectorsOf(trace), ...asked(trace), source: 'file', by, ...holder, ...(session ? { session } : {}), ...(media ? { media } : {}) } } }, { put: { id: `~trace:${id}`, trace } }, { del: `~clock:${id}` })   // one an older build left behind when it deleted the lap
    if (telemetry) ops.push({ put: { id: `~tele:${id}`, telemetry } })
  }
  try {
    for (const [ext, b] of [['mp4', clip], ['jpg', poster]] as const) if (b) {
      a.forget(id, ext)
      await b.stream().pipeTo(await (await clipFile(id, ext, true)).createWritable())
    }
    await a.keep(ops, s)
  } catch (e) {
    if (clip) await removeClip(id)
    if (e instanceof SocialError) throw e
    a.notKept(e)
  }
  return { post: await a.post(id), added: !here }
}

/** The records that go with these laps, whoever made them; a report outlives what it is about. */
const goingWith = (s: State, own: Set<string>): { del: string }[] => {
  const laps = new Set([...own].flatMap((id) => [id, `s-${id}`]))   // and the lap a sample driver answered it with (reactions.ts), which goes with it (WEB-132)
  const about = s.recs.filter((r) => !('report' in r) && !('goal' in r) && ('comment' in r ? laps.has(r.comment.postId) : 'gone' in r ? laps.has(r.gone) : laps.has(r.id.slice(r.id.lastIndexOf(':') + 1))))
  const said = [...s.recs.flatMap((r) => ('comment' in r && laps.has(r.comment.postId) ? r.comment.id : [])), ...[...laps].map((id) => `~${id}`)]
  return [...about.map((r) => ({ del: r.id })), ...without(s.recs, said), ...[...laps].flatMap((id) => [{ del: `from:${id}` }, { del: `~tele:${id}` }, { del: `~trace:${id}` }, { del: `~clock:${id}` }])]
}
/** The records that go with these comments: the answers to them, and what was done about either. */
const without = (recs: Rec[], comments: string[]): { del: string }[] => {
  const all = new Set(comments)
  for (const r of recs) if ('comment' in r && all.has(r.comment.replyTo ?? '')) all.add(r.comment.id)
  return recs.filter((r) => { const [, kind, what] = /(?:^|:)(comment|gone|cheer):(.*)$/.exec(r.id) ?? []; return kind && all.has(what!) }).map((r) => ({ del: r.id }))
}
/** What stands beside the comments among these (community/api/places.ts), a drawing with its words, say, goes with them (WEB-261). */
const besides = (gone: { del: string }[]): Promise<void> => {
  const ids = gone.flatMap(({ del }) => (del.startsWith('comment:') ? del.slice('comment:'.length) : []))
  return ids.length ? collection('comment-more').remove(...ids).catch(() => {}) : Promise.resolve()
}
async function clear(a: LocalApi, id: string): Promise<void> {
  // The record first: a clip still being made then finds no post to go to, and clears up after itself.
  release(id)
  for (const ext of ['jpg', 'mp4'] as const) a.forget(id, ext)
  await removeClip(id)
}
export async function remove(a: LocalApi, postId: string): Promise<void> {
  const { dropLetter, dropFromTalks } = await theirs(), file = (s: State) => !!s.posts.find((p) => p.id === postId)?.source, s = await a.signedIn(file)
  if (!file(s)) a.ownLap(s, postId, 'Only its author can delete a lap.')
  const going = goingWith(s, new Set([postId]))
  await a.keep(going, s)
  await besides(going)
  await clear(a, postId)
  await dropLetter(a.reader, postId).then(async () => dropFromTalks(await reader(), postId)).catch(() => {})   // the note that came with it (WEB-229), and its place in a talk
}
export async function removeAll(a: LocalApi): Promise<{ laps: number; comments: number }> {
  const { FRIENDS, TALKS, dropMine, forgetSent } = await theirs(), s = await a.signedIn(), laps = new Set(s.own.map((p) => p.id)), by = (r: { by?: string }) => (r.by ?? ME) === a.reader
  const said = s.recs.filter((r) => 'comment' in r && by(r) && !laps.has(r.comment.postId))
  const tracks = s.recs.filter((r) => 'track' in r && by(r) && !s.recs.some((q) => 'post' in q && q.post.trackId === r.track.id && (q.post.source || (q.post.by ?? ME) !== a.reader)))
  // mine.ts: the open recording's way to a track that goes.
  const gone = new Set(tracks.map((r) => (r as { track: Track }).track.id)), ways = [...s.recs.filter((r) => 'challenge' in r && gone.has(r.challenge.trackId)), ...(await getAll<{ id: string; at: string }>('social', IDBKeyRange.bound('at:', 'at;'))).filter((r) => gone.has(r.at))]
  const wrote = said.flatMap((r) => ('comment' in r ? r.comment.id : [])), mine = s.recs.filter((r) => 'comment' in r && by(r) && !s.gone.has(r.comment.id)).length
  await a.keep([...goingWith(s, laps), ...without(s.recs, wrote), ...[...tracks, ...ways].map((r) => ({ del: r.id }))], s)
  for (const id of laps) await clear(a, id)
  // WEB-204: comparisons, stories, messages, duels and the rest go with it. WEB-261: not what friends said with their laps, which stay, nor the
  // reader's own shelf; and one that could not be deleted is said.
  if (a.reader === ME) await settle()   // WEB-282: corners an older build kept elsewhere go with the card
  await wipe(a.reader, [...FRIENDS, TALKS, 'analysis-saves', SOUNDS])
  await dropMine(a.reader)
  await forgetSent(a.reader)
  await dropOwnSounds(a.reader)
  return { laps: laps.size, comments: mine }
}

/** What was deleted a minute ago goes from the store; not if it was brought back since `s` was looked at: the next look sees to the rest. */
export const expire = async (a: LocalApi, s: State, comments: string[]): Promise<void> => { const going = without(s.recs, comments); await a.keep(going, s); await besides(going) }

/** WEB-187: the laps shared from the recording of this token (mine.ts). */
export const lapsFrom = async (from: string): Promise<Set<string>> =>
  new Set((await getAll<{ id: string; from: string }>('social', IDBKeyRange.bound('from:', 'from;', false, true))).flatMap((r) => (r.from === from ? r.id.slice('from:'.length) : [])))

/** The traces that an older build kept in these laps' own records, each into one of its own (WEB-148): a few at a time, once a page is up. What a
 *  record says is the same after it, so nobody has to look again; one cut short goes on at the next start. */
export async function setApart(ids: string[]): Promise<void> {
  const FEW = 50, all = async () => {
    for (let i = 0; i < ids.length; i += FEW) {
      await new Promise<void>((ok) => ('requestIdleCallback' in self ? requestIdleCallback(() => ok(), { timeout: 1000 }) : setTimeout(ok, 50)))
      await change(['social'], ids.slice(i, i + FEW).map((id) => ['social', id]), (...found: ({ id: string; post: KeptPost } | undefined)[]) => found.flatMap((r) => {
        if (!r?.post.trace) return []
        const { trace, ...post } = r.post
        return [{ store: 'social', put: { ...r, post } }, { store: 'social', put: { id: `~trace:${post.id}`, trace } }]
      }))
    }
  }
  // One tab does it.
  await (navigator.locks ? navigator.locks.request('pacer-apart', { ifAvailable: true }, async (lock) => { if (lock) await all() }) : all())
}

// ---- the clean-up ----------------------------------------------------------------------------------------

/** An older build open in another tab takes in a lap without the lock: what is younger than this may be its. */
const OLD_MS = 3600e3

/** Of the files `names` of the lap `id`, those that nothing points to: of no lap, of a video that was never finished, or the browser's own
 *  half-written ones. A sample lap's video needs no record. */
async function strays(id: string, names: string[]): Promise<string[]> {
  const media = (await get<{ post: KeptPost }>('social', `post:${id}`))?.post.media, sample = isSampleFile(id), out: string[] = []
  for (const n of names) {
    const ext = n.slice(id.length + 1)
    if (ext === 'mp4' ? sample || media?.state === 'ready' : ext === 'jpg' && media?.poster) continue
    const f = await clipFile(id, ext as 'mp4').then((h) => h.getFile()).catch(() => null)
    if (f && Date.now() - f.lastModified > OLD_MS) out.push(ext)
  }
  return out
}
/** Deletes the files a page left that was closed, or stopped, between a file and its record. Nothing another tab is at: whoever writes a lap's
 *  files holds its lock, and what is to go is looked up again under that lock. A record without its file is told so when it is read. */
export async function sweep(): Promise<number> {
  if (await get('social', '~restoring').catch(() => null)) await import('./backup').then((m) => m.tidy())   // a restore cut short (WEB-157)
  await sweepTalks().catch((e) => console.warn('[talk]', e))
  if (!navigator.locks || !canWriteFiles()) return 0
  const by = new Map<string, string[]>()
  let gone = 0
  for (const n of await clipNames()) { const id = n.split('.')[0]!; by.set(id, [...by.get(id) ?? [], n]) }
  for (const [id, names] of by) {
    if (!(await strays(id, names)).length) continue
    await navigator.locks.request(LOCK + id, { ifAvailable: true }, async (lock) => {
      if (lock) for (const ext of await strays(id, names)) { await removeClip(id, ext); gone++ }
    })
  }
  return gone
}
