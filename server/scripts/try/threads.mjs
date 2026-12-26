// The comments of a lap where there are very many (SRV-75, community/places/{threadAt,gistAt}): walked to the end, in every order, they are `commentsAt`, each thread whole and none twice;
// and what a comment is worth in "Top" is kept through likes, answers, reactions, and their going.
import { as, done, ok, sampleLap, monthOld } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), [a, b, d] = await Promise.all(['a', 'b', 'd'].map((x) => as(`threads_${x}${run}`))), nobody = await as()
await monthOld(a, b, d)
const given = await sampleLap(1), key = (n) => `threads-${n}-${run}`
const share = (n) => a.ask('social/share', { key: key(n), track: { id: given.track.id }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: given.vehicleClass, conditions: 'Dry', caption: '', visibility: 'public' })
const refused = async (f) => { try { await f(); return null } catch (e) { return e.code ?? String(e) } }
const post = await share('lap'), at = (await share('few')).id, L = post.trace.lengthM, made = []
const say = (p, i, text, place = {}, top) => p.ask('community/places/commentAt', post.id, text, place, key(`c${i}`), top)

for (let i = 0; i < 3; i++) await a.ask('community/places/commentAt', at, `few ${i}`, {}, key(`f${i}`))
const few = await b.ask('community/places/threadAt', at, 'top', null), whole = await b.ask('community/places/commentsAt', at)
ok('few are all there at once, the oldest first', few.items.length === 3 && few.total === 3 && few.next === null && JSON.stringify(few.items) === JSON.stringify(whole) && JSON.stringify((await b.ask('community/places/gistAt', at)).items) === JSON.stringify(whole))

let n = 0
const tops = []
for (; n < 170; n += 10) tops.push(...await Promise.all(Array.from({ length: 10 }, (_, k) => say([a, b, d][k % 3], n + k, `top ${n + k}`, (n + k) % 3 ? {} : { atM: ((n + k) * 7) % Math.floor(L) }))))
for (; n < 240; n += 10) await Promise.all(Array.from({ length: 10 }, (_, k) => say([a, b, d][k % 3], n + k, `answer ${n + k}`, {}, tops[(n + k) % 9 * 5].id)))
await Promise.all([a, b, d].map((p) => p.ask('social/likeComment', tops[20].id, true)))
for (const p of [a, b]) await p.ask('community/places/reactToComment', tops[21].id, 'fire')
await b.ask('community/places/reactToComment', tops[21].id, 'clean')   // instead of the first: still one
await a.ask('community/places/reactToComment', tops[21].id, null)
await d.ask('social/likeComment', tops[20].id, false)
const all0 = await a.ask('community/places/commentsAt', post.id), anAnswer = all0.find((c) => c.replyTo === tops[5].id && c.author.handle === `threads_b${run}`) ?? all0.find((c) => c.replyTo && c.author.handle === `threads_b${run}`)
await b.ask('social/deleteComment', anAnswer.id)

const walk = async (p, order) => { const out = []; let next = null, pages = 0, one, most = 0; do { one = await p.ask('community/places/threadAt', post.id, order, next); out.push(...one.items); most = Math.max(most, one.items.length); next = one.next } while (next && ++pages < 60); return { items: out, total: one.total, pages, most } }
const by = (l) => new Map(l.map((c) => [c.id, c])), str = (l) => JSON.stringify([...l].sort((x, y) => (x.id < y.id ? -1 : 1)))
async function check(who, p) {
  const whole = await p.ask('community/places/commentsAt', post.id), under = new Map()
  for (const c of whole) if (c.replyTo) under.set(c.replyTo, (under.get(c.replyTo) ?? 0) + 1)
  const worth = (c) => (c.likeCount ?? 0) + 2 * (under.get(c.id) ?? 0) + Object.values(c.reacted?.counts ?? {}).reduce((x, y) => x + y, 0), late = (x, y) => y.createdAt - x.createdAt || (x.id < y.id ? 1 : -1)
  const how = { top: (x, y) => worth(y) - worth(x) || late(x, y), new: late, lap: (x, y) => (x.atM ?? 1e12) - (y.atM ?? 1e12) || late(x, y) }
  for (const order of ['top', 'new', 'lap']) {
    const is = await walk(p, order), ids = is.items.filter((c) => !c.replyTo).map((c) => c.id)
    ok(`${who}, ${order}: page by page every comment, none twice, in its order`, is.pages > 1 && is.most < 210 && str(is.items) === str(whole) && by(is.items).size === is.items.length && (who !== 'everybody' || ids.join() === whole.filter((c) => !c.replyTo).sort(how[order]).map((c) => c.id).join()))
    ok(`${who}, ${order}: the number of them`, is.total === whole.length)
  }
}
await check('everybody', nobody)
const last = (await walk(nobody, 'top')).items.filter((c) => !c.replyTo).at(-1), under = all0.find((c) => c.replyTo && c.id !== anAnswer.id), withIt = await nobody.ask('community/places/threadAt', post.id, 'new', null, last.id), byAnswer = await nobody.ask('community/places/threadAt', post.id, 'new', null, under.id)
ok('one that is asked for is on the first page, with its thread', withIt.items.some((c) => c.id === last.id) && [under.id, under.replyTo].every((id) => byAnswer.items.some((c) => c.id === id)))
const gist = await b.ask('community/places/gistAt', post.id)
ok('what a lap shows of them: a part, the best and those of places, the oldest first, and how many there are', gist.items.length < 200 && gist.total === 239 && gist.items.some((c) => c.id === tops[20].id) && gist.items.some((c) => c.atM !== undefined) && gist.items.every((c, i, l) => !i || l[i - 1].createdAt <= c.createdAt))
// Another, deleted and at once brought back: there is a minute for it, and all that was asked since the first went takes a busy machine longer.
const again = all0.find((c) => c.replyTo && c.author.handle === `threads_b${run}` && c.id !== anAnswer.id)
await b.ask('social/deleteComment', again.id); await b.ask('social/restoreComment', again.id)
ok('brought back, it is there', (await nobody.ask('community/places/commentsAt', post.id)).some((c) => c.id === again.id))
await check('everybody', nobody)
await b.ask('social/block', `threads_d${run}`, true)
await check('who blocked one', b)
ok('nothing of whom one blocked', !JSON.stringify([await walk(b, 'top'), await b.ask('community/places/gistAt', post.id)]).includes(`"threads_d${run}"`))
await b.ask('social/block', `threads_d${run}`, false)

await a.ask('social/setVisibility', post.id, 'private')
ok('nothing of a private lap', (await Promise.all(['threadAt', 'gistAt'].map((m) => refused(() => b.ask(`community/places/${m}`, post.id, ...(m === 'threadAt' ? ['top', null] : [])))))).every((c) => c === 'not-found'))
await a.ask('social/setVisibility', post.id, 'public')
const bad = [[post.id, 'worst', null], [post.id, 'constructor', null], [post.id, { a: 1 }, null], [post.id, 'top', 'x'], [post.id, 'top', { a: 1 }], [post.id, 'top', 5], [post.id, 'top', null, { a: 1 }], [{ a: 1 }, 'top', null], ['nowhere', 'top', null]]
ok('a hostile argument is refused in words', (await Promise.all(bad.map((x) => refused(() => a.ask('community/places/threadAt', ...x))))).every((c) => ['bad-request', 'not-found', 'invalid'].includes(c)) )
for (const id of [post.id, at]) await a.ask('social/remove', id)
done()
