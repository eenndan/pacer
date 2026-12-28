// One quiet notice for each badge earned (community.md §4.11), of those that say when. A hidden one is not told.
import type { News } from '../news'

export default (async (r) => {
  if (!r.me) return []
  const s = await (await import('../../badges/load')).badges(r.me.handle), me = r.me
  return s.all.filter((b) => b.got && b.at && !s.off.includes(b.kind)).map((b) => ({ id: `badge:${b.kind}`, kind: 'badge' as const, at: b.at!, who: me, text: b.kind === 'record' && b.with ? `${b.title}, ${b.with}` : b.title, href: '#/me' }))
}) satisfies News
