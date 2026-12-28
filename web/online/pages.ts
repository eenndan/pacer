// Stands in for src/pages/index.ts in the online build: the same pages, and those that need a server.
import { pageAt as own, type PageDef } from '../src/pages/index'

export type { PageDef, PageProps } from '../src/pages/index'
const MORE: Record<string, PageDef> = { staff: { path: 'staff', args: 0, load: () => import('./staff') }, notice: { path: 'notice', args: 0, load: () => import('./notice') }, race: { path: 'race', args: 1, load: () => import('./race'), same: (args) => args[0]! } }
export const pageAt = (path: string, args: readonly string[]): PageDef | undefined => (Object.hasOwn(MORE, path) && args.length === MORE[path]!.args ? MORE[path] : own(path, args))
