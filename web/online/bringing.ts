// Laps this browser has from before there was a server (SRV-11): the app that kept everything here, at this same address, left them in its store. They
// are shared one after another, each once (its `key`), and stay here as they are. The day on the server is that of the sharing: a record is nobody's by a date out of a browser.
import { toast } from '../src/kit/toast'
import { api } from '../src/social/api'
import { clipFile } from '../src/social/clipStore'
import { SocialError, type ClipFigures, type LapPost, type LapTelemetry, type LapTrace, type ShareDraft, type Track, type Visibility } from '../src/social/contracts'
import { refreshFeed } from '../src/social/kept'
import type { KeptPost } from '../src/social/localApi'
import { trackOfLine } from '../src/social/prefill'
import { get, getAll } from '../src/store/db'
import { claim, unclaimed } from './home'
import { who } from './seen'
import { NoAnswer } from './wire'

const flag = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]') as string[] } catch { return [] } }
const mark = (k: string, v: string[]): void => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage off: the server knows them by their key */ } }
const FILED = 'pacer.online.filed:', filed = () => FILED + who(), BROUGHT = 'pacer.online.brought:', DONE = (id = who()) => BROUGHT + id, OFFERED = 'pacer.online.offered'

/** Somebody else who signs in here has brought them: they are that person's laps, not everybody's at this browser. */
const theirs = (): boolean => { try { return Object.keys(localStorage).some((k) => k.startsWith(BROUGHT) && k !== DONE() && flag(k).length > 0) } catch { return false } }
/** Mine, driven, and not brought yet: neither a friend's out of a file, nor one of the demo. */
export async function waiting(): Promise<KeptPost[]> {
  const had = new Set(flag(DONE())), range = IDBKeyRange.bound('post:', 'post;'), [mine, old] = await Promise.all([getAll<{ post: KeptPost }>('social', range).catch(() => []), theirs() ? [] : unclaimed<{ post: KeptPost }>(range).catch(() => [])])
  const all = [...mine, ...old.filter((r) => !mine.some((m) => m.post.id === r.post.id))]
  return all.map((r) => r.post).filter((p) => !p.source && !p.demo && !p.by && !had.has(p.id)).sort((a, b) => a.createdAt - b.createdAt)
}
/** A lap to be brought, wherever it is from: this browser's store, or a file (fromFile.ts). Its line, telemetry and film are asked for when its turn comes. */
export interface Item { id: string; caption: string; /** Of a file's: by what it is chosen. */ label?: string; filmBytes: number; load(films: boolean): Promise<{ name: string; draft: Omit<ShareDraft, 'key' | 'track' | 'visibility' | 'video'>; figures?: ClipFigures; video: Blob | null; poster: Blob | null }> }
/** Of a file's those that this account has not had from it yet, in this browser. */
export const left = (items: readonly Item[]): Item[] => { const had = new Set(flag(filed())); return items.filter((x) => !had.has(x.id)) }
export interface Bringing { of: number; done: number; /** Refused, with why. */ out: string[]; on: boolean; words?: string }
let now: Bringing | null = null, stop = new AbortController()
const heard = new Set<() => void>()
export const bringing = (): Bringing | null => now
export const onBringing = (f: () => void): (() => void) => { heard.add(f); return () => void heard.delete(f) }
const set = (b: Bringing | null): void => { now = b; for (const f of [...heard]) f() }
/** What was said of the last time is over, as another file is chosen. */
export const over = (): void => { if (now && !now.on) set(null) }
export const halt = (): void => stop.abort()

/** To be asked again: the server has had enough for now, or cannot be reached. A full store is 'forbidden', and ends it. */
const later = (e: unknown): boolean => e instanceof SocialError && e.code === 'unavailable'
const rest = (ms: number): Promise<void> => new Promise((ok) => { const t = setTimeout(ok, ms); stop.signal.addEventListener('abort', () => { clearTimeout(t); ok() }, { once: true }) })

/** `given`: those of a file; without it, those of this browser. */
export async function bring(visibility: Visibility, films: boolean, given?: readonly Item[]): Promise<void> {
  if (now?.on) return
  const all = given ? left(given) : (await waiting()).map(kept), had = given ? filed() : DONE(who()), { signal } = (stop = new AbortController()), id = who()
  if (!all.length || !id) return
  if (!given) await claim()
  let is: Bringing = { of: all.length, done: 0, out: [], on: true }
  set(is)
  for (let i = 0, tries = 0; i < all.length && !signal.aborted && who() === id;) {
    const p = all[i]!
    try {
      await one(p, visibility, films, id)
      mark(had, [...flag(had), p.id])
      set((is = { ...is, done: is.done + 1, words: undefined }))
      i++
      tries = 0
    } catch (e) {
      if (signal.aborted) break
      if (e instanceof SocialError && e.code === 'signed-out') { set({ ...is, on: false, words: 'Sign in again to go on.' }); return }
      if (e instanceof SocialError && e.code === 'forbidden') { set({ ...is, on: false, words: `${e.message} The rest is still ${given ? 'in the file' : 'here'}.` }); refreshFeed(); return }
      if (later(e) && (e instanceof NoAnswer || ++tries < 70)) { set((is = { ...is, words: `${(e as SocialError).message} It goes on by itself.` })); await rest(60_000); continue }
      console.warn('[bring]', e)
      // Deleted on the server since: it is not brought twice.
      if (e instanceof SocialError && e.code === 'not-found') mark(had, [...flag(had), p.id])
      set((is = { ...is, out: [...is.out, `${p.caption || 'A lap'}: ${e instanceof SocialError ? e.message : 'it could not be read.'}`] }))
      i++
      tries = 0
    }
  }
  refreshFeed()
  set({ ...is, on: false, words: signal.aborted ? `Stopped. The rest is still ${given ? 'in the file' : 'here'}.` : undefined })
}
/** Read as that app wrote it (src/social/localApi.ts), without its code: a lap, its line, its telemetry and its track are records of their own. */
export const kept = (p: KeptPost): Item => ({ id: p.id, caption: p.caption, filmBytes: p.media?.state === 'ready' ? p.media.video?.bytes ?? 0 : 0, load: async (films) => {
  const rec = <T>(id: string) => get<T>('social', id)
  const [line, whole, at] = await Promise.all([rec<{ trace: LapTrace }>(`~trace:${p.id}`), rec<{ telemetry: LapTelemetry }>(`~tele:${p.id}`), rec<{ track: Track }>(`track:${p.trackId}`)]), trace = p.trace ?? line?.trace
  if (!trace) throw new SocialError('invalid', 'its line is not here any more.')
  const file = (ext: 'mp4' | 'jpg') => clipFile(p.id, ext).then((h) => h.getFile(), () => null), media = p.media
  return { name: at?.track.name ?? p.trackId.replace(/(^|-)(\w)/g, (_, a: string, c: string) => (a ? ' ' : '') + c.toUpperCase()),   // of the sample's tracks there is no record: their ids are their names
    draft: { lapTimeS: p.lapTimeS, trace, telemetry: whole?.telemetry, vehicleClass: p.vehicleClass, conditions: p.conditions, caption: p.caption, ...(p.setup ? { setup: p.setup } : {}), ...(p.session ? { session: p.session } : {}) },
    figures: media?.video ?? undefined, video: films && media?.state === 'ready' && media.video ? await file('mp4') : null, poster: media?.poster ? await file('jpg') : null }
} })
async function one(p: Item, visibility: Visibility, films: boolean, id: string): Promise<void> {
  const [{ name: called, draft: given, figures, video, poster }, there] = await Promise.all([p.load(films), api.tracks()]), { trace } = given
  const same = trackOfLine(trace, there.filter((t) => t.name === called)) ?? trackOfLine(trace, there), taken = new Set(there.map((t) => t.name.toLowerCase())), base = called.slice(0, 54)
  let name = base, n = 1
  const next = (): string => { do name = `${base} ${++n}`; while (taken.has(name.toLowerCase())); return name }
  if (taken.has(name.toLowerCase())) next()
  const draft: ShareDraft = { ...given, key: `bring-${p.id}`, track: same ? { id: same.id } : { name }, visibility, ...(video || poster ? { video: true } : {}) }
  if (who() !== id) throw new SocialError('signed-out', 'Somebody else is signed in now.')
  // A name can be that of a track somebody keeps hidden: the list has it not, and the server says so.
  const share = async (d: ShareDraft): Promise<LapPost> => { try { return await api.share(d) } catch (e) { if (same || n > 50 || !(e instanceof SocialError) || e.code !== 'taken') throw e; return share({ ...d, track: { name: next() } }) } }
  const post = await share(draft)
  if (post.media?.state === 'ready' || (!video && !poster)) return
  const { isGoing, sendFile, sent } = await import('./send')
  if (!video) return void await api.setMedia(post.id, { state: 'still', poster: poster! })
  // Stopped and begun again, its video may be on its way still.
  if (!isGoing(post.id)) {
    if (poster) await api.setMedia(post.id, { state: 'preparing', poster })   // refused, the lap is asked for again: its key makes no second
    await sendFile({ id: post.id, who: id, is: 'up', file: p.id, keep: true, figures: figures! }, video)
  }
  // Not brought before its video is there. Stopped meanwhile, the video goes on alone, and the lap is found by its key the next time.
  await Promise.race([sent(post.id), new Promise<never>((_, no) => { const end = () => no(stop.signal.reason); if (stop.signal.aborted) end(); else stop.signal.addEventListener('abort', end, { once: true }) })])
}

export const openBring = (): void => void import('./Bring').then((m) => m.open(), () => toast("That didn't load. Try again", { bad: true }))
/** Once for each who signs in here; told as offered once it has stood for 2 s: the page may be left while another line is up, or as this one comes. */
let offering = ''
export async function offer(): Promise<void> {
  const id = who(), said = flag(OFFERED)
  if (!id || said.includes(id) || offering === id) return
  const n = (await waiting()).length
  if (!n || who() !== id || offering === id) return
  offering = id
  toast(n > 1 ? `${n} laps are in this browser from before` : 'A lap is in this browser from before', { news: () => who() === id && !now?.on, once: true, shown: () => setTimeout(() => mark(OFFERED, [...flag(OFFERED), id]), 2000), ms: 15_000, action: { label: n > 1 ? `Bring your ${n} laps` : 'Bring your lap', run: openBring } })
}
