import type { PageDef } from './index'

export default { path: 'recap', args: 1, load: () => import('./RecapPage') } satisfies PageDef
