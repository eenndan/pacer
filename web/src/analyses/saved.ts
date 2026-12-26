// Comparisons the reader keeps (WEB-222). Collection: `analysis-saves`. Nobody else is told.
import { analysis } from '../community/api/analyses'
import { signedIn, whoReads } from '../community/reader'
import { collection } from '../community/store'
import type { Analysis } from '../community/types'

interface Kept { id: string; by: string; of: string; at: number }
const kept = collection<Kept>('analysis-saves')
export const SAVES = 'analysis-saves'
export const isSaved = async (id: string): Promise<boolean> => !!(await kept.get(`${(await whoReads()).id}|${id}`))
export async function saveAnalysis(id: string, on: boolean): Promise<void> {
  const r = await whoReads(), key = `${r.id}|${id}`
  signedIn(r)
  if (on) await kept.put({ id: key, by: r.id, of: id, at: Date.now() })
  else await kept.remove(key)
}
/** The last saved first; one that has gone is left out. */
export async function savedAnalyses(): Promise<Analysis[]> {
  const r = await whoReads(), mine = (await kept.list()).filter((k) => k.by === r.id).sort((a, b) => b.at - a.at)
  return (await Promise.all(mine.map((k) => analysis(k.of).catch(() => null)))).filter((x) => x !== null)
}
