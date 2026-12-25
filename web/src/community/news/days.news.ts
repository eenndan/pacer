import { to } from '../../social/routes'
import { dayNews } from '../api/days'
import type { News } from '../news'

export default (async () => (await dayNews()).map((n) => ({ id: `day-${n.text}:${n.day}:${n.who.id}`, kind: 'day' as const, at: n.at, who: n.who, text: n.text, trackName: n.track, href: to.day(n.day), ...(n.sample ? { sample: true } : {}) }))) satisfies News
