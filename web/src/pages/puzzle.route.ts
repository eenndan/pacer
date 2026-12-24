import type { PageDef } from './index'

export default { path: 'puzzle', args: [0, 1], load: () => import('./PuzzlePage') } satisfies PageDef
