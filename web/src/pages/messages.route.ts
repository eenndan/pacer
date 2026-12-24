import type { PageDef } from './index'

export default { path: 'messages', args: [0, 1], load: () => import('./MessagesPage'), same: () => 'messages' } satisfies PageDef
