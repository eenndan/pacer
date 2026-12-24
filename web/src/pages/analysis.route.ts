import type { PageDef } from './index'

export default { path: 'analysis', args: 1, load: () => import('./AnalysisPage') } satisfies PageDef
