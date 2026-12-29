import type { Action } from '../actions'
import { api } from '../../social/api'
import { SocialError } from '../../social/contracts'
import { to } from '../../social/routes'

/** The form is on the reviews' page: `?ask=<lap>&vs=<lap>`. Of one's own lap only. */
export default { id: 'review', label: 'Ask for a review', icon: 'chat-circle-dots', order: 40, when: (w, [own, other]) => (w.kind === 'lap' && !!own?.mine && !own.source) || (w.kind === 'compare' && [own, other].some((p) => !!p?.mine && !p.source)),
  run: async (w) => {
    // Of a comparison one's own, whichever is looked at: beside the quickest, who was looked at, there was no way to ask them.
    let [own, vs] = w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.a, w.b] : [], turned = false
    if (own && vs && !(await api.post(own)).mine) { [own, vs] = [vs, own]; turned = true }
    if (!own || !(await api.post(own)).mine) throw new SocialError('forbidden', 'Ask about a lap of your own.')
    // Whose lap it is and the place that was looked at go along: both were forgotten, and "Anyone" was set (SRV-101 at a desk).
    const other = vs ? await api.post(vs).catch(() => null) : null, at = 'at' in w ? w.at : undefined
    location.hash = `${to.reviews()}?${new URLSearchParams({ ask: own, ...(vs ? { vs } : {}), ...(other && !other.mine && !other.demo && !other.source ? { of: other.author.handle } : {}), ...(at ? { ...(turned ? { on: 'own' } : {}), at: String(at.atM), ...(at.toM ? { to: String(at.toM) } : {}) } : {}) })}`
  } } satisfies Action
