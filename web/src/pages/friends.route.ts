import type { PageDef } from './index'

export default { path: 'friends', args: [0, 1], load: () => import('./FriendsPage') } satisfies PageDef
