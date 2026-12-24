import type { PageDef } from './index'

export default { path: 'about', args: 0, load: () => import('./AboutPage') } satisfies PageDef
