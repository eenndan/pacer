import type { PageDef } from './index'

export default { path: 'drivers', args: 0, load: () => import('./DriversPage') } satisfies PageDef
