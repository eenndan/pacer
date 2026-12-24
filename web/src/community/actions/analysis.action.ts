import type { Action } from '../actions'
import { to } from '../../social/routes'

/** Its composer is the comparison's own page, asked for by `?post`. */
export default { id: 'analysis', label: 'Post analysis', icon: 'chart-line', order: 20, when: (w) => w.kind === 'compare',
  run: (w) => { if (w.kind === 'compare') location.hash = `${to.compare(w.b, w.a)}?post` } } satisfies Action
