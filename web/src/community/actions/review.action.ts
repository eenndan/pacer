import type { Action } from '../actions'
import { api } from '../../social/api'
import { SocialError } from '../../social/contracts'
import { to } from '../../social/routes'

/** The form is on the reviews' page: `?ask=<lap>&vs=<lap>`. Of one's own lap only. */
export default { id: 'review', label: 'Ask for a review', icon: 'chat-circle-dots', order: 40, when: (w, [own]) => (w.kind === 'lap' || w.kind === 'compare') && !!own?.mine && !own.source,
  run: async (w) => {
    const [own, vs] = w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.a, w.b] : []
    if (!own || !(await api.post(own)).mine) throw new SocialError('forbidden', 'Ask about a lap of your own.')
    location.hash = `${to.reviews()}?${new URLSearchParams({ ask: own, ...(vs ? { vs } : {}) })}`
  } } satisfies Action
