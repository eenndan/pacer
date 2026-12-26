// lines.ts on a full store: each line comes out as the very numbers that went in; how large and how long (SRV-85). try/lines.mjs has the rules; this has the figures.
//   PACER_SERVER=http://127.0.0.1:<port> node scripts/lines_try.mjs
import { isDeepStrictEqual as eq } from 'node:util'
import { as } from './client.mjs'
import { packing, unpackedIn } from '../src/lines.ts'
const me = await as('many_7')
for (const [path, ...a] of [['social/userLaps', 'many_7', null, 100], ['social/explore'], ['social/feed']]) {
  const v = await me.ask(path, ...a), whole = JSON.stringify(v), t = performance.now(), p = JSON.stringify(v, packing), u = performance.now(), back = unpackedIn(JSON.parse(p)), e = performance.now()
  console.log(`${eq(back, v) ? 'ok  ' : 'FAIL'} ${path}: ${(whole.length / 1024).toFixed(1)} KB, ${(p.length / 1024).toFixed(1)} packed; ${(u - t).toFixed(1)} ms to pack, ${(e - u).toFixed(1)} to read`)
}
