// What is found, listed and counted without reading all there is, against the rule over everything in the store (SRV-99): TypeScript of the page, so tsx runs it.
import { spawnSync } from 'node:child_process'
const here = new URL('.', import.meta.url).pathname
process.exit(spawnSync(`${here}../../../web/node_modules/.bin/tsx`, [`${here}of/order.ts`], { stdio: 'inherit' }).status ?? 1)
