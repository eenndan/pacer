// A race day of a club (SRV-98): what the store makes of each step against what the page makes of it, and who may read or write any of it. TypeScript of the page, so tsx runs it.
import { spawnSync } from 'node:child_process'
const here = new URL('.', import.meta.url).pathname
process.exit(spawnSync(`${here}../../../web/node_modules/.bin/tsx`, [`${here}of/race.ts`], { stdio: 'inherit' }).status ?? 1)
