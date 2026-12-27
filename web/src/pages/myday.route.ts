import type { PageDef } from './index'

export default { path: 'myday', args: 1, load: () => import('./MyDayPage') } satisfies PageDef
