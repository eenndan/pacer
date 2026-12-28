// SRV-100: the film of a recording, kept in this browser by the driver's own press. An iPhone's browser and Firefox hand a file over and keep no link to it, so every new visit had to
// choose it again. The whole file, untouched, in this origin's private files; by its name, size and date, which its record has as well. So nothing is written into a record, and a
// copy that is gone (the browser may clear it) is a film to choose again, as before.
import type { ChapterFile } from '../contracts'
import { canWriteFiles } from '../social/clipStore'
import { getAll } from './db'
import type { ChapterRef, SessionRecord } from './sessions'

type Ref = Pick<ChapterRef, 'name' | 'size' | 'lastModified'>
const nameOf = (c: Ref): string => { let h = 0x811c9dc5; for (const x of `${c.name}|${c.lastModified}`) h = Math.imul(h ^ x.charCodeAt(0), 0x01000193) >>> 0; return `${h.toString(16)}-${c.size}` }
const folder = async (create = false): Promise<FileSystemDirectoryHandle | null> => navigator.storage.getDirectory().then((d) => d.getDirectoryHandle('films', { create })).catch(() => null)
const refOf = (f: ChapterFile): Ref => ({ name: f.name, size: f.file.size, lastModified: f.file.lastModified })

/** The files as they were read, all of them; null: not all are kept here. */
export async function ownFilm(all: readonly Ref[]): Promise<ChapterFile[] | null> {
  const dir = all.length ? await folder() : null, out: ChapterFile[] = []
  for (const c of dir ? all : []) {
    const f = await dir!.getFileHandle(nameOf(c)).then((h) => h.getFile(), () => null)
    if (f?.size !== c.size) return null
    out.push({ name: c.name, file: new File([f], c.name, { type: 'video/mp4', lastModified: c.lastModified }) })
  }
  return dir ? out : null
}
/** Whether that is of any use: no link is kept, and this browser can write a file. */
export const mayKeep = (files: readonly ChapterFile[]): boolean => files.length > 0 && !files.some((f) => f.handle || f.of) && canWriteFiles()

/** Copies them in. `on`: how far, 0 to 1. Throws a QuotaExceededError where they do not fit; what was begun is taken out. */
export async function keepFilm(files: readonly ChapterFile[], on: (part: number) => void, stop: AbortSignal): Promise<void> {
  const total = files.reduce((n, f) => n + f.file.size, 0), { quota, usage } = await navigator.storage.estimate()
  // The browser counts by the size of the disk and not by what is free on it (an iPhone's): that it fits is known once it is written.
  if (quota !== undefined && quota - (usage ?? 0) < total * 1.1) throw new DOMException('no room', 'QuotaExceededError')
  await sweepFilms().catch(() => {})
  void navigator.storage.persist?.().catch(() => {})
  const dir = await folder(true)
  if (!dir) throw new Error('no private files here')
  let done = 0
  for (const f of files) {
    const name = nameOf(refOf(f))
    try {
      const to = await (await dir.getFileHandle(name, { create: true })).createWritable()
      await f.file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(b, c) { on((done += b.byteLength) / total); c.enqueue(b) } })).pipeTo(to as unknown as WritableStream<Uint8Array>, { signal: stop })
    } catch (e) {
      for (const x of files) await dir.removeEntry(nameOf(refOf(x))).catch(() => {})
      throw e
    }
  }
}
/** Those of recordings that are in the library no more go. Answers with the bytes of the rest. `none`: all of them go. */
export async function sweepFilms(none = false): Promise<number> {
  const dir = await folder()
  if (!dir) return 0
  const want = new Set(none ? [] : (await getAll<SessionRecord>('sessions')).flatMap((r) => r.chapters.map(nameOf))), names: string[] = []
  let bytes = 0
  for await (const n of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(n)
  for (const n of names) {
    if (want.has(n)) bytes += await dir.getFileHandle(n).then((h) => h.getFile()).then((f) => f.size, () => 0)
    else await dir.removeEntry(n).catch(() => {})   // one that is being written is held by who writes it
  }
  return bytes
}
