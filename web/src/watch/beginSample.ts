// Where a sample lap's film begins, worked out ahead (beginTable.ts): known before the film is drawn, so that it is drawn from there.
import { TABLE } from './beginTable'

const rows = TABLE.split(' ')
/** null: not one of the sample's. `toMs`: how far the lap is from the record the figures are of. */
export function sampleRow(id: string): { n: number; f: number; ms: number; toMs: number } | null {
  const row = /^s\d+$/.test(id) ? rows[Number(id.slice(1)) - 1] : undefined
  if (!row) return null
  const [n, f, ms, toMs] = row.split(',').map(Number) as [number, number, number, number]
  return { n, f: f / 1e4, ms, toMs }
}
