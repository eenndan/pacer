// The video of a lap on its way to the server (SRV-11). The page makes it into a file of this browser (src/social/clips.ts) and goes on; from there it goes up here,
// behind whatever page is open, one at a time, with its progress. What it needs is written down first: after a break, or a reload, it goes on by
// itself, and the file is deleted only once the server has it.
import { LOCK, tell } from '../src/social/clipState'
import { clipFile, removeClip } from '../src/social/clipStore'
import { SocialError, type ClipFigures, type LapPost, type MediaUpdate } from '../src/social/contracts'
import { write } from '../src/store/db'
import { shelf, type Row } from './db'
import { isOut, whenBack } from './offline'
import { onWho, who } from './seen'
import { on, sayOf, sending } from './sends'
import { makeSmall, type Small } from './small'
import { NoAnswer, ask, putBytes } from './wire'

export { sayOf, sending }
/** What the server takes (server/src/media.ts CLIP_MAX). */
const MOST = 100e6, STOPPED = "The video wasn't finished: the page was closed."
interface Send extends Row {
  who: string
  /** This film and no other of the lap's: a newer one, chosen here or in another tab, has the same lap and the same file. */
  n?: string
  /** 'making': the page is at it; 'up': the file is whole; 'held': stopped or refused, there for another try. */
  is: 'making' | 'up' | 'held'
  /** The file in clips/, without its ending. */
  file: string
  /** The file is that of a lap this browser keeps by itself (bringing.ts): not to be deleted. */
  keep?: boolean
  figures?: ClipFigures
  /** The picture, while it has not got there; `still`: it is all there is to send. */
  poster?: Blob
  still?: boolean
}
const all = (): Promise<Send[]> => shelf<Send[]>('sends', (s) => s.getAll()).catch(() => [])
const get = (id: string): Promise<Send | undefined> => shelf<Send | undefined>('sends', (s) => s.get(id)).catch(() => undefined)
/** Those that could not be written down (storage off): this page alone knows of them. */
const loose = new Set<string | undefined>()
const put = (x: Send): Promise<unknown> => shelf('sends', (s) => s.put(x), true).then(() => loose.delete(x.n), (e) => { loose.add(x.n); console.warn('[send]', e) })
/** Whether it is still what is to be sent of its lap. */
const stands = async (x: Send): Promise<boolean> => loose.has(x.n) || shelf<Send | undefined>('sends', (s) => s.get(x.id)).then((now) => !!now && now.n === x.n, () => true)
/** Forgets it, but never a newer one. False: there is a newer one. */
async function drop(x: Send): Promise<boolean> {
  let mine = true
  await shelf('sends', (s) => { const q = s.get(x.id) as IDBRequest<Send | undefined>; q.onsuccess = () => { mine = !q.result || q.result.n === x.n; if (mine) s.delete(x.id) } }, true).catch(() => {})
  return mine
}
/** The laps whose files are still needed: the clean-up of the pages leaves them alone. */
export const toSend = async (): Promise<Set<string>> => new Set((await all()).flatMap((x) => [x.id, x.file]))

const media = (id: string, u: MediaUpdate | ({ state: 'ready'; video: { $blob: string }; small?: Omit<Small, 'blob'> & { video: { $blob: string } } } & ClipFigures)): Promise<LapPost> => ask<LapPost>('social/setMedia', [id, u])
const say = (id: string, words: string, fraction: number | null = null): void => { on.set(id, { words, fraction }); tell(id) }
const over = (id: string): void => { on.delete(id); tell(id) }
const stops = new Map<string, AbortController>()
/** What became of each on its way: nothing, or why it did not get there. */
const ends = new Map<string, Promise<unknown>>()
let queue: Promise<unknown> = Promise.resolve()

/** To somebody who is not signed in any more a private lap is not there: its film is not to be let go of for that. */
const postOf = (id: string): Promise<LapPost> => ask<LapPost>('social/post', [id]).catch(async (e: unknown) => {
  const me = who()
  if (me && e instanceof SocialError && e.code === 'not-found' && (await ask<{ me: { id: string } | null }>('more/account/state')).me?.id !== me) throw new SocialError('signed-out', 'Sign in again to go on.')
  throw e
})
/** The server has this very film. Of one that was put away the lap says 'ready' as well, by the small one that is left: then it is this one only by its bytes. */
const has = (p: LapPost, x: Send): boolean => p.media?.state === 'ready' && (!!x.still || p.media.video?.bytes === x.figures?.bytes)
/** Says why there is no film; not of a lap that has one: the server would let go of it. */
async function failed(id: string, line: string): Promise<LapPost> { const p = await postOf(id); return p.media?.state === 'ready' ? p : media(id, { state: 'failed', line }) }

/** In place of `setMedia` (api.ts). A finished video is written down and on its way; the rest is asked at once. */
export async function setMedia(id: string, u: MediaUpdate): Promise<LapPost | undefined> {
  const x: Send = { id, who: who(), n: crypto.randomUUID(), is: 'making', file: id }
  if (u.state === 'ready') {
    const { video, state: _, ...figures } = u
    await sendFile({ ...x, is: 'up', figures }, video)
    return undefined
  }
  if (u.state === 'failed') {
    const had = await get(id)
    // Said of the one that was being made: a finished one is on its way all the same.
    if (had && had.is !== 'making') return postOf(id)
    const p = await failed(id, u.line)
    if (had) await drop(had)
    return p
  }
  // What was on its way stops for the new one, and goes on if the server does not hear of that.
  const went = await leave(id), had = await get(id), old = had && had.is !== 'making' ? had : undefined
  try {
    if (u.state === 'preparing') {
      // The old one may have got there: it is shown until the new one is. With a picture it is a lap just posted, which has none.
      const p = old || went || !u.poster ? await postOf(id) : null
      if (p?.media?.state === 'ready') { await put(x); return p }
      if (!old) { await put(x); return await media(id, u) }
      const now = await media(id, u)
      await put(old.poster && !u.poster ? { ...x, poster: old.poster } : x)
      return now
    }
    const now = await media(id, u)
    if (had) await forget(had)
    return now
  } catch (e) {
    if (old) { if (went) start(old, true); throw e }
    if (!(e instanceof SocialError) || e.code !== 'unavailable' || !u.poster) throw e
    // Not now, but later: a picture goes by itself, one of a video with it.
    const kept: Send = { ...x, poster: u.poster, ...(u.state === 'still' ? { is: 'up', still: true } : {}) }
    await put(kept)
    if (kept.still) start(kept)
    return undefined
  }
}
/** Settled when it is written down, not when it is there: for that, `sent`. */
export async function sendFile(x: Send, video: Blob): Promise<void> {
  await leave(x.id)
  const poster = x.poster ?? (await get(x.id))?.poster, now: Send = { ...x, n: x.n ?? crypto.randomUUID(), ...(poster ? { poster } : {}) }
  const there = await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null)
  if (there?.size !== video.size) {
    // Another tab that sends an older one leaves the file alone from here on.
    if (!x.keep) await put({ ...now, is: 'making' })
    await video.stream().pipeTo(await (await clipFile(x.file, 'mp4', true)).createWritable())
  }
  await put(now)
  start(now)
}
/** On its way from this page. */
export const isGoing = (id: string): boolean => stops.has(id)
/** Why one stops without a word: its lap was deleted, or a newer film is there. */
const quiet = (c: AbortController): boolean => c.signal.reason === 'gone' || c.signal.reason === 'new'
/** Stops what this page is sending of a lap, for another film of it. True: there was something. */
async function leave(id: string): Promise<boolean> {
  const end = ends.get(id)
  stops.get(id)?.abort('new')
  await end
  return !!end
}
/** `asks`: whether it is there already is not known; the page was closed, or it was stopped. */
function start(x: Send, asks = false): void {
  if (stops.has(x.id)) return
  const c = new AbortController(), before = queue, off = new Promise<void>((ok) => c.signal.addEventListener('abort', () => ok(), { once: true }))
  stops.set(x.id, c)
  say(x.id, 'Waiting to send the video…')
  const run = (async () => {
    let why: unknown
    await Promise.race([before, off])
    const go = () => up(x, c.signal, asks).catch(async (e) => {
      if (quiet(c) || !(await stands(x))) return
      if (!c.signal.aborted) console.warn('[send]', e)
      const line = c.signal.aborted ? 'You stopped the video.' : e instanceof SocialError ? `The video didn't get there. ${e.message}` : "The video didn't get there."
      if (!c.signal.aborted) why = e
      await put({ ...x, is: 'held' })
      const p = await failed(x.id, line).catch(() => null)
      if (p && has(p, x)) { why = undefined; await forget(x) }
    })
    // Held while it goes: another tab leaves it alone. Where another has an older film of the lap on its way, this one waits until it has seen that.
    if (!quiet(c)) await (navigator.locks && !c.signal.aborted ? navigator.locks.request(`pacer-send:${x.id}`, { signal: c.signal }, go).catch(() => (quiet(c) ? undefined : go())) : go())
    stops.delete(x.id)
    ends.delete(x.id)
    over(x.id)
    return why
  })()
  ends.set(x.id, run)
  queue = Promise.all([before, run])
}
/** Waits until it is there, or was stopped; throws what it was refused for. */
export async function sent(id: string): Promise<void> { const why = await ends.get(id); if (why) throw why }
const pause = (ms: number, signal: AbortSignal): Promise<void> => new Promise((ok, no) => {
  const end = () => { clearTimeout(t); ok() }, t = setTimeout(ok, ms)
  if (isOut()) whenBack(end)
  signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason) }, { once: true })
})
async function up(x: Send, signal: AbortSignal, asks: boolean): Promise<void> {
  const file = x.still ? null : await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null)
  const lost = !x.still && (!file?.size || !x.figures)
  if (file && file.size > MOST) throw new SocialError('invalid', `It is ${Math.round(file.size / 1e6)} MB, and 100 MB is the most.`)
  /** Made here, of the file that goes up: nobody but a browser can. Without it the film goes alone. */
  let small: Small | null | undefined
  for (let n = 0, refused = 0; ; n++) {
    try {
      signal.throwIfAborted()
      if (!(await stands(x))) return
      // The answer to the last try may be all that was lost: then the file here may be gone too, for it goes last.
      const is = n || asks || lost ? await postOf(x.id) : null
      if (is && has(is, x)) break
      if (lost) throw new SocialError('invalid', "It isn't in this browser any more.")
      if (x.poster) {
        // What is left of a film that was put away stays until this one is there (server/src/domains/laps/media.ts).
        await media(x.id, x.still ? { state: 'still', poster: x.poster } : { state: 'preparing', poster: x.poster })
        signal.throwIfAborted()
        await put((x = { ...x, poster: undefined }))
      }
      if (!file) break
      if (small === undefined) { say(x.id, 'Preparing to send the video'); small = await makeSmall(file, x.figures!, signal) }
      signal.throwIfAborted()
      const all = file.size + (small?.bytes ?? 0), part = (from: number, of: number) => (f: number) => say(x.id, 'Sending video', (from + f * of) / all)
      say(x.id, 'Sending video', 0)
      const $blob = await putBytes(file, part(0, file.size), signal), $small = small && await putBytes(small.blob, part(file.size, small.bytes), signal)
      if (!(await stands(x))) return
      await media(x.id, { state: 'ready', video: { $blob }, ...($small ? { small: { video: { $blob: $small }, bytes: small!.bytes, width: small!.width, height: small!.height } } : {}), ...x.figures! })
      break
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof NoAnswer) say(x.id, 'The video waits for the connection')
      else if (e instanceof SocialError && e.code === 'not-found') { stops.get(x.id)?.abort('gone'); await forget(x); return }
      else if (e instanceof SocialError && e.code === 'signed-out') { say(x.id, 'The video waits for you to sign in'); await signedIn(x.who, signal); continue }
      else if (!(e instanceof SocialError) || e.code !== 'unavailable' || ++refused > 12) throw e
      else say(x.id, 'The video will be sent again soon')
      await pause(refused > 4 ? 6e5 : Math.min(3000 * 2 ** n, 6e4), signal)
    }
  }
  await forget(x)
}
async function forget(x: Send): Promise<void> {
  if ((await drop(x)) && !x.keep) await removeClip(x.file)
}
const signedIn = (id: string, signal: AbortSignal): Promise<void> => new Promise((ok, no) => {
  onWho((now) => { if (now === id) ok() })
  signal.addEventListener('abort', () => no(signal.reason), { once: true })
})

/** Stops it; its file stays for another try. */
export const cancel = async (id: string): Promise<void> => stops.get(id)?.abort('stopped')
/** Sends again what is still here. False: the video has to be made anew. */
export async function again(id: string): Promise<boolean> {
  if (stops.get(id)?.signal.aborted) await ends.get(id)
  else if (stops.has(id)) return true
  const x = await get(id)
  if (!x || x.who !== who()) return false
  const now: Send = { ...x, is: 'up' }
  if (!(x.still && x.poster)) {
    if (!x.figures || !(await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null))?.size) return false
    try {
      if (has(await postOf(id), x)) { await forget(x); tell(id); return true }
      await media(id, { state: 'preparing' })
    } catch (e) {
      // Without a line it waits for one, as any other does.
      if (!(e instanceof NoAnswer)) throw e
    }
  }
  await put(now)
  start(now, true)
  return true
}
/** Its lap was deleted; null: all of them. */
export async function gone(id: string | null): Promise<void> {
  if (id) await write([{ store: 'social', del: `from:${id}` }]).catch(() => {})   // which recording it was of (src/social/mine.ts)
  for (const x of await all()) if ((id === null && x.who === who()) || x.id === id) { stops.get(x.id)?.abort('gone'); await forget(x) }
}
/** After a reload: what was not sent goes on, and a video that was being made then is said to have stopped. */
export async function resume(): Promise<void> {
  const me = who()
  if (!me) return
  const held = new Set((await navigator.locks?.query().catch(() => null))?.held?.map((l) => l.name))
  for (const x of await all()) {
    if (x.who !== me || stops.has(x.id) || held.has(`pacer-send:${x.id}`)) continue
    if (x.is === 'up') start(x, true)
    else if (x.is === 'making' && !held.has(LOCK + x.id)) { await failed(x.id, STOPPED).then(() => forget(x), (e: unknown) => { if (e instanceof SocialError && e.code === 'not-found') void forget(x) }) }
  }
}
