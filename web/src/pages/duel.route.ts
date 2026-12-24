import type { PageDef } from './index'

export default { path: 'duel', args: 1, load: () => import('./DuelPage') } satisfies PageDef
