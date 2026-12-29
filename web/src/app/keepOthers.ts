// SRV-100: a day's files are put in at once, and one of them opens. The others are read one after the other while its page is there, for all of the day to be on it (PutIn.tsx): when each was driven, its laps
// and its best. Read is not kept: that is a press, with who drove which. The open one stays where it is.
import type { ChapterFile, Session } from '../contracts'
import { getAll } from '../store/db'
import { homeOf, refsOf, remember, type SessionRecord } from '../store/sessions'
import { droveBy, updatePb } from '../store/pbs'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { coreUrl, unopened } from './boot'
import { store } from './store'

type Read = Extract<ScanWorkerMessage, { type: 'session' }>
export interface One { name: string; chapters: ChapterFile[] }
/** A recording of the drop, as its page has it. `k`: its place among the others; -1: the open one. `at`: when it was driven, ms; 0: not known (yet). */
export interface Row { k: number; name: string; at: number; laps: number; bestS: number | null; /** A part of it is missing. */ part: boolean; driver: string; kept: boolean; /** Not read yet; or why it cannot be. */ wait?: true; no?: string }
export interface Beside { rows: Row[]; /** So many are being put into the library. */ keeping?: number }

/** What the page that is shown now was chosen from. */
let now: { files: ChapterFile[]; others: One[]; open: Session | null } = { files: [], others: [], open: null }, reading = false, keeping = 0
/** By its first file, for as long as the page is there: what was read; null: it cannot be. And those that are kept as far as they can be read, though a chapter is missing. */
const got = new WeakMap<File, Read | null>(), partly = new WeakSet<File>()
const fileOf = (o: One): File => o.chapters[0]!.file as File
const SILENT_MS = 60_000

const recordOf = (all: SessionRecord[], o: One): SessionRecord | undefined => all.find((r) => o.chapters[partly.has(fileOf(o)) ? 'some' : 'every'](({ name, file }) => r.chapters.some((c) => c.name === name && c.size === file.size && c.lastModified === file.lastModified)))
const lost = (o: One): string[] => { const m = got.get(fileOf(o)); return m ? o.chapters.filter((c) => !m.chapters.some((n) => c === now.files[n] || c.name === now.files[n]?.name)).map((c) => c.name) : [] }
const says = (s: Session): Pick<Row, 'at' | 'laps' | 'bestS' | 'part'> => ({ at: s.stats?.report?.wall ?? 0, laps: s.laps.filter((l) => l.valid).length, bestS: s.summary.fastestS, part: !!(s.raw.absentChapters?.length || s.raw.unreadChapters?.length) })
async function tell(): Promise<void> {
  const is = now, all = await getAll<SessionRecord>('sessions').catch((): SessionRecord[] => []), own = is.open && homeOf(all, is.open.key, refsOf(store.get().files))
  if (now !== is || !is.open || store.get().session !== is.open) return
  const rows = is.others.map((o, k): Row => {
    const r = recordOf(all, o), m = got.get(fileOf(o)), base = { k, name: o.name, at: 0, laps: 0, bestS: null, part: lost(o).length > 0, driver: r?.driver ?? '', kept: !!r }
    return m ? { ...base, ...says(m.session), part: base.part || says(m.session).part } : r ? { ...base, at: r.wall ?? 0, laps: r.lapCount, bestS: r.fastestS } : m === null ? { ...base, no: 'no GPS, or it can’t be read' } : { ...base, wait: true }
  })
  store.set({ beside: { rows: [{ k: -1, name: is.open.name, ...says(is.open), driver: own?.driver ?? '', kept: !!own }, ...rows].sort((a, b) => (a.at || Infinity) - (b.at || Infinity)), ...(keeping ? { keeping } : {}) } })
}
/** A drop was read, and one of it is open. */
export function look(files: ChapterFile[], others: One[], open: Session): void {
  now = { files, others, open }
  void tell()
  void run()
}
addEventListener('pacer-kept', () => void tell())
// A phone ends what reads while nobody looks: it goes on where it was. And another tab may have kept them, or said who drove.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { void tell(); void run() } })

async function run(): Promise<void> {
  if (reading) return
  reading = true
  try {
    for (;;) {
      const { files, others } = now, all = await getAll<SessionRecord>('sessions').catch((): SessionRecord[] => []), o = others.find((x) => got.get(fileOf(x)) === undefined && !recordOf(all, x))
      if (!o) break
      const m = await read(files, files.indexOf(o.chapters[0]!))
      if (m === 'silent') break
      got.set(fileOf(o), m)
      await tell()
    }
  } finally { reading = false }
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
/** Those that were read, into the library; `his`: the places of those that `who` drove. Answers what is to be said; '': all went well. */
export async function keepDay(his: readonly number[], who: string, dir?: FileSystemDirectoryHandle): Promise<string> {
  if (keeping) return ''
  const { files, others, open } = now
  keeping = 1
  try {
    for (const [k, o] of others.entries()) {
      const m = got.get(fileOf(o))
      if (!m || recordOf(await getAll<SessionRecord>('sessions'), o)) continue   // kept meanwhile, it may have another start line by now
      keeping = k + 1
      await tell()
      let full = false
      const rec = await remember(m.session, m.chapters.map((n) => files[n]!), { ...(dir ? { dir } : {}), video: m.video, otherRecordings: m.otherRecordings, short: () => (full = true), whole: true })
      if (!rec) return full ? 'No room left in this browser for more.' : "This browser's storage refused it. Try again."
      unopened.add(rec.id)
      if (lost(o).length) partly.add(fileOf(o))
      if (!his.includes(k)) await updatePb(m.session, rec.id, rec.date).catch((e) => console.warn('[others] no best:', e))
    }
    const all = await getAll<SessionRecord>('sessions'), those = his.flatMap((k) => (k < 0 ? open && all.find((r) => r.key === open.key && r.bytes === open.bytes) : recordOf(all, others[k]!)) ?? [])
    if (those.length) await droveBy(those, who)
    return ''
  } catch (e) { console.warn('[others]', e); return "This browser's storage refused it. Try again." } finally {
    keeping = 0
    await tell().catch(() => {})
  }
}
