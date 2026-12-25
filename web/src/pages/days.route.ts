import type { PageDef } from './index'

export default { path: 'days', args: 0, load: () => import('./DaysPage') } satisfies PageDef
