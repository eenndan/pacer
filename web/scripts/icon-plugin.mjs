// The icons of the first screen are in kit/icons.ts, the others in kit/iconsMore.ts (SRV-96). Each module that has one of those others' names in quotes gets that file as an
// import, so what brings the module brings them, and they are there before it runs. Too many is harmless (a word that is a name by chance); too few cannot be, for a name is written out somewhere.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const kit = fileURLToPath(new URL('../src/kit/', import.meta.url)), web = join(kit, '../..')
const namesIn = (file) => [...readFileSync(join(kit, file), 'utf8').matchAll(/^  '([a-z0-9-]+)': \[/gm)].map((m) => m[1])

export function iconPlugin() {
  // Not `x['rows']`: that is a key. And nothing in src/analysis/: it calculates and draws no icon, its 'star' and 'clock' are words.
  const more = join(kit, 'iconsMore.ts'), one = new RegExp(`(?<!\\w\\[)["'](?:${namesIn('iconsMore.ts').join('|')})["']`)
  return {
    name: 'pacer-icons',   // after what online/instead.mjs puts in, which may name an icon too
    transform(code, id) {
      const file = id.split('?')[0]
      if (!file.startsWith(web) || file.includes('/node_modules/') || !/\.tsx?$/.test(file) || file.includes('/src/analysis/') || /\/kit\/icons(More)?\.ts$/.test(file)) return
      return one.test(code) ? { code: `import ${JSON.stringify(more)};${code}`, map: null } : undefined   // on the first line: the lines stay where they were
    },
  }
}
