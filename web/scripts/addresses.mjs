// The pages the walks of every page go to (SRV-105): those written down here, and one of each kind that any of them links to and nobody wrote down. A new page is looked at from
// the day a link leads to it: days, a day, a duel, a challenge and a club's day had been there for weeks, and no walk of every page had been to them.
const ROUTES = ['#/', '#/following', '#/?show=compared', '#/watch', '#/watch/s20', '#/compare', '#/compare/s156/s1', '#/explore', '#/tracks', '#/track/quillmere', '#/track/quillmere?tab=corners', '#/records', '#/clubs', '#/drivers', '#/club/c-six-speed', '#/club/c-six-speed?tab=results', '#/club/c-six-speed?tab=ranking', '#/club/c-six-speed?tab=drivers', '#/club/c-six-speed?tab=more', '#/challenges',
  '#/search?q=otter', '#/activity', '#/messages', '#/messages/th-rival', '#/reviews', '#/review/rq-s8', '#/duels', '#/days', '#/friends', '#/analysis', '#/analysis/an-s171-s4', '#/puzzle', '#/lap/s1', '#/lap/s1/analysis', '#/learn/s1', '#/session/s1', '#/u/apex_otter',
  '#/u/apex_otter?progress', '#/vs/apex_otter/mika_marrow', '#/me', '#/me?progress', '#/me?goals', '#/me?saved', '#/me?privacy', '#/library', '#/card', '#/stories/sideways_sable', '#/analyse', '#/collection/co-1', '#/about', '#/no/such/page']
/** The address of each goes by the hour, so it is found; and that it was is made sure of. */
const FOUND = ['day/*', 'duel/*', 'challenge/*', 'challenge/new', 'club/new', 'clubday/*/*']
/** What makes two addresses one page: the words of the path that name one, and how many come after them. */
const kind = (r) => { const [a, ...rest] = r.slice(2).split('?')[0].split('/').filter(Boolean); return [a, ...rest.map((x) => (/^(new|vs|analysis)$/.test(x) ? x : '*'))].join('/') }
/** One after another: `for await (const r of addresses(page)) { await go(r); … }`. The links are read once a page has been looked at. `from`: where it begins, `found`: what is to be come to, for the app with a server (online/sight.mjs), which has other people in it. */
export async function* addresses(page, from = ROUTES, found = FOUND) {
  const todo = [...from], known = new Set(from.map(kind))
  for (let r; (r = todo.shift());) {
    yield r
    // With what is still on its way come links too: read at once, a slow machine found eight pages fewer and said nothing.
    await page.waitForFunction(() => !document.querySelector('main :is([aria-busy=true], .k-skel)'), null, { timeout: 3000 }).catch(() => {})
    for (const h of await page.evaluate(() => [...document.querySelectorAll('a[href^="#/"]')].map((a) => a.getAttribute('href')))) if (!known.has(kind(h))) { known.add(kind(h)); todo.push(h) }
  }
  const missed = found.filter((k) => !known.has(k))
  if (missed.length) throw new Error(`no link led to ${missed.join(', ')}: nobody has looked at it`)
}
/** What the sample shows goes by the hour, and by that of the first visit: a walk of every page goes at one hour, or it is red on somebody's branch for what nobody changed (SRV-94). */
export const oneHour = (page) => page.addInitScript((at) => { const D = Date, by = at - D.now(); window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + by])) } static now() { return D.now() + by } } }, Date.UTC(2026, 11, 26, 22, 40))
