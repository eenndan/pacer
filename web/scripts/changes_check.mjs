// The changelog fragments, changes/*.md, held to the shape of tests/test_version.py before a push and not at the batch into main.
// That test, by way of `parse_fragment` in studio/dev/changelog.py, is the authority; this mirrors it. Another directory may be named.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = process.argv[2] ?? fileURLToPath(new URL('../../changes', import.meta.url))
const GROUPS = ['Added', 'Changed', 'Fixed'], WIDTH = 100, LINES = 2

/** [line, what is wrong] of one fragment. */
function wrongIn(text) {
  const wrong = [], groups = []
  let group = null, entry = null
  text.split(/\r\n|\n|\r/).forEach((line, i) => {
    const n = i + 1, head = /^### (.*?)\s*$/.exec(line)
    if (!line.trim() || /^\[[^\]]+\]:\s*\S/.test(line)) return
    if (head) {
      if (!GROUPS.includes(head[1])) wrong.push([n, `"### ${head[1]}": the groups are ${GROUPS.join(', ')}`])
      else if (groups.some((g) => g.name === head[1])) wrong.push([n, `a second "### ${head[1]}"`])
      group = { name: head[1], n, entries: 0 }
      groups.push(group)
      entry = null
      return
    }
    if (line.startsWith('- ')) {
      if (!group) { wrong.push([n, 'a bullet before any "### " heading']); return }
      group.entries++
      entry = { n, lines: 1 }
    } else if (/^\s/.test(line)) {
      if (!entry) { wrong.push([n, 'an indented line that belongs to no "- " bullet']); return }
      if (++entry.lines === LINES + 1) wrong.push([entry.n, `a bullet of more than ${LINES} lines`])
    } else {
      wrong.push([n, group ? 'prose under a heading: an entry begins with "- "' : 'text before the first "### " heading'])
      entry = null
      return
    }
    const long = [...line].length   // characters, as Python counts them: neither bytes nor UTF-16 halves
    if (long > WIDTH) wrong.push([n, `${long} characters, at most ${WIDTH}`])
  })
  for (const g of groups) if (!g.entries) wrong.push([g.n, `"### ${g.name}" has no entries`])
  if (!groups.length) wrong.push([1, 'no "### Added", "### Changed" or "### Fixed" heading'])
  return wrong
}

const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort()
const bad = files.flatMap((f) => wrongIn(readFileSync(join(dir, f), 'utf8')).map(([n, what]) => `changes/${f}:${n}: ${what}`))
if (bad.length) console.log(bad.join('\n'))
else console.log(`changes: ${files.length} fragments, each as the changelog takes it`)
process.exit(bad.length ? 1 : 0)
