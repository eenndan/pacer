// SRV-103: a recording's files dealt to the cameras they are of (seams.ts). Its own chunk: read only where two files have one name, or the chapters do not go on from each other.
import type { ChapterFile, Recording } from '../contracts'
import { parseGoProName, readRecording } from './index'
import { dealt, endsOf, twice, type Ends } from './seams'

/** `rec` as the recordings it is, the newest first; [rec] where it is one. `twins`: files by the names of its own that were put aside for them. */
export async function takeApart(rec: Recording, twins: ChapterFile[], began: Map<Recording, number>, onProgress?: (done: number, total: number) => void): Promise<Recording[]> {
  const files = [...rec.chapters, ...twins], broken: ChapterFile[] = []
  const ends = async (file: ChapterFile, k: number): Promise<Ends | null> => {
    try { return endsOf(await readRecording({ key: rec.key, chapters: [file] }, (done, total) => onProgress?.(k + done / (total || 1), files.length)), 0) } catch { return null }
  }
  const all: { file: ChapterFile; n: number; ends: Ends | null }[] = []
  for (const [k, file] of files.entries()) {
    const n = parseGoProName(file.name)?.chapter ?? 0, is = await ends(file, k), same = all.filter((x) => x.n === n)
    // A second copy: the same first fix, or as many bytes where there is none to compare.
    if (twins.includes(file) && same.some((x) => (is?.head && x.ends?.head ? twice(x.ends, is) : x.file.file.size === file.file.size))) continue
    // One that cannot be read may be another kart's: by itself, for it to be named with what is wrong with it.
    if (twins.includes(file) && !is) { broken.push(file); continue }
    all.push({ file, n, ends: is })
  }
  const made = (r: ChapterFile[]): number => Math.max(...r.map((c) => (c.file as File).lastModified ?? 0)), out = [...dealt(all), ...broken.map((file) => [{ file, ends: null }])]
  if (out.length < 2) return [rec]
  return out.map((g) => {
    const r = { key: rec.key, chapters: g.map((x) => x.file) }, head = g[0]!.ends?.head
    if (head) began.set(r, head.ms - 1000 * head.s)
    return r
  }).sort((a, b) => made(b.chapters) - made(a.chapters))
}
