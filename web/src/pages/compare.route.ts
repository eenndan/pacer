import type { PageDef } from './index'

/** With the page, not after it: what reads laps out of one's own recordings, where the address has some, or a friend's lap alone, which is for one of them. */
const ahead = (at: string): void => {
  const friend = /^#\/compare\/f-[\da-f]+(\?|$)/.test(at)
  if (friend || /\/(open-|rec(:|%3A))/i.test(at)) void import('../compare/ownLaps').catch(() => {})
  if (friend) void import('../friends/letters').catch(() => {})
}
export default { path: 'compare', args: [0, 4], load: () => { ahead(location.hash); return import('./ComparePage') }, begin: () => import('../compare/CompareStart'), same: (a) => (a[0] ? 'compare laps' : 'compare') } satisfies PageDef
