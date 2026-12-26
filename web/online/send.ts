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
const put = (x: Send): Promise<unknown> => shelf('sends', (s) => s.put(x), true).catch((e) => console.warn('[send]', e))
const drop = (id: string): Promise<unknown> => shelf('sends', (s) => s.delete(id), true).catch(() => {})
/** The laps whose files are still needed: the clean-up of the pages leaves them alone. */
export const toSend = async (): Promise<Set<string>> => new Set((await all()).flatMap((x) => [x.id, x.file]))

const media = (id: string, u: MediaUpdate | ({ state: 'ready'; video: { $blob: string }; small?: Omit<Small, 'blob'> & { video: { $blob: string } } } & ClipFigures)): Promise<LapPost> => ask<LapPost>('social/setMedia', [id, u])
const say = (id: string, words: string, fraction: number | null = null): void => { on.set(id, { words, fraction }); tell(id) }
const over = (id: string): void => { on.delete(id); tell(id) }
const stops = new Map<string, AbortController>()
/** What became of each on its way: nothing, or why it did not get there. */
const ends = new Map<string, Promise<unknown>>()
let queue: Promise<unknown> = Promise.resolve()

/** In place of `setMedia` (api.ts). A finished video is written down and on its way; the rest is asked at once. */
export async function setMedia(id: string, u: MediaUpdate): Promise<LapPost | undefined> {
  if (u.state === 'ready') {
    const { video, state: _, ...figures } = u
    await sendFile({ id, who: who(), is: 'up', file: id, figures }, video)
    return undefined
  }
  const x: Send = { id, who: who(), is: 'making', file: id }
  if (u.state === 'preparing') await put(x)
  else await drop(id)
  try { return await media(id, u) } catch (e) {
    if (!(e instanceof SocialError) || e.code !== 'unavailable' || !('poster' in u) || !u.poster) throw e
    // Not now, but later: a picture goes by itself, one of a video with it.
    const kept: Send = { ...x, poster: u.poster, ...(u.state === 'still' ? { is: 'up', still: true } : {}) }
    await put(kept)
    if (kept.still) start(kept)
    return undefined
  }
}
/** Settled when it is written down, not when it is there: for that, `sent`. */
export async function sendFile(x: Send, video: Blob): Promise<void> {
  const there = await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null)
  if (there?.size !== video.size) await video.stream().pipeTo(await (await clipFile(x.file, 'mp4', true)).createWritable())
  const poster = x.poster ?? (await get(x.id))?.poster, now: Send = { ...x, ...(poster ? { poster } : {}) }
  await put(now)
  start(now)
}
function start(x: Send): void {
  if (stops.has(x.id)) return
  const c = new AbortController(), before = queue
  stops.set(x.id, c)
  say(x.id, 'Waiting to send the video…')
  let why: unknown
  queue = (async () => {
    await before
    const go = () => up(x, c.signal).catch(async (e) => {
      if (!c.signal.aborted) console.warn('[send]', e)
      const line = c.signal.aborted ? 'You stopped the video.' : e instanceof SocialError ? `The video didn't get there. ${e.message}` : "The video didn't get there."
      if (c.signal.reason === 'gone') return
      if (!c.signal.aborted) why = e
      await put({ ...x, is: 'held' })
      await media(x.id, { state: 'failed', line }).catch(() => {})
    })
    // Held while it goes: another tab leaves it alone.
    if (!c.signal.aborted || c.signal.reason !== 'gone') await (navigator.locks ? navigator.locks.request(`pacer-send:${x.id}`, { ifAvailable: true }, (lock) => (lock ? go() : undefined)) : go())
    stops.delete(x.id)
    ends.delete(x.id)
    over(x.id)
    return why
  })()
  ends.set(x.id, queue)
}
/** Waits until it is there, or was stopped; throws what it was refused for. */
export async function sent(id: string): Promise<void> { const why = await ends.get(id); if (why) throw why }
const pause = (ms: number, signal: AbortSignal): Promise<void> => new Promise((ok, no) => {
  const end = () => { clearTimeout(t); ok() }, t = setTimeout(ok, ms)
  if (isOut()) whenBack(end)
  signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason) }, { once: true })
})
async function up(x: Send, signal: AbortSignal): Promise<void> {
  const file = x.still ? null : await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null)
  if (!x.still && (!file?.size || !x.figures)) throw new SocialError('invalid', "It isn't in this browser any more.")
  if (file && file.size > MOST) throw new SocialError('invalid', `It is ${Math.round(file.size / 1e6)} MB, and 100 MB is the most.`)
  /** Made here, of the file that goes up: nobody but a browser can. Without it the film goes alone. */
  let small: Small | null | undefined
  for (let n = 0, refused = 0; ; n++) {
    try {
      signal.throwIfAborted()
      // The answer to the last try may be all that was lost.
      // Of a film that was put away the lap says 'ready' as well, by the small one that is left: then it is this one only by its bytes.
      const there = n ? (await ask<LapPost>('social/post', [x.id])).media : undefined
      if (there?.state === 'ready' && (x.still || there.video?.bytes === x.figures?.bytes)) break
      if (x.poster) {
        await media(x.id, x.still ? { state: 'still', poster: x.poster } : { state: 'preparing', poster: x.poster })
        await put((x = { ...x, poster: undefined }))
      }
      if (!file) break
      if (small === undefined) { say(x.id, 'Preparing to send the video'); small = await makeSmall(file, x.figures!, signal) }
      signal.throwIfAborted()
      const all = file.size + (small?.bytes ?? 0), part = (from: number, of: number) => (f: number) => say(x.id, 'Sending video', (from + f * of) / all)
      say(x.id, 'Sending video', 0)
      const $blob = await putBytes(file, part(0, file.size), signal), $small = small && await putBytes(small.blob, part(file.size, small.bytes), signal)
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
  await drop(x.id)
  if (!x.keep) await removeClip(x.file)
}
const signedIn = (id: string, signal: AbortSignal): Promise<void> => new Promise((ok, no) => {
  onWho((now) => { if (now === id) ok() })
  signal.addEventListener('abort', () => no(signal.reason), { once: true })
})

/** Stops it; its file stays for another try. */
export const cancel = async (id: string): Promise<void> => stops.get(id)?.abort('stopped')
/** Sends again what is still here. False: the video has to be made anew. */
export async function again(id: string): Promise<boolean> {
  const x = await get(id)
  if (!x || x.who !== who()) return false
  if (x.still && x.poster) { await put({ ...x, is: 'up' }); start({ ...x, is: 'up' }); return true }
  if (!x.figures || !(await clipFile(x.file, 'mp4').then((h) => h.getFile(), () => null))?.size) return false
  const now: Send = { ...x, is: 'up' }
  await put(now)
  await media(id, { state: 'preparing' })
  start(now)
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
    if (x.is === 'up') start(x)
    else if (x.is === 'making' && !held.has(LOCK + x.id)) { await media(x.id, { state: 'failed', line: STOPPED }).then(() => forget(x), (e: unknown) => { if (e instanceof SocialError && e.code === 'not-found') void forget(x) }) }
  }
}
