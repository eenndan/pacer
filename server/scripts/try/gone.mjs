// What is left of somebody who has closed their account (SRV-12): in no table, whichever migration made it, and in no file. New tables are looked through as they come.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const h = `gn_me_${run}`, WORD = `words${run}`, mail = `${h}@example.test`, [me, bob, cat] = await Promise.all([h, `gn_bob_${run}`, `gn_cat_${run}`].map((x) => as(x))), id = (await me.ask('social/me')).id
const given = await sampleDrive(), seg = (kind, b) => [0xff, kind, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], jpeg = new Uint8Array([0xff, 0xd8, ...seg(0xdb, Array(65).fill(0)), ...seg(0xc0, [8, 1, 104, 2, 128, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(300).fill(5), 0xff, 0xd9])
const share = (who, caption, more = {}) => who.ask('social/share', { key: crypto.randomUUID(), track: { name: `Gone ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public', ...more })
await me.ask('social/updateMe', { handle: h, name: WORD, bio: WORD })
const of = await me.ask('more/account/sendCode', mail, 'email')
await me.ask('more/account/enterCode', mail, /^\d{6}/m.exec((await me.ask('more/account/outbox', mail))[0].text)[0], 'email', of)
const mine = await share(me, WORD), his = await share(bob, 'His'), track = mine.track.id
await me.ask('social/setMedia', mine.id, { state: 'still', poster: await me.put(jpeg) })
const file = (await db(`SELECT key FROM blobs WHERE user_id = '${id}'`)).map((r) => r[0])
// Everything one can leave behind, at one's own and at others'.
const did = async (path, ...a) => { const r = await me.raw(path, ...a); if (r.error) console.log(`     (not done: ${path}: ${r.error.message})`); return r.value }
await did('social/follow', `gn_bob_${run}`); await bob.ask('social/follow', h); await cat.ask('social/setRival', h, true).catch(() => {})
for (const [m, ...a] of [['like', his.id], ['save', his.id], ['comment', his.id, WORD, 10], ['tryCorner', his.id, 1, 5]]) await did(`social/${m}`, ...a)
await bob.ask('social/comment', mine.id, `@${h} well done`, 10); await bob.ask('social/like', mine.id)
await did('social/setGoal', { postId: his.id }); await did('community/places/reactAt', his.id, 20, 'fire')
const club = await did('social/makeClub', { name: `Gone club ${run}`, homeTrackId: track }); await bob.raw('social/joinClub', club?.id)
await did('social/makeChallenge', { title: 'Gone', trackId: track, vehicleClass: 'Senior', endsAt: Date.now() + 864e5 })
const an = await did('community/analyses/postAnalysis', { a: mine.id, b: his.id, title: WORD, text: WORD, notes: [], visibility: 'public' }), bobs = await bob.ask('community/analyses/postAnalysis', { a: his.id, b: mine.id, title: 'Two', text: '', notes: [], visibility: 'public' })
await did('community/analyses/commentAnalysis', bobs.id, WORD); await did('community/analyses/likeAnalysis', bobs.id); await bob.raw('community/analyses/likeAnalysis', an?.id)
const set = await did('community/collections/putCollection', { title: WORD, about: WORD, visibility: 'public' }); await did('community/collections/collect', set?.id, his.id, true, WORD)
await did('community/reviews/askReview', { postId: mine.id, ask: WORD, to: { handles: [`gn_bob_${run}`] } })
const ask = await bob.ask('community/reviews/askReview', { postId: his.id, ask: 'How?', to: { handles: [h], anyone: true } }); await did('community/reviews/sendReview', ask.id, { notes: [{ atM: 10, kind: 'try', text: WORD }], first: 1, summary: WORD })
await did('community/stories/addStory', { attach: { kind: 'lap', postId: mine.id }, words: WORD }); const st = await bob.ask('community/stories/addStory', { attach: { kind: 'lap', postId: his.id } }); await did('community/stories/seenStory', st.id); await did('community/stories/reactToStory', st.id, 'fire')
for (const to of [[`gn_bob_${run}`], [`gn_bob_${run}`, `gn_cat_${run}`]]) { const t = await did('community/messages/startThread', to); await did('community/messages/send', t?.id, { text: WORD, attach: { kind: 'lap', postId: mine.id } }); await bob.raw('community/messages/send', t?.id, { text: 'Yes' }) }
await did('community/duels/askDuel', { handle: `gn_bob_${run}`, trackId: track, vehicleClass: 'Senior', format: 'best', days: 7 })
await did('social/report', 'lap', his.id, 'Spam'); await bob.raw('social/report', 'lap', mine.id, 'Spam'); await bob.raw('social/report', 'driver', h, 'Spam')
// Where the films place one lap on the other (SRV-62). Only here do they have one of the same track and a film.
const near = await share(me, 'Near', { track: { id: his.track.id } }); await db(`UPDATE laps SET clip_key = id WHERE id IN ('${near.id}', '${his.id}')`); await did('more/laid/put', near.id, his.id, [near.id, his.id], 'gAAF'.repeat(60))
const { lap } = await me.ask('social/exportPost', mine.id); await bob.raw('social/importPost', { ...lap })

const tables = (await db(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'd1_%'`)).map((r) => r[0])
const found = async () => (await Promise.all(tables.map(async (t) => {
  const cols = (await db(`SELECT name FROM pragma_table_info('${t}')`)).map((r) => r[0])
  return Promise.all(cols.map(async (c) => { const n = (await db(`SELECT COUNT(*) FROM "${t}" WHERE ${[id, h, mail, WORD, mine.id].map((x) => `instr(LOWER(CAST("${c}" AS TEXT)), '${x.toLowerCase()}')`).join(' OR ')}`))[0][0]; return n ? [`${t}.${c}`] : [] }))
}))).flat(2)
// Named by others, in a comment and under a lap: their words stay, and nothing beside them says who that was.
const names = await bob.ask('social/comment', his.id, `Ask @${h} or @gn_cat_${run}`); await bob.ask('social/editPost', his.id, { caption: `With @${h}` })
ok('a comment and a caption name them', names.mentions?.some((m) => m.user.id === id) && (await bob.ask('social/post', his.id)).mentions?.[0].user.id === id)
const before = await found()
ok(`somebody is in ${new Set(before.map((x) => x.split('.')[0])).size} tables`, before.length > 30)
await Promise.allSettled([me, me].map((x) => x.ask('more/account/close', h, true)))
await bob.go('/__scheduled?cron=*')
await new Promise((r) => setTimeout(r, 1500))
// What was counted goes within the day (cron.ts); a settled report keeps the bare id of what it was about. A file of the lap that bob had taken is bob's own, with the name that stood in it.
// Who had reported them hears ten minutes later that it is not there any more: by that bare id, and by nothing else (another trial turns that clock on meanwhile).
const onlyTold = !(await db(`SELECT COUNT(*) FROM news WHERE key LIKE '%${id}%' AND key <> 'report:driver:${id}'`))[0][0]
const last = await db(`SELECT subject FROM outbox WHERE to_email = '${mail}'`)
ok('one mail says that it was deleted, though two tabs asked for it, to the address it had, and nothing else to it is left', last.length === 1 && last[0][0] === 'Your Pacer account is deleted')
const left = (await found()).filter((x) => !(x === 'news.key' && onlyTold) && !['limits.key', 'reports.about_id', 'laps.said_by', 'laps.caption', 'laps.caption_was', 'laps.mentions', 'comments.text', 'comments.mentions', 'outbox.to_email', 'outbox.text'].includes(x))
if (left.length) console.log(`     left: ${left.join(' ')}`)
ok('and in none after it', !left.length)
// The username stays there as it stays in the words, with nobody behind it: whoever takes it next is not whom the old words meant, when they are changed.
const kept = (await db(`SELECT mentions FROM comments WHERE id = '${names.id}' UNION ALL SELECT mentions FROM laps WHERE id = '${his.id}'`)).map(([m]) => JSON.parse(m).map((x) => [x.handle, x.user.id === 'gone', JSON.stringify(x.user).length]))
ok('of whom others name only the one who left is taken out', kept.length === 2 && kept.every((k) => k[0][0] === h && k[0][1] && k[0][2] === 13) && kept.flat().some((k) => k[0] === `gn_cat_${run}` && !k[1]) && (await bob.ask('social/comments', his.id)).some((k) => k.text.startsWith(`Ask @${h}`) && k.mentions.length === 1))
const next = await as(h), nextId = (await next.ask('social/me')).id
const again = await bob.ask('social/editComment', names.id, `Ask @${h} or @gn_cat_${run}, or me`), cap = await bob.ask('social/editPost', his.id, { caption: `With @${h}, once` })
ok('who has the username next is not named by the old words, nor told of them', nextId !== id && again.mentions.length === 1 && !cap.mentions?.length && (await db(`SELECT COUNT(*) FROM news WHERE user_id = '${nextId}'`))[0][0] === 0)
ok('nor are the files there', file.length > 0 && (await db(`SELECT COUNT(*) FROM blobs WHERE key IN (${file.map((k) => `'${k}'`).join()})`))[0][0] === 0)
ok('the way in is shut', (await me.ask('more/account/state')).me === null)
done()
