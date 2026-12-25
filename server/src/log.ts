// What may be written down, in the log and for staff (health.ts): never what was asked with, nor by whom.
import { COMMUNITY, MORE, SOCIAL } from './methods'

/** Of an error: what was asked with is somebody's, and a SyntaxError quotes the text it stumbled over. */
export function told(e: unknown): { error: string; stack?: string } {
  if (!(e instanceof Error)) return { error: typeof e }
  const at = e.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 12).join('\n')
  return { error: e instanceof SyntaxError ? e.name : `${e.name}: ${e.message}`.replace(/(for value ).*/s, '$1...').slice(0, 500), ...(at ? { stack: at } : {}) }
}
/** Of an address: the question by a name of ours. What a visitor made up is 'other', and whose file it was is not said. */
export function nameOf(path: string): string {
  const [, kind = '', a = '', b] = path.split('/'), has = (o: object, k: string): boolean => Object.hasOwn(o, k)
  if (kind === 'media') return 'media'
  if (kind !== 'api') return 'page'
  if (a === 'live' || a === 'blob') return a
  const [, , , group = '', name = ''] = path.split('/'), all: Record<string, object> | null = a === 'community' ? COMMUNITY : a === 'more' ? MORE : null
  return a === 'social' && b && has(SOCIAL, b) ? `social/${b}` : all && has(all, group) && has(all[group]!, name) ? `${a}/${group}/${name}` : 'other'
}
/** Where an error came from, for counting: the database, the files, the open pages, or our own code. */
export function kindOf(e: unknown): string {
  const s = e instanceof Error ? `${e.name}: ${e.message}` : ''
  return /D1_|SQLITE/.test(s) ? 'database' : /R2|\(10\d\d\d\)/.test(s) ? 'files' : /Durable Object/i.test(s) ? 'live' : /memory|CPU|subrequest/i.test(s) ? 'limits' : 'code'
}
