import type { PageDef } from './index'

export default { path: 'day', args: 1, load: () => import('./DayPage') } satisfies PageDef
