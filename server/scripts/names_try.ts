// What the folding of names lays into one statement, however long they are and in whatever script: D1 takes two million bytes of a value, and this machine's takes more, so no server shows it (SRV-99).
// No server: npx tsx scripts/names_try.ts; scripts/try/lately.mjs asks it.
import type { Ctx } from '../src/ctx'
import { fold } from '../src/finds'
import type { Sql } from '../src/sql'

const names = [...Array.from({ length: 300 }, (_, i) => `Александр Константинов-Преображенский Вознесенск ${i}`), ...Array.from({ length: 40 }, (_, i) => 'ﷺ'.repeat(57) + i), ...Array.from({ length: 700 }, (_, i) => `Jürgen Straßmüller ${i}`)]
let left = names.map((name, i) => ({ kind: 'user', id: `u${i}`, name, other: `handle_${i}` })), most = 0, times = 0
const laid = new Set<string>(), size = (x: unknown) => (typeof x === 'string' ? Buffer.byteLength(x) : 0), lists = (s: Sql) => s.args.filter((x): x is string => typeof x === 'string' && x[0] === '[').map((x) => JSON.parse(x) as { id: string }[])
const c = { all: async () => left.slice(0, 500), batch: async (all: Sql[]) => {
  times++; most = Math.max(most, ...all.flatMap((s) => s.args.map(size)))
  for (const s of all) if (s.text.includes('INTO finds')) lists(s).flat().forEach((x) => laid.add(x.id))
  const gone = new Set(lists(all.at(-1)!).flat().map((x) => x.id)); left = left.filter((x) => !gone.has(x.id))
} } as unknown as Ctx
const done = await fold(c, 200)
console.log(`${names.length} names in ${times} turns, at most ${Math.round(most / 1e3)} KB in one value`)
process.exit(done && !left.length && laid.size === names.length && most < 2e6 ? 0 : 1)
