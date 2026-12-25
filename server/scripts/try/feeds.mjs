// Lists and finding against the page's own pure functions over the same laps: they are TypeScript, so tsx runs it.
import { spawnSync } from 'node:child_process'
const here = new URL('.', import.meta.url).pathname
process.exit(spawnSync(`${here}../../../web/node_modules/.bin/tsx`, [`${here}of/feeds.ts`], { stdio: 'inherit' }).status ?? 1)
