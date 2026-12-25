import type { PageDef } from './index'

export default { path: 'compare', args: [0, 4], load: () => import('./ComparePage'), begin: () => import('../compare/CompareStart'), same: (a) => (a[0] ? 'compare laps' : 'compare') } satisfies PageDef
