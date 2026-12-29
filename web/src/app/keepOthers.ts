// SRV-100: a day's files are put in at once, and one of them opens. The others are read one after the other while its page is there, for all of the day to be on it (PutIn.tsx): when each was driven, its laps
// and its best. Read is not kept: that is a press, with who drove which. The open one stays where it is.
import type { ChapterFile, Session } from '../contracts'
import { getAll } from '../store/db'
import { homeOf, refsOf, remember, type SessionRecord } from '../store/sessions'
import { droveBy, updatePb } from '../store/pbs'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { coreUrl, unopened } from './boot'
import { driverOf, notMe } from './notMe'
import { store } from './store'

type Read = Extract<ScanWorkerMessage, { type: 'session' }>
export interface One { name: string; chapters: ChapterFile[] }
/** A recording of the drop, as its page has it. `k`: its place among the others; -1: the open one. `at`: when it was driven, ms; 0: not known (yet). */
export interface Row { k: number; name: string; at: number; laps: number; bestS: number | null; /** A part of it is missing. */ part: boolean; driver: string; kept: boolean; /** Marked "Not me", and not kept so yet. */ his: boolean; /** Not read yet; or why it cannot be. */ wait?: true; no?: string }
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
    const r = recordOf(all, o), m = got.get(fileOf(o)), base = { k, name: o.name, at: 0, laps: 0, bestS: null, part: lost(o).length > 0, driver: r?.driver ?? '', kept: !!r, his: notMe.files.has(fileOf(o)) }
    const read = m && says(m.session)
    // Kept, it may have another start line by now than it was read with.
    return r ? { ...base, at: r.wall ?? 0, laps: r.lapCount, bestS: r.fastestS, part: base.part || !!read?.part } : read ? { ...base, ...read, part: base.part || read.part } : m === null ? { ...base, no: 'no GPS, or it can’t be read' } : { ...base, wait: true }
  })
  store.set({ beside: { rows: [{ k: -1, name: is.open.name, ...says(is.open), driver: own?.driver ?? '', kept: !!own, his: !!store.get().files[0] && notMe.files.has(store.get().files[0]!.file) }, ...rows].sort((a, b) => (a.at || Infinity) - (b.at || Infinity)), ...(keeping ? { keeping } : {}) } })
}
/** A drop was read, and one of it is open. */
export function look(files: ChapterFile[], others: One[], open: Session): void {
  if (now.files !== files) notMe.who = ''
  now = { files, others, open }
  void tell()
  void run()
}
addEventListener('pacer-kept', () => { void tell(); void run() })   // or taken out
let late = store.get().late
store.subscribe((s) => { if (s.late !== late) { late = s.late; void tell() } })   // its laps begin elsewhere now
/** "Not me", or me after all. */
export function mark(k: number): void {
  const file = k < 0 ? store.get().files[0]?.file : fileOf(now.others[k]!), b = store.get().beside
  if (!file || !b) return
  if (!notMe.files.delete(file)) notMe.files.add(file)
  store.set({ beside: { ...b, rows: b.rows.map((r) => (r.k === k ? { ...r, his: notMe.files.has(file) } : r)) } })
}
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
/** All of them, into the library, each with who drove it. Answers what is to be said; '': all went well. */
export async function keepDay(dir?: FileSystemDirectoryHandle): Promise<string> {
  if (keeping) return ''
  const { files, others, open } = now, st = store.get(), all = (): Promise<SessionRecord[]> => getAll<SessionRecord>('sessions'), his: SessionRecord[] = []
  let full = false, n = 0
  const base = { ...(dir ? { dir } : {}), short: () => (full = true), whole: true }
  keeping = 1
  try {
    if (!open || st.session !== open) return ''
    // The open one first: it is kept by itself, unless there was no room.
    const by = driverOf(st.files[0]), own = homeOf(await all(), open.key, refsOf(st.files)) ?? await remember(open, st.files, { ...base, video: st.video, otherRecordings: st.otherRecordings, driver: by })
    if (own && by) await droveBy([own], by)
    if (own) n++
    for (const [k, o] of others.entries()) {
      const m = got.get(fileOf(o)), was = recordOf(await all(), o), who = driverOf(o.chapters[0])
      if (was) { n++; if (who) his.push(was); continue }   // kept meanwhile, it may have another start line by now
      if (!m) continue
      if (!own || full) break
      keeping = k + 1
      await tell()
      const rec = await remember(m.session, m.chapters.map((n) => files[n]!), { ...base, video: m.video, otherRecordings: m.otherRecordings, driver: who })
      if (!rec) break
      n++
      unopened.add(rec.id)
      if (lost(o).length) partly.add(fileOf(o))
      if (who) his.push(rec)
      else await updatePb(m.session, rec.id, rec.date).catch((e) => console.warn('[others] no best:', e))
    }
    if (his.length) await droveBy(his, notMe.who.trim() || 'Somebody else')
    const could = 1 + others.filter((o) => got.get(fileOf(o)) !== null).length
    if (n < could) return `${full ? 'No room left in this browser' : "This browser's storage refused it"}: ${n} of ${could} are kept.`
    notMe.files.clear()
    return ''
  } catch (e) { console.warn('[others]', e); return "This browser's storage refused it. Try again." } finally {
    keeping = 0
    await tell().catch(() => {})
  }
}
