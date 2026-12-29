// No script plays a film aloud on the machine it runs on: WebKit and Firefox come from quiet.mjs alone (SRV-68), and Chrome keeps Playwright's own muting.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url)), wrong = []
for (const dir of ['web/scripts', 'web/src', 'web/online', 'server/scripts']) for (const f of readdirSync(join(root, dir), { recursive: true })) {
  if (!/\.m?[jt]s$/.test(f) || f.includes('node_modules') || /(^|\/)quiet(_check)?\.mjs$/.test(f)) continue
  const text = readFileSync(join(root, dir, f), 'utf8')
  for (const m of text.matchAll(/(?:\{([^{}]*)\}|(\w+|\* as \w+))\s*(?:from\s*|=[^\n;]{0,120}?\()['"]playwright(?:-core|-webkit|-firefox)?['"]/g)) if (m[2] || /webkit|firefox/.test(m[1])) wrong.push(`${dir}/${f}: WebKit and Firefox are launched through web/scripts/quiet.mjs, which keeps them silent`)
  if (/ignoreDefaultArgs[^\n]*(true|mute-audio)/.test(text)) wrong.push(`${dir}/${f}: Chrome is started without Playwright's --mute-audio`)
}
for (const w of new Set(wrong)) console.error(w)
if (!wrong.length) console.log('every browser of the scripts is silent')
process.exit(wrong.length ? 1 : 0)
