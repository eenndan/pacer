import type { PageDef } from './index'

export default { path: 'collection', args: 1, load: () => import('./CollectionPage') } satisfies PageDef
