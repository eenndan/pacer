// SRV-100: the film of a recording, kept in this browser by the driver's own press. An iPhone's browser and Firefox hand a file over and keep no link to it, so every new visit had to
// choose it again. The whole file, untouched, in this origin's private files; by its name, size and date, which its record has as well. So nothing is written into a record, and a
// copy that is gone (the browser may clear it) is a film to choose again, as before.
import type { ChapterFile } from '../contracts'
import { canWriteFiles } from '../social/clipStore'
import { setAway } from '../analysis/beside'
import { store } from '../app/store'
import { getAll } from './db'
import { type ChapterRef, holdNone, type SessionRecord } from './sessions'
import { read as marked } from '../compare/plainKept'

type Ref = Pick<ChapterRef, 'name' | 'size' | 'lastModified'>
const nameOf = (c: Ref): string => { let h = 0x811c9dc5; for (const x of `${c.name}|${c.lastModified}`) h = Math.imul(h ^ x.charCodeAt(0), 0x01000193) >>> 0; return `${h.toString(16)}-${c.size}` }
const folder = async (create = false): Promise<FileSystemDirectoryHandle | null> => navigator.storage.getDirectory().then((d) => d.getDirectoryHandle('films', { create })).catch(() => null)
const refOf = (f: ChapterFile): Ref => ({ name: f.name, size: f.file.size, lastModified: f.file.lastModified })

const mine = new WeakSet<File>()
/** The files as they were read, all of them; null: not all are kept here. */
export async function ownFilm(all: readonly Ref[]): Promise<ChapterFile[] | null> {
  const dir = all.length ? await folder() : null, out: ChapterFile[] = []
  for (const c of dir ? all : []) {
    const f = await dir!.getFileHandle(nameOf(c)).then((h) => h.getFile(), () => null)
    if (f?.size !== c.size) return null
    const file = new File([f], c.name, { type: /\.(webm|mkv)$/i.test(c.name) ? 'video/webm' : 'video/mp4', lastModified: c.lastModified })
    mine.add(file)
    out.push({ name: c.name, file })
  }
  return dir ? out : null
}
const has = (dir: FileSystemDirectoryHandle, c: Ref): Promise<boolean> => dir.getFileHandle(nameOf(c)).then((h) => h.getFile()).then((f) => f.size === c.size, () => false)
/** Whether this film can be kept, and is worth it: no link to it is, this browser can write a file (a private window cannot), and the library has the very recording it is of. */
export async function canKeep(files: readonly ChapterFile[]): Promise<boolean> {
  if (!files.length || files.some((f) => f.handle || f.of) || !canWriteFiles()) return false
  const refs = files.map(refOf), key = refs.map(nameOf).join()
  if (await navigator.storage.getDirectory().then(() => false, () => true)) return false
  return (await getAll<SessionRecord>('sessions')).some((r) => !r.dir && r.chapters.map(nameOf).join() === key) && !(await ownFilm(refs))
}

/** The one that is being copied, for whoever shows it: the page it was asked on may close, and it goes on. */
export interface Copying { files: readonly ChapterFile[]; part: number }
let now: Copying | null = null, stop: AbortController | null = null
const subs = new Set<() => void>(), tell = (): void => { for (const f of [...subs]) f() }
export const copying = (): Copying | null => now
export const onCopying = (f: () => void): (() => void) => { subs.add(f); return () => void subs.delete(f) }
export const stopCopying = (): void => stop?.abort()
/** One tab at a time writes these files or takes them out. `busy`: another is at it. */
const alone = <T>(f: () => Promise<T>, busy: () => T): Promise<T> => (navigator.locks ? navigator.locks.request('pacer-films', { ifAvailable: true }, (l) => (l ? f() : busy())) as Promise<T> : f())
export class Busy extends Error {}

/** Copies them in; false: it was stopped. Throws a QuotaExceededError where they do not fit. What it had begun is taken out then, and nothing else. */
export async function keepFilm(files: readonly ChapterFile[]): Promise<boolean> {
  if (now) throw new Busy()   // whose progress and Stop these are
  await sweepFilms().catch(() => 0)   // first: what is left of others may be the room it needs
  const c = stop = new AbortController(), made: string[] = [], refs = files.map(refOf)
  now = { files, part: 0 }
  tell()
  try {
    return await alone(async () => {
      const dir = await folder(true), want: ChapterFile[] = []
      if (!dir) throw new Error('no private files here')
      for (const f of files) if (!(await has(dir, refOf(f)))) want.push(f)
      const total = want.reduce((n, f) => n + f.file.size, 0), { quota, usage } = await navigator.storage.estimate()
      // The browser counts by the size of the disk and not by what is free on it (an iPhone's): that it fits is known once it is written.
      if (quota !== undefined && quota - (usage ?? 0) < total * 1.1) throw new DOMException('no room', 'QuotaExceededError')
      void navigator.storage.persist?.().catch(() => {})
      let done = 0
      try {
        for (const f of want) {
          made.push(nameOf(refOf(f)))
          const to = await (await dir.getFileHandle(made.at(-1)!, { create: true })).createWritable()
          await f.file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(b, k) {
            done += b.byteLength
            const part = Math.floor((20 * done) / total) / 20
            if (now && part !== now.part) { now = { files, part }; tell() }
            k.enqueue(b)
          } })).pipeTo(to as unknown as WritableStream<Uint8Array>, { signal: c.signal })
        }
        if (!(await ownFilm(refs))) throw new Error('not all of it is there')
        return true
      } catch (e) {
        for (const n of made) await dir.removeEntry(n).catch(() => {})
        if (c.signal.aborted) return false
        throw e
      }
    }, () => { throw new Busy() })
  } finally { now = stop = null; tell() }
}

/** All that this browser has a use for: the recordings' films, and those without GPS that were lined up by hand (SRV-104.44). */
const wanted = async (): Promise<Set<string>> => new Set([...(await getAll<SessionRecord>('sessions')).flatMap((r) => r.chapters.map(nameOf)), ...marked().flatMap((k) => (k.files ?? []).map(nameOf))])
/** One recording's, taken out again. */
export const dropFilm = (files: readonly ChapterFile[]): Promise<void> => alone(async () => { const dir = await folder(); for (const f of files) await dir?.removeEntry(nameOf(refOf(f))).catch(() => {}); tell() }, () => { throw new Busy() })
/** Films of no recording in the library go, but not at once: a removal can be taken back, and a recording may not be written yet. When each was first seen without one: */
const LONE = 'pacer.films.lone', WAIT_MS = 120_000
const lone = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(LONE) ?? '{}') as Record<string, number> } catch { return {} } }
/** Those of whoever else signs in in this browser: they lie in the same folder, and are neither counted, swept nor taken out here (SRV-98). Null: the browser does not say who there is, and then all may be. */
const others = async (/** Who leaves: no longer one of them, though their notes are put away by now. */ left = ''): Promise<Set<string> | null> => {
  if (!import.meta.env.VITE_ONLINE) return new Set()
  const all = await import('../../online/home').then((m) => m.otherRecordings())
  if (!all) return null
  // And the films they lined up by hand: their notes are put away under their id (online/swap.js).
  const lined: Ref[] = []
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.of:') && k !== `pacer.online.of:${left}`) lined.push(...(JSON.parse((JSON.parse(localStorage.getItem(k)!) as Record<string, string>)['pacer.compare.films'] ?? '[]') as { files?: Ref[] }[]).flatMap((x) => x.files ?? [])) } catch { return null }
  return new Set([...all.flatMap((r) => r.chapters), ...lined].map(nameOf))
}
/** Answers with the bytes of those that are there. */
export async function sweepFilms(): Promise<number> {
  const dir = await folder(), theirs = dir && await others()
  if (!dir) return 0
  const want = await wanted(), was = lone(), next: Record<string, number> = {}
  let bytes = 0
  for (const n of await names(dir)) {
    if (!want.has(n) && (!theirs || theirs.has(n))) continue
    const since = want.has(n) ? 0 : was[n] ?? Date.now()
    if (since && Date.now() - since > WAIT_MS && (await alone(() => dir.removeEntry(n).then(() => true, () => false), () => false))) continue
    if (since) next[n] = since
    bytes += await dir.getFileHandle(n).then((h) => h.getFile()).then((f) => f.size, () => 0)
  }
  try { if (Object.keys(next).length) localStorage.setItem(LONE, JSON.stringify(next)); else localStorage.removeItem(LONE) } catch { /* looked at again */ }
  return bytes
}
const names = async (dir: FileSystemDirectoryHandle): Promise<string[]> => { const all: string[] = []; for await (const n of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) all.push(n); return all }
/** All of them, by the driver's press. Throws where one stays; `Busy` while one is being copied. */
export const takeOutFilms = (left?: string): Promise<void> => alone(async () => {
  const dir = await folder(), theirs = dir && await others(left), own = theirs ? null : await wanted()
  for (const n of dir ? await names(dir) : []) if (own ? own.has(n) : !theirs!.has(n)) await dir!.removeEntry(n)
  // The recording that is open with one goes on without it.
  const { session, files } = store.get()
  if (session && files.some((f) => mine.has(f.file))) { holdNone({ chapters: files.map(refOf) }); setAway(session, true); store.set({ files: [] }) }
  tell()
}, () => { throw new Busy() })
