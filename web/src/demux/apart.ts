// SRV-103: a recording's files dealt to the cameras they are of (seams.ts). Its own chunk: read only where two files have one name, or the chapters do not go on from each other.
import type { ChapterFile, Recording } from '../contracts'
import { parseGoProName, readRecording } from './index'
import { dealt, endsOf, twice, type Ends } from './seams'

/** `rec` as the recordings it is, the newest first; [rec] where it is one. `twins`: files by the names of its own that were put aside for them. */
export async function takeApart(rec: Recording, twins: ChapterFile[]): Promise<Recording[]> {
  const ends = async (file: ChapterFile): Promise<Ends | null> => { try { return endsOf(await readRecording({ key: rec.key, chapters: [file] }), 0) } catch { return null } }
  const all: { file: ChapterFile; n: number; ends: Ends | null }[] = []
  for (const file of [...rec.chapters, ...twins]) {
    const n = parseGoProName(file.name)?.chapter ?? 0, is = await ends(file), same = all.filter((x) => x.n === n)
    // A copy that is not whole has nothing to read, or begins as the whole one does: that one is there already.
    if (twins.includes(file) && (!is || same.some((x) => x.ends && twice(x.ends, is)))) continue
    all.push({ file, n, ends: is })
  }
  const made = (r: ChapterFile[]): number => Math.max(...r.map((c) => (c.file as File).lastModified ?? 0)), out = dealt(all).map((g) => g.map((x) => x.file)).sort((a, b) => made(b) - made(a))
  return out.length > 1 ? out.map((chapters) => ({ key: rec.key, chapters })) : [rec]
}
