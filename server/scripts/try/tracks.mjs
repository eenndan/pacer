// What the server counts in SQL against what the page's own pure functions say of the same laps: they are TypeScript, so tsx runs it.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = fileURLToPath(new URL('.', import.meta.url))
process.exit(spawnSync(`${here}../../../web/node_modules/.bin/tsx`, [`${here}of/tracks.ts`], { stdio: 'inherit' }).status ?? 1)
