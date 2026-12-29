// What is said to who does not see the page, read out of its source (SRV-105): a slider has words for where it stands ("61.9599780701754" is what a reader says else), and nobody is called "You's".
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('..', import.meta.url)), wrong = []
/** Whose words another file gives it. */
const GIVEN = ['src/compare/Scrubber.tsx' /* ComparePlayer.tsx: it knows the lap, the corner and the gap */]
let sliders = 0
for (const f of ['src', 'online'].flatMap((d) => readdirSync(join(web, d), { recursive: true }).filter((f) => /\.tsx$/.test(f)).map((f) => join(d, f)))) {
  const s = readFileSync(join(web, f), 'utf8'), given = GIVEN.includes(f)
  let words = (s.match(/\binWords\(/g) ?? []).length
  for (const m of s.matchAll(/<input\b[^]*?type="range"[^]*?\/>/g)) {
    // From the last `<input` before it: one that stands before in the same line is another.
    const from = m[0].lastIndexOf('<input'), tag = m[0].slice(from), line = s.slice(0, m.index + from).split('\n').length
    sliders++
    if (!/aria-valuetext=/.test(tag) && !given && words-- < 1) wrong.push(`${f}:${line} a slider without words for where it stands: aria-valuetext, or inWords() of kit/inWords.ts where it moves by itself`)
  }
  // On the pages that call the reader "You" (compare/names.ts): a name and what is theirs.
  if (/^src\/(compare|cards)\//.test(f)) s.split('\n').forEach((l, i) => { for (const [, x] of l.matchAll(/\$?\{((?:who\[\w+\]\.name|names\[[^\]]+\]!?|name|props\.name))\}['’]s /g)) if (!l.includes("'You' ?")) wrong.push(`${f}:${i + 1} "${x}'s" is "You's" where it is one's own: ofName() of compare/names.ts`) })
}
if (sliders < 12) wrong.push(`only ${sliders} sliders were found: is it looked at any more?`)
if (wrong.length) { console.error(wrong.map((w) => `FAIL  ${w}`).join('\n')); process.exit(1) }
console.log(`ok    ${sliders} sliders say where they stand, and nobody is called "You's"`)
