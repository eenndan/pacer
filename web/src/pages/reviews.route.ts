import type { PageDef } from './index'

export default { path: 'reviews', args: 0, load: () => import('./ReviewsPage') } satisfies PageDef
