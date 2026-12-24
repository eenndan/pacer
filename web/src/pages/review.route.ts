import type { PageDef } from './index'

export default { path: 'review', args: 1, load: () => import('./ReviewPage') } satisfies PageDef
