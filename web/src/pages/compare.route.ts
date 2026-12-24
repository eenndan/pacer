import type { PageDef } from './index'

export default { path: 'compare', args: [0, 4], load: () => import('./ComparePage'), same: (a) => (a[0] ? 'compare laps' : 'compare') } satisfies PageDef
