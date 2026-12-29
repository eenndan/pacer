// Lists and finding against the page's own pure functions over the same laps: they are TypeScript, so tsx runs it.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = fileURLToPath(new URL('.', import.meta.url))
process.exit(spawnSync(`${here}../../../web/node_modules/.bin/tsx`, [`${here}of/feeds.ts`], { stdio: 'inherit' }).status ?? 1)
