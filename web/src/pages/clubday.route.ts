import type { PageDef } from './index'

export default { path: 'clubday', args: 2, load: () => import('./ClubDayPage') } satisfies PageDef
