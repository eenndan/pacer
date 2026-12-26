// Where each lap of a feed begins (WEB-329), and what is said of it. A sample lap's is known ahead (beginSample.ts); that of a lap held against one of the
// reader's own, or of a lap that somebody shared here, is worked out once, while nothing is swiped, and kept in this browser's notes.
import { gap } from '../app/format'
import { askCompare } from '../compare/ask'
import { collection } from '../community/store'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { atFraction } from '../social/maths'
import { type Begin, actionOf } from './action'
import { sampleRow } from './beginSample'
import './begin.css'

export interface Told extends Begin { says: string }
/** Good for these two laps, and for this build, as in community/api/corners.ts. `at` null: a lap with no corner. */
interface Note { id: string; by: string; of: string; at: Told | null }
const notes = collection<Note>('~begins'), BUILD = import.meta.url.replace(/[?#].*/, '').split('/').pop(), known = new Map<string, { of: string; at: Told | null }>()
let kept: Promise<Map<string, Note>> | null = null
const told = (b: Begin, to: string): Told => ({ ...b, says: b.ms ? `C${b.n} · ${gap(b.ms / 1000)} to ${to}` : `C${b.n} · slowest corner` })

/** At once; null: from the line. */
export const beginNow = (p: LapPost): Told | null => known.get(p.id)?.at ?? null

interface Job { post: LapPost; rival: LapPost | null; to: string; of: string; done: () => void }
const jobs = new Map<string, Job>()
let resting = true, busy = false
/** While a finger is on its way to the next lap nothing is worked out. */
export function atRest(on: boolean): void { resting = on; if (on) void work() }
async function work(): Promise<void> {
  if (busy) return
  busy = true
  for (let j: Job | undefined; resting && !document.hidden && (j = jobs.values().next().value);) {
    const { post, rival, of } = j
    jobs.delete(post.id)
    try {
      const [page, ...laps] = await Promise.all([api.track(post.track.id), api.telemetry(post.id), ...(rival ? [api.telemetry(rival.id)] : [])])
      const b = actionOf(await askCompare({ laps, ref: 0, outline: page.track.outline })), at = b && told(b, j.to)
      known.set(post.id, { of, at })
      void notes.put({ id: post.id, by: 'me', of, at }).catch(() => {})
      j.done()
    } catch { /* gone meanwhile, or no worker: from the line, and asked again another time */ }
    await new Promise((ok) => setTimeout(ok, 60))
  }
  busy = false
}

/** Knows of these laps what can be known without a sum; the rest is begun, and `done` is called as each is there. */
export async function ready(posts: readonly LapPost[], done: () => void = () => {}): Promise<void> {
  const had = await (kept ??= notes.list().then((all) => new Map(all.map((n) => [n.id, n])))), at = new Map<string, Promise<LapPost[]>>()
  const mineAt = (id: string) => { let m = at.get(id); if (!m) at.set(id, (m = api.myLaps(id))); return m }
  await Promise.all(posts.map(async (p) => {
    const row = sampleRow(p.id)
    // The figures of the table are of the record that stood when it was made.
    const same = !!row && p.toRecordS != null && Math.round(1000 * p.toRecordS) === row.toMs, there = row && told({ ...row, s: atFraction(p.trace.t, row.f) }, 'the record')
    // Both at once where both are likely wanted: the film waits for this (SRV-92).
    const [laps, first] = await Promise.all([mineAt(p.track.id), same ? null : api.recordBook(p.track.id)])
    const own = laps.filter((q) => q.id !== p.id && q.vehicleClass === p.vehicleClass).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
    if (same && !own) return void known.set(p.id, { of: '', at: there })
    const rival = own ?? first?.[0]?.classes.find((c) => c.vehicleClass === p.vehicleClass)?.lap ?? null, vs = rival?.id === p.id ? null : rival
    const of = `${BUILD} ${p.lapTimeS} ${vs?.id} ${vs?.lapTimeS}`, was = known.get(p.id), note = had.get(p.id)
    if (was?.of === of) return
    if (note?.of === of && !import.meta.env.DEV) return void known.set(p.id, { of, at: note.at })
    known.set(p.id, { of: '', at: same ? there : null })
    jobs.set(p.id, { post: p, rival: vs, to: own ? 'your best' : 'the record', of, done })
  }))
  setTimeout(() => void work(), 400)
}

/** The film for a picture that moves (kit/Media.tsx), from there; the corner is named on it for a moment. */
export async function filmOf(p: LapPost): Promise<{ url: string; at: number; live: (box: HTMLElement) => void } | null> {
  const [{ media }] = await Promise.all([api.post(p.id), ready([p]).catch(() => {})]), v = media?.video, b = beginNow(p)
  return v ? { url: v.url, at: b ? atFraction(v.t, b.f) : 0, live: (box) => { if (b) name(box, b.says) } } : null
}
function name(box: HTMLElement, says: string): void {
  const s = document.createElement('span')
  s.className = 'w-at passing'
  s.textContent = says
  s.onanimationend = () => s.remove()
  box.append(s)
}
