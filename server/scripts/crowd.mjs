// Many people at a time on a full store (scripts/many.mjs --town): `PACER_SERVER=http://127.0.0.1:<port> node scripts/crowd.mjs [250]`. Each likes, comments, follows and
// shares, twice where a page may send twice, and reads in between; all of it is asked at once. Then: no answer of 500 or above, nothing lost, nothing counted twice.
import { as, done, ok } from './client.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const many = Number(process.argv[2] ?? 250), run = Date.now().toString(36), people = []
// Signing in is not what is tried here: a few at a time.
for (let i = 0; i < many; i += 10) people.push(...await Promise.all(Array.from({ length: Math.min(10, many - i) }, (_, k) => as(`crowd_${i + k}`))))
const host = await as(`crowdh_${run}`), given = (await host.ask('social/feed')).items.find((p) => !p.trace.logger)
const draft = (key, track) => ({ key: `${key}-${run}`, track, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const lap = await host.ask('social/share', draft('host', { name: `Crowd ${run}` })), at = lap.track.id, bad = [], times = []
const send = async (who, path, ...args) => {
  const t = performance.now(), r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) }), text = await r.text()
  times.push([performance.now() - t, path])
  if (!r.ok) bad.push(`${r.status} ${path} ${text.slice(0, 120)}`)
}
async function wave(what, each) {
  times.length = 0
  const t = performance.now()
  await Promise.all(people.flatMap(each))
  const s = times.map((x) => x[0]).sort((a, b) => a - b), all = performance.now() - t
  console.log(`     ${what}: ${s.length} at once in ${(all / 1000).toFixed(1)} s, ${Math.round(s.length / all * 1000)} a second, half within ${Math.round(s[s.length >> 1])} ms, the last ${Math.round(s.at(-1))} ms`)
}
const reads = [['social/feed'], ['social/leaderboard', at], ['social/track', at], ['social/post', lap.id], ['social/comments', lap.id], ['social/feed', null, { scope: 'following' }], ['more/circle/known', { ties: '', own: '' }], ['social/activity']]
await wave('reads', (p, i) => [send(p, ...reads[i % reads.length])])
await wave('likes', (p) => [send(p, 'social/like', lap.id, true)])
await wave('comments and reads', (p, i) => [i % 2 ? send(p, 'social/comment', lap.id, `${i} ${run}`) : send(p, ...reads[i % reads.length])])
await wave('follows', (p) => [send(p, 'social/follow', `crowdh_${run}`, true)])
await wave('laps', (p, i) => [send(p, 'social/share', draft(`lap-${i >> 1 << 1}`, { id: at }))])
await wave('the same again', (p, i) => [i % 2 ? send(p, 'social/like', lap.id, true) : send(p, 'social/share', draft(`lap-${i}`, { id: at }))])
ok(`every answer is one${bad.length ? `: ${bad.length} are not, as ${[...new Set(bad)].slice(0, 4).join(' | ')}` : ''}`, !bad.length)
const post = await host.ask('social/post', lap.id), page = await host.ask('social/track', at), says = (await host.ask('social/user', `crowdh_${run}`))
ok(`likes: ${post.likeCount}`, post.likeCount === many)
ok(`comments: ${post.commentCount}`, post.commentCount === many >> 1)
ok(`followers: ${says.stats?.followers ?? says.followers}`, (says.stats?.followers ?? says.followers) === many)
ok(`laps at the track: ${page.laps}, drivers ${page.drivers}`, page.laps === many + 1 && page.drivers === many + 1)
ok('and each is on the leaderboard once', new Set((await host.ask('social/leaderboard', at)).map((e) => e.post.author.id)).size === (await host.ask('social/leaderboard', at)).length)
for (let i = 0; i < many; i += 10) await Promise.all(people.slice(i, i + 10).map((p) => p.ask('social/removeAll')))
const after = await host.ask('social/track', at)
ok(`taken away again: ${after.laps} lap, ${after.drivers} driver`, after.laps === 1 && after.drivers === 1)
await host.ask('social/removeAll')
done()
