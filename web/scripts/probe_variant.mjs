// Temporary (SRV-94): the feed built another way, to see what the standstill hangs on.
import { readFileSync, writeFileSync } from 'node:fs'
const f = 'src/social/Watch.tsx', s = readFileSync(f, 'utf8'), old = 'const slots = [i - 1, i, i + 1].filter('
if (!s.includes(old)) throw new Error('not found')
const how = { rest: 'const slots = (settled ? [i - 1, i, i + 1] : [...new Set([from - 1, from, from + 1, i])].sort((a, b) => a - b)).filter(', kept: 'const slots = Array.from({ length: i + 2 }, (_, j) => j).filter(' }[process.argv[2]]
writeFileSync(f, s.replace(old, how)); console.log(how)
