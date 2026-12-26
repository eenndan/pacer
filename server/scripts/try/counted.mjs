// What the store counts by one more and one less (SRV-70), against what is there: under twenty people at once, twice each where a page may send twice, and after an account is closed.
import { BASE, as, done, ok } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, run = Date.now().toString(36).slice(-6)
const db = async (sql) => { const a = await (await fetch(`${at}/${(await (await fetch(at)).json()).result[0].uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${a.errors[0].message}: ${sql}`); return a.result[0].results.rows }
const THERE = 'x.gone_at IS NULL AND x.hidden_at IS NULL AND (x.reply_to IS NULL OR EXISTS (SELECT 1 FROM comments o WHERE o.id = x.reply_to AND o.gone_at IS NULL AND o.hidden_at IS NULL))'
/** Whatever is not what counting anew says, of everything there is (but the laps lately.mjs lays comments under itself). */
const wrong = async () => (await Promise.all([
  `SELECT 'followers', id, followers, (SELECT COUNT(*) FROM ties WHERE kind = 'follow' AND to_id = users.id) AS n FROM users WHERE followers <> n`,
  `SELECT 'members', id, members, (SELECT COUNT(*) FROM club_members WHERE club_id = clubs.id AND left_at IS NULL) AS n FROM clubs WHERE members <> n`,
  `SELECT 'likes', id, likes, (SELECT COUNT(*) FROM marks WHERE what = 'lap-like' AND of_id = laps.id) AS n FROM laps WHERE likes <> n`,
  `SELECT 'saves', id, saves, (SELECT COUNT(*) FROM marks WHERE what = 'lap-save' AND of_id = laps.id) AS n FROM laps WHERE saves <> n`,
  `SELECT 'comments', id, comments, (SELECT COUNT(*) FROM comments x WHERE x.lap_id = laps.id AND ${THERE}) AS n FROM laps WHERE comments <> n AND id NOT LIKE 'lately-%'`,
  `SELECT 'likes of a comment', id, likes, (SELECT COUNT(*) FROM marks WHERE what = 'comment-like' AND of_id = comments.id) AS n FROM comments WHERE likes <> n`,
].map(db))).flat()
const right = async (what) => { const w = await wrong(); ok(what, !w.length); for (const r of w.slice(0, 5)) console.log('    ', r.join(' ')) }

const people = await Promise.all(Array.from({ length: 20 }, (_, i) => as(`counted_${run}${i}`))), [host, guest] = people, handle = `counted_${run}0`
const given = (await host.ask('social/feed')).items.find((p) => !p.trace.logger)
const lap = await host.ask('social/share', { key: `counted-${run}`, track: { name: `Counted ${run}` }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const club = await host.ask('social/makeClub', { name: `Counted ${run}` }), twice = (f) => Promise.all(people.slice(1).flatMap((p) => [f(p), f(p)]))
await twice((p) => p.raw('social/like', lap.id, true)); await twice((p) => p.raw('social/save', lap.id, true)); await twice((p) => p.raw('social/follow', handle, true)); await twice((p) => p.raw('social/joinClub', club.id, true))
const top = await guest.ask('social/comment', lap.id, 'First', undefined, `counted-${run}`)
await Promise.all(people.flatMap((p, i) => [0, 1].map(() => p.raw('social/comment', lap.id, `Said ${i}`, undefined, `counted-${run}-${i}`, i % 2 ? top.id : undefined))))
await twice((p) => p.raw('social/likeComment', top.id, true))
const now = async () => { const [p, u, k] = await Promise.all([host.ask('social/post', lap.id), host.ask('social/user', handle), host.ask('social/club', club.id)]); return [p.likeCount, p.commentCount, u.followers, k.members].join() }
ok(`nineteen of each, once (${await now()})`, (await now()) === '19,21,19,20')
await right('and all there is adds up')
await Promise.all(people.slice(1, 11).flatMap((p) => [p.raw('social/like', lap.id, false), p.raw('social/like', lap.id, false), p.raw('social/save', lap.id, false), p.raw('social/follow', handle, false), p.raw('social/joinClub', club.id, false), p.raw('social/likeComment', top.id, false), p.raw('social/likeComment', top.id, false)]))
await Promise.all([guest.raw('social/deleteComment', top.id), host.raw('social/deleteComment', top.id)])
ok(`ten take it back, and a comment goes with its ten answers (${await now()})`, (await now()) === '9,10,9,10')
await right('and it adds up')
const w = (await db(`SELECT gone_with FROM comments WHERE id = '${top.id}'`))[0][0], who = w === (await host.ask('social/me')).id ? host : guest
await who.ask('social/restoreComment', top.id)
ok(`brought back (${await now()})`, (await now()) === '9,21,9,10')
await people[19].ask('more/account/close', `counted_${run}19`)
ok(`one of them closes the account (${await now()})`, (await now()) === '8,20,8,9')
await host.ask('social/block', `counted_${run}18`, true)
await right('and it adds up, after a block too')
await host.ask('social/removeAll')
await Promise.all(people.slice(0, 19).map((p, i) => p.ask('more/account/close', `counted_${run}${i}`)))
await right('and once all of them are gone')
// Who leaves is looked for in every column that names them: without an index that begins with it that is the whole table (migrations/0073_by_whom.sql). Two are let be: all laps once, and codes of ten minutes.
const bare = (await db(`SELECT m.name || '.' || f."from" FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND f."table" = 'users' AND NOT EXISTS (SELECT 1 FROM pragma_index_list(m.name) i JOIN pragma_index_info(i.name) k WHERE i.partial = 0 AND k.seqno = 0 AND k.name = f."from") AND NOT EXISTS (SELECT 1 FROM pragma_table_info(m.name) c WHERE c.pk = 1 AND c.name = f."from") ORDER BY 1`)).flat()
ok(`every column that names a driver is found by an index (${bare.join(', ')} aside)`, bare.join() === 'codes.user_id,laps.kept_by')
done()
