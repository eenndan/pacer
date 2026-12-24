import type { PageDef } from './index'

export default { path: 'compare', args: [0, 4], load: () => import('./ComparePage'), same: () => 'compare' } satisfies PageDef
