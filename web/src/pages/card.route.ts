import type { PageDef } from './index'

export default { path: 'card', args: [0, 1], load: () => import('./CardPage') } satisfies PageDef
