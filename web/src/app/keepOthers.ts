// SRV-100: a day's files are put in at once, and one of them opens. The others are read by a press, one after the other, and put into the library as if each had been opened: the open one stays where it is.
import type { ChapterFile } from '../contracts'
import { getAll } from '../store/db'
import { remember, type SessionRecord } from '../store/sessions'
import { updatePb } from '../store/pbs'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { coreUrl, unopened } from './boot'
import { store } from './store'

type Read = Extract<ScanWorkerMessage, { type: 'session' }>
export interface One { name: string; chapters: ChapterFile[] }
/** What the page that is shown now was chosen from. A run that was begun on another goes on, and says nothing here. */
let now: { files: ChapterFile[]; others: One[] } = { files: [], others: [] }, running: ChapterFile[] | null = null
/** By its first file: kept as far as it can be read, though a chapter is missing; and why another cannot be. */
const partly = new WeakSet<File>(), no = new WeakMap<File, string>()
const fileOf = (o: One): File => o.chapters[0]!.file as File
const SILENT_MS = 60_000
/** Whether whoever began it is still the one whose library this is (instead.mjs). */
const begun = (): (() => boolean) => () => true

const inLibrary = (all: SessionRecord[], o: One): boolean => partly.has(fileOf(o)) || all.some((r) => o.chapters.every(({ name, file }) => r.chapters.some((c) => c.name === name && c.size === file.size && c.lastModified === file.lastModified)))
const has = async (o: One): Promise<boolean> => inLibrary(await getAll<SessionRecord>('sessions'), o)
/** What the page says: of its own files alone. */
async function tell(run?: { files: ChapterFile[]; at: number; of: number }): Promise<void> {
  const { files, others } = now, all = await getAll<SessionRecord>('sessions'), kept = others.filter((o) => inLibrary(all, o)), lost = others.flatMap((o) => no.get(fileOf(o)) ?? [])
  if (now.files === files && now.others === others) store.set({ beside: { all: others.length, kept: kept.length, more: others.filter((o) => !kept.includes(o) && !no.get(fileOf(o))?.length).length, lost, ...(run?.files === files ? { at: run.at, of: run.of } : {}) } })
}
/** A drop was read, and one of it is open. */
export function look(files: ChapterFile[], others: One[]): Promise<void> {
  now = { files, others }
  return running === files ? Promise.resolve() : tell()
}
/** The recording with the file `want`, its g-meter with it; null: it cannot be read, or has nothing to time; 'silent': the browser ended the reader. */
function read(files: ChapterFile[], want: number): Promise<Read | null | 'silent'> {
  return new Promise((ok) => {
    const w = new Worker(scanWorkerUrl, { type: 'module' })
    let got: Read | null = null, late = 0
    const end = (is: Read | null | 'silent'): void => { clearTimeout(late); w.terminate(); ok(is) }, wait = (): void => { clearTimeout(late); late = window.setTimeout(() => end(got ?? 'silent'), SILENT_MS) }
    wait()
    w.onerror = () => end(got)
    w.onmessage = (e: MessageEvent<ScanWorkerMessage>) => {
      const m = e.data
      wait()
      if (m.type === 'error') return end(null)
      if (m.type === 'late') {
        for (const [k, v] of Object.entries(m.patch)) if (v === undefined) delete (got!.session as unknown as Record<string, unknown>)[k]; else (got!.session as unknown as Record<string, unknown>)[k] = v
        return end(got)
      }
      // Where that one fails the worker goes on to another: that is none of its own.
      if (m.type === 'session') { if (!m.chapters.includes(want) || m.session.videoOnly) return end(null); got = m; if (!m.more) end(got) }
    }
    w.postMessage({ files: files.map(({ file, name, dir }) => ({ file, name, dir })), coreUrl: coreUrl(), want } satisfies ScanRequest)
  })
}
export async function keepOthers(dir?: FileSystemDirectoryHandle): Promise<void> {
  if (running) return void import('../kit/toast').then(({ toast }) => toast('Another day is still being read for your library. Try again when it is done.', { bad: true }))
  const { files, others } = now
  running = files
  let says: string | null = null
  const same = begun()
  try {
    const all = await getAll<SessionRecord>('sessions'), todo = others.filter((o) => !inLibrary(all, o) && !no.get(fileOf(o)))
    for (const [at, o] of todo.entries()) {
      await tell({ files, at, of: todo.length })
      if (await has(o)) continue   // it was opened meanwhile, and may have another start line by now
      const m = await read(files, files.indexOf(o.chapters[0]!))
      if (m === 'silent') { says = 'The browser stopped reading. Try again, and leave this page open.'; break }
      if (!m) { no.set(fileOf(o), `${o.name} is not kept: it can't be read, or has no GPS.`); continue }
      if (!same()) return
      if (await has(o)) continue
      const chapters = m.chapters.map((n) => files[n]!), missing = o.chapters.filter((c) => !chapters.includes(c)).map((c) => c.name)
      let full = false
      const rec = await remember(m.session, chapters, { ...(dir ? { dir } : {}), video: m.video, otherRecordings: m.otherRecordings, short: () => (full = true), whole: true })
      if (!rec) { says = full ? 'No room left in this browser for more.' : "This browser's storage refused it. Try again."; break }
      unopened.add(rec.id)
      if (missing.length) { partly.add(fileOf(o)); no.set(fileOf(o), `${missing.join(', ')} couldn't be read: copy ${missing.length > 1 ? 'them' : 'it'} from the card again.`) }
      await updatePb(m.session, rec.id, rec.date).catch((e) => console.warn('[others] no best:', e))
    }
  } catch (e) { console.warn('[others]', e); says = "This browser's storage refused it. Try again." } finally {
    running = null
    await tell().catch(() => {})
    if (says && now.files === files) void import('../kit/toast').then(({ toast }) => toast(says!, { bad: true }))
  }
}
