import type { PageDef } from './index'

export default { path: 'duels', args: 0, load: () => import('./DuelsPage') } satisfies PageDef
