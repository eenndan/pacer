import type { PageDef } from './index'

export default { path: 'stories', args: 1, load: () => import('./StoriesPage') } satisfies PageDef
