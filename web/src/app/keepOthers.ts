// SRV-100: a day's files are put in at once, and one of them opens. The others are read by a press, one after the other, and put into the library as if each had been opened: the open one stays where it is.
import type { ChapterFile, Session } from '../contracts'
import { getAll } from '../store/db'
import { remember, type SessionRecord } from '../store/sessions'
import { updatePb } from '../store/pbs'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { coreUrl, unopened } from './boot'
import { store } from './store'

type Read = Extract<ScanWorkerMessage, { type: 'session' }>
let of: ChapterFile[] | null = null
/** Which of `others` (the first file of each) the library has. */
export async function look(files: ChapterFile[], others: ChapterFile[]): Promise<boolean[]> {
  of = files
  const all = await getAll<SessionRecord>('sessions'), kept = others.map(({ name, file }) => all.some((r) => r.chapters.some((c) => c.name === name && c.size === file.size && c.lastModified === file.lastModified)))
  if (of === files) store.set({ othersKept: kept })
  return kept
}
/** The recording with the file `want`, its g-meter with it; null: it cannot be read, or has nothing to time. */
function read(files: ChapterFile[], want: number): Promise<Read | null> {
  return new Promise((ok) => {
    const w = new Worker(scanWorkerUrl, { type: 'module' })
    let got: Read | null = null
    const end = (is: Read | null): void => { w.terminate(); ok(is) }
    w.onerror = () => end(got)
    w.onmessage = (e: MessageEvent<ScanWorkerMessage>) => {
      const m = e.data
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
export async function keepOthers(files: ChapterFile[], others: ChapterFile[], dir?: FileSystemDirectoryHandle): Promise<void> {
  if (store.get().keeping && store.get().keeping!.at < store.get().keeping!.of) return
  const names = store.get().others ?? [], kept = await look(files, others), todo = others.map((f, k) => [f, k] as const).filter(([, k]) => !kept[k]), lost: string[] = []
  const say = (at: number): void => { if (of === files) store.set({ keeping: { at, of: todo.length, lost } }) }
  for (const [i, [f, k]] of todo.entries()) {
    say(i)
    let is = false
    try {
      const m = await read(files, files.indexOf(f)), s: Session | undefined = m?.session, chapters = m?.chapters.map((n) => files[n]!) ?? []
      let full = false
      const rec = m && s ? await remember(s, chapters, { ...(dir ? { dir } : {}), video: m.video, otherRecordings: m.otherRecordings, short: () => (full = true) }) : null
      is = !!rec && !full
      if (rec) unopened.add(rec.id)
      if (rec && s) await updatePb(s, rec.id, rec.date).catch((e) => console.warn('[others] no best:', e))
    } catch (e) { console.warn('[others]', e) }
    if (!is) lost.push(names[k] ?? f.name)
  }
  await look(files, others)
  say(todo.length)
}
