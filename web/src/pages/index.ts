// The pages of the community (WEB-204): one small file each, `<name>.route.ts`, which says the address and how the page is fetched. Nobody
// edits a shared list to add one. Not for social/routes.ts to import: scripts read that without Vite, where there is no glob.
import type { ComponentType } from 'preact'

/** What a page is given: what follows its path in the address, decoded, and what follows `?`. */
export interface PageProps { args: string[]; q: string }
export interface PageDef {
  /** The first word after `#/`, lower case letters alone. */
  path: string
  /** How many parts may follow it: exactly so many, or from…to. */
  args: number | [from: number, to: number]
  load: () => Promise<{ default: ComponentType<PageProps> }>
  /** The page with nothing after its path, where that is another one: neither brings the other. */
  begin?: PageDef['load']
  /** Two addresses that answer alike are one page, which keeps its state and its place as the address moves. Absent: every address is its own page. */
  same?: (args: string[]) => string
}

const pages = new Map(Object.values(import.meta.glob<PageDef>('./*.route.ts', { eager: true, import: 'default' })).map((p) => [p.path, p]))

export function pageAt(path: string, args: readonly string[]): PageDef | undefined {
  const p = pages.get(path)
  if (!p) return undefined
  const [from, to] = typeof p.args === 'number' ? [p.args, p.args] : p.args
  return args.length < from || args.length > to ? undefined : p.begin && !args.length ? { ...p, load: p.begin } : p
}
