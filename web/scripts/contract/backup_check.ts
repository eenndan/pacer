/// <reference types="node" />
// WEB-164: nothing the app keeps is left out of a restore without a word. Every field of every kind (backup.ts, held to the types) goes through
// what a restore lets in (backupCheck.ts), and every name in localStorage is a setting it knows or on the list. Exit 0: all held.
//
//   cd web && npx tsx scripts/contract/backup_check.ts

import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'

// The modules bring their looks along.
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) })
Object.assign(globalThis, { self: globalThis, location: { search: '', hash: '' }, document: { title: '' }, ResizeObserver: class {}, devicePixelRatio: 1, matchMedia: () => ({ addEventListener: () => {} }), addEventListener: () => {} })   // what they ask a page for as they load
const { LEFT, LEFT_SETTINGS, SAMPLES, lostIn, names, paths } = await import('./backup'), { FIELDS, SETTINGS, record } = await import('../../src/social/backupCheck')
let bad = 0
const fail = (line: string) => { bad++; console.log(`FAIL ${line}`) }

for (const [kind, v] of Object.entries(SAMPLES)) {
  for (const p of lostIn(kind, v)) fail(`${kind}: a restore loses ${p || 'all of it'}. Take it in backupCheck.ts, or say in LEFT (backup.ts) why not`)
  for (const p of Object.keys(LEFT[kind] ?? {})) if (!paths(v).has(p)) fail(`${kind}: ${p} is on the list and in no record`)
  if (FIELDS[kind] !== names(v)) fail(`${kind}: FIELDS in backupCheck.ts has '${FIELDS[kind]}', and the records have '${names(v)}'`)
}
for (const k of Object.keys(FIELDS)) if (!(k in SAMPLES)) fail(`${k}: no record of it in backup.ts`)

// WEB-187: a track named before a name was cleaned comes back, under the clean one.
{
  const was = 'Our\u200b field', got = record({ id: `circuit:${was}`, circuit: { name: was, centroid: [50, 14], start: [[50, 14], [50, 14.0001]], savedAt: 5 } }) as { id: string; circuit: { name: string } } | null
  if (got?.id !== 'circuit:Our field' || got.circuit.name !== 'Our field') fail(`a saved track with an unseen character in its name: ${JSON.stringify(got)}`)
}

const src = new URL('../../src', import.meta.url).pathname, kept = new Set<string>(), files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(join(src, f), 'utf8')] as const)
for (const [f, s] of files) {
  for (const [, arg] of s.matchAll(/(?:local|session)Storage\.setItem\(([^,]+),/g)) {
    const name = /^['"`](.*)['"`]$/.exec(arg!)?.[1] ?? [s, ...files.map(([, t]) => t)].map((t) => new RegExp(`\\b${arg} = '(pacer[^']+)'`).exec(t)?.[1]).find(Boolean)
    if (name) kept.add(name)
    // DuelPage's: which duel's end was told of in this tab (sessionStorage).
    else if (!(f.endsWith('backup.ts') && arg === 'k') && !(f.endsWith('DuelPage.tsx') && arg === 'key')) fail(`${f}: localStorage gets a name this check can't read: ${arg}`)
  }
}
for (const n of kept) if (!(n in SETTINGS) && !(n in LEFT_SETTINGS)) fail(`${n}: in localStorage, and neither in SETTINGS (backupCheck.ts) nor in LEFT_SETTINGS (backup.ts)`)
console.log(bad ? `${bad} failed` : `a restore: ${Object.keys(SAMPLES).length} kinds of record with ${Object.values(SAMPLES).reduce((n, v) => n + paths(v).size, 0)} fields, ${kept.size} names in localStorage: each is kept or on the list`)
process.exit(bad ? 1 : 0)
