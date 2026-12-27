// The pages the walks of every page go to (SRV-105): those written down here, and one of each kind that any of them links to and nobody wrote down. A new page is looked at from
// the day a link leads to it: days, a day, a duel, a challenge and a club's day had been there for weeks, and no walk of every page had been to them.
const ROUTES = ['#/', '#/following', '#/?show=compared', '#/watch', '#/watch/s20', '#/compare', '#/compare/s156/s1', '#/explore', '#/tracks', '#/track/quillmere', '#/track/quillmere?tab=corners', '#/records', '#/clubs', '#/club/c-six-speed', '#/challenges',
  '#/search?q=otter', '#/activity', '#/messages', '#/messages/th-rival', '#/reviews', '#/review/rq-s8', '#/duels', '#/days', '#/friends', '#/analysis', '#/analysis/an-s171-s4', '#/puzzle', '#/lap/s1', '#/lap/s1/analysis', '#/learn/s1', '#/session/s1', '#/u/apex_otter',
  '#/u/apex_otter?progress', '#/vs/apex_otter/mika_marrow', '#/me', '#/me?progress', '#/me?goals', '#/me?saved', '#/me?privacy', '#/library', '#/card', '#/stories/sideways_sable', '#/analyse', '#/about', '#/no/such/page']
/** What makes two addresses one page: the words of the path that name one, and how many come after them. */
const kind = (r) => { const [a, ...rest] = r.slice(2).split('?')[0].split('/').filter(Boolean); return [a, ...rest.map((x) => (/^(new|vs|analysis)$/.test(x) ? x : '*'))].join('/') }
/** One after another: `for await (const r of addresses(page)) { await go(r); … }`. The links are read once a page has been looked at. `only`: which of them. */
export async function* addresses(page, only = () => true) {
  const todo = [...ROUTES], known = new Set(ROUTES.map(kind))
  for (let r; (r = todo.shift());) {
    if (only(r)) yield r
    else continue
    for (const h of await page.evaluate(() => [...document.querySelectorAll('a[href^="#/"]')].map((a) => a.getAttribute('href')))) if (!known.has(kind(h))) { known.add(kind(h)); todo.push(h) }
  }
}
/** What the sample shows goes by the hour, and by that of the first visit: a walk of every page goes at one hour, or it is red on somebody's branch for what nobody changed (SRV-94). */
export const oneHour = (page) => page.addInitScript((at) => { const D = Date, by = at - D.now(); window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + by])) } static now() { return D.now() + by } } }, Date.UTC(2026, 11, 26, 22, 40))
