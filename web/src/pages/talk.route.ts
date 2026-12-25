import type { PageDef } from './index'

export default { path: 'talk', args: 1, load: () => import('./TalkPage') } satisfies PageDef
