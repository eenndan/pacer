// Leaving and coming back (SRV-102): a lap taken back that others answered; an account closed, had back within its days, and deleted when they are over. What everybody else sees at each step is every question there is
// that is read, asked by five of them: somebody who follows, has the bell, the duel, the coach's list and the kept corner; one of the club; the coach; one who knows her not; one signed out.
import { readFileSync } from 'node:fs'
import { BASE, as, asNobody, cron, done, ok, sampleDrive } from '../client.mjs'

// Its own, and not of the moment alone: the parts begin together, and one that had the same was found among these people (more/boards/found).
const run = `${Date.now().toString(36)}${process.pid.toString(36).slice(-1)}z`, at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid, A = 'more/account/', D = 'community/drivers/', M = 'community/messages/'
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const h = (x) => `lv_${x}_${run}`, WORD = `kimword${run}`, mail = `${h('kim')}@example.test`, WHO = ['kim', 'fan', 'mate', 'coach', 'other'], [kim, fan, mate, coach, other] = await Promise.all(WHO.map((x) => as(h(x)))), people = { fan, mate, coach, other, stranger: await as() }
const given = await sampleDrive(), share = (who, more = {}) => who.ask('social/share', { track: { name: `Left ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const code = async (who, what = 'sign-in') => { const of = await who.ask(`${A}sendCode`, mail, what), text = (await who.ask(`${A}outbox`, mail)).find((m) => / code$/.test(m.subject)).text; return who.ask(`${A}enterCode`, mail, /^\d{6}/m.exec(text)[0], what, of) }
await kim.ask('social/updateMe', { handle: h('kim'), name: WORD, bio: WORD }); await code(kim, 'email')
const id = (await kim.ask('social/me')).id
const seg = (kind, b) => [0xff, kind, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], jpeg = new Uint8Array([0xff, 0xd8, ...seg(0xdb, Array(65).fill(0)), ...seg(0xc0, [8, 1, 104, 2, 128, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(300).fill(5), 0xff, 0xd9])

// ---- what there is
const best = await share(kim, { caption: WORD }), track = best.track.id, kept = await share(kim, { caption: `${WORD} two`, lapTimeS: given.lapTimeS, track: { id: track } }), secret = await share(kim, { caption: `${WORD} mine`, visibility: 'private', track: { id: track } })
const his = await share(fan, { caption: 'His', track: { id: track } })
await kim.ask('social/setMedia', kept.id, { state: 'still', poster: await kim.put(jpeg) })
const file = (await db(`SELECT key FROM blobs WHERE user_id = '${id}' AND used_by = 'lap:${kept.id}' AND type = 'image/jpeg'`))[0][0]
await fan.ask('social/follow', h('kim')); await fan.ask('more/ties/bell', h('kim'), true); await fan.ask('social/rival', h('kim'), true); await kim.ask('social/follow', h('fan')); await kim.ask('social/follow', h('mate')); await mate.ask('social/follow', h('kim')); await coach.ask(`${D}keepDriver`, h('kim'))
for (const l of [best, kept]) { await fan.ask('social/like', l.id); await fan.ask('social/save', l.id); await fan.ask('social/comment', l.id, `fan on ${l.id === best.id ? 'best' : 'kept'}`, 10); await fan.ask('social/tryCorner', l.id, 1, 5) }
await kim.ask('social/like', his.id); const hers = await kim.ask('social/comment', his.id, WORD, 10), told = (await fan.ask('social/comments', his.id)).items ?? await fan.ask('social/comments', his.id), one = told.find((x) => x.text === WORD)
await fan.ask('social/comment', his.id, 'fan answers', undefined, { replyTo: one.id }).catch(() => {}); await kim.ask('community/places/reactAt', his.id, 20, 'fire')
const club = await mate.ask('social/makeClub', { name: `Left ${run}`, homeTrackId: track }); for (const p of [kim, fan]) await p.ask('social/joinClub', club.id)
const own = await kim.ask('social/makeClub', { name: `Hers ${run}`, homeTrackId: track }); for (const p of [fan, mate]) await p.ask('social/joinClub', own.id)
const post = await kim.ask('more/clubs/tell', own.id, { text: WORD }), asked = await mate.ask('more/clubs/tell', club.id, { text: 'who comes' }); await kim.ask('more/clubs/answer', asked.id, { text: WORD }); await fan.ask('more/clubs/answer', post.id, { text: 'fan to her' })
const duel = await fan.ask('community/duels/askDuel', { handle: h('kim'), trackId: track, vehicleClass: 'Senior', format: 'best', days: 7 }); await kim.ask('community/duels/answerDuel', duel.id, true); await kim.ask('community/duels/sayInDuel', duel.id, WORD)
const two = await kim.ask(`${M}startThread`, [h('fan')]), all = await fan.ask(`${M}startThread`, [h('kim'), h('mate')]); await fan.ask(`${M}send`, all.id, { text: 'fan to both' }); for (const p of [kim, mate]) await p.raw(`${M}answerRequest`, all.id, true)
for (const t of [two, all]) await kim.ask(`${M}send`, t.id, { text: WORD })
await kim.ask('community/analyses/postAnalysis', { a: kept.id, b: his.id, title: WORD, text: WORD, notes: [], visibility: 'public' }); const an = await fan.ask('community/analyses/postAnalysis', { a: his.id, b: kept.id, title: 'Fan compares', text: '', notes: [], visibility: 'public' }); await kim.ask('community/analyses/commentAnalysis', an.id, WORD)
const set = await fan.ask('community/collections/putCollection', { title: 'Fan keeps', about: '', visibility: 'public' }); for (const l of [best, kept]) await fan.ask('community/collections/collect', set.id, l.id, true, 'good')
await kim.ask('community/stories/addStory', { attach: { kind: 'lap', postId: kept.id }, words: WORD })

// ---- every question that is read, by everybody but her
const src = readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([p, how]) => how === 'reads' && !/account\/(outbox|takeOut|sessions)$/.test(p)).map(([p]) => p)
const PAGES = Object.fromEntries(['user', 'userLaps', 'userFront', 'progress', 'versus'].map((m) => [`social/${m}`, [[h('kim')], [h('fan')]]]))
const more = {
  ...PAGES,
  'social/comments': [[his.id], [kept.id]], 'social/post': [[his.id], [best.id], [secret.id]], 'social/feed': [[null, { trackId: track }], [null, { following: true }]], 'social/club': [[club.id], [own.id]], 'social/leaderboard': [[track, { vehicleClass: 'Senior' }]], 'social/search': [[WORD], [h('')]], 'more/clubs/posts': [[club.id], [own.id]], 'more/clubs/top': [[club.id]], 'more/clubs/people': [[club.id], [own.id]],
  [`${M}messages`]: [[two.id], [all.id]], [`${M}thread`]: [[two.id], [all.id]], 'community/duels/duel': [[duel.id]], 'community/duels/duelTalk': [[duel.id]], 'community/duels/duels': [[h('fan')]], 'community/analyses/analysis': [[an.id]], 'community/analyses/analysisComments': [[an.id]], 'community/analyses/analyses': [[{}], [{ trackId: track }], [{ lapId: his.id }], [{ handle: h('kim') }]],
  'community/collections/collectionOf': [[set.id]], 'community/collections/collections': [[{}], [{ handle: h('fan') }]], 'community/collections/shelf': [['', null]], 'more/circle/lapsAt': [[{ track }], [{ club: club.id }], [{ handle: h('kim') }]], 'more/boards/board': [[track, { vehicleClass: 'Senior' }]], 'more/boards/found': [[run]],
}
/** Everything each of them is answered. */
async function look() {
  const got = new Map()
  // Each has so many questions a minute of their own (src/index.ts): the five at once, and who has had enough waits for the next.
  await Promise.all(Object.entries(people).map(async ([who, p]) => {
    const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`, all_ = reads.flatMap((path) => [[], [h('kim')], [kept.id], ...(more[path] ?? [])].map((a) => [path, a]))
    for (let i = 0; i < all_.length; i += 12) await Promise.all(all_.slice(i, i + 12).map(async ([path, a]) => {
      for (let n = 0; ; n++) {
        const r = await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), text = await r.text()
        if (n < 3 && text.includes('That was a lot at once')) { await new Promise((ok) => setTimeout(ok, 6e4 - (Date.now() % 6e4) + 500)); continue }
        // An address that is asked for is said back: "Nobody here is called @kim" is no word of her.
        got.set(`${who} ${path} ${JSON.stringify(a)}`, `${r.status} ${text.replace(/Nobody here is called @[\w-]+/g, 'Nobody')}`)
        break
      }
    }))
  }))
  return got
}
/** Where any of these words stands, but for what was asked with. */
const where = (got, words) => [...got].flatMap(([k, text]) => words.filter((w) => text.includes(w)).map((w) => `${k}: …${text.slice(Math.max(0, text.indexOf(w) - 60), text.indexOf(w) + 40)}…`)), told_ = (list) => { if (list.length) console.log(`     ${list.slice(0, 25).join('\n     ')}${list.length > 25 ? `\n     and ${list.length - 25} more` : ''}`); return !list.length }
/** The parts of the app where she is read, by the question's name. */
const parts = (list) => new Set(list.map((x) => x.split(' ')[1]))
const HERS = [id, h('kim'), WORD, best.id, kept.id, secret.id, file, 'fan answers', 'fan on ', 'fan to her']
const first = new Map(await Promise.all([['fan', 'social/post', best.id], ['fan', 'social/comments', best.id], ['fan', 'community/collections/collectionOf', set.id], ['mate', 'social/post', best.id]].map(async ([w, q, a]) => [`${w} ${q}`, JSON.stringify(await people[w].raw(q, a))])))
ok('the lap is read before it is taken back', where(first, [best.id]).length === 4)
// ---- a lap taken back that others answered
await kim.ask('social/remove', best.id)
let now = await look()
const seen = parts(where(now, HERS))
ok(`she is read in ${seen.size} questions`, ['social/user', 'social/comments', 'social/leaderboard', 'more/clubs/posts', 'more/clubs/people', 'community/duels/duel', 'community/duels/duelTalk', `${D}myDrivers`, 'social/activity', `${M}messages`, 'community/analyses/analysis', 'community/collections/collectionOf', 'community/stories/stories'].every((q) => seen.has(q) || console.log(`     not in ${q}`)))
ok('of her private lap nobody reads', told_(where(now, [secret.id, `${WORD} mine`])))

ok('taken back: of the lap, and of what was said under it, nothing is read by anybody', told_(where(now, [best.id, 'fan on best'])))
ok('and of whoever said it neither: it is gone for them too', (await db(`SELECT COUNT(*) FROM comments WHERE lap_id = '${best.id}'`))[0][0] === 0 && !JSON.stringify((await fan.ask(`${A}takeOut`)).comments).includes('fan on best'))
ok('the other lap is as it was, with what was said under it', JSON.stringify(await fan.ask('social/comments', kept.id)).includes('fan on kept'))

// ---- closed
const open_ = now, counts = async () => (await db(`SELECT likes, comments FROM laps WHERE id = '${his.id}'`))[0].join(), had = await counts(), pic = async (who) => (await who.go(`/media/${file}`)).status
ok('the picture of the lap comes', await pic(fan) === 200)
ok('closing needs the handle', await kim.fails('invalid', `${A}close`, 'somebody'))
const until = await kim.ask(`${A}close`, h('kim'))
ok('closed: until when she may have it back is said, fourteen days', until % 864e5 === 0 && until - Date.now() >= 14 * 864e5 - 6e4 && until - Date.now() < 15 * 864e5 && (await kim.ask('social/me')) === null)
now = await look()
const closed = now
ok(`closed: nothing of her is read by anybody, in ${now.size} answers`, told_(where(now, HERS)))
ok('nor is the picture had by whoever knows where it is', (await pic(fan)) === 404 && (await pic(people.stranger)) === 404)
ok('nor does she count: a like and two comments fewer', had !== await counts() && (await counts()) === '0,0')
ok('and her address is told', (await fan.ask(`${A}outbox`, mail)).some((m) => m.subject === 'Your Pacer account is closed'))
await cron()
ok('the clean-up leaves her, before the day', (await db(`SELECT COUNT(*) FROM users WHERE id = '${id}'`))[0][0] === 1)

// ---- had back
const back = await as(); await code(back)
const st = await back.ask(`${A}state`)
ok('signed in again she is told until when, and is nobody', st.me === null && st.shut?.handle === h('kim') && st.leaves === until && !st.objected && !st.refused)
const { odd, of } = await asNobody(back, h('fan'))
ok(`every other question (${of}) is answered as to somebody signed out`, !odd.length)
ok('she may take everything out still, with what she did at others\'', JSON.stringify((await back.ask(`${A}takeOut`)).setAside).includes(his.id))
ok('to object there is nothing', await back.fails('invalid', `${A}object`, 'I closed this myself, what is wrong?'))
ok('nobody else has it back for her', await fan.fails('invalid', `${A}comeBack`) && await (await as()).fails('signed-out', `${A}comeBack`))
await back.ask(`${A}comeBack`)
now = await look()
// Told anew is nothing: what stood in others' Activity went with her, and the moment something was last seen moves by itself.
const same = (path) => !/social\/(activity|unread)|people\/activity|\/front|unreadThreads|account\/state|kept\/since/.test(path)
/** What is asked of these alone. */
const ITS = Object.fromEntries(Object.entries(more).map(([q, all_]) => [q, all_.filter((a) => a.some((x) => /./.test(typeof x === 'string' ? x : JSON.stringify(x ?? '').replace(/[{}"]|null|true|following|:/g, ''))))]))
/** Answered otherwise than then. The other parts write meanwhile, and Home and the lists of the newest move with them: of what is about these people, this track, club, duel and talk every letter is held against it. Run alone, all answers were the same (2026-12-28). */
const moved = (k, v) => { const [, path, ...a] = k.split(' '), w = now.get(k); if (!same(path) || v === w) return false; const asked = a.join(' '); return (ITS[path] ?? []).some((x) => JSON.stringify(x) === asked) }
const other_ = [...open_].filter(([k, v]) => moved(k, v)).map(([k, v]) => { const w = now.get(k); let i = 0; while (v[i] === w[i]) i++; return `${k}: ${v.slice(Math.max(0, i - 40), i + 60)} / ${w.slice(Math.max(0, i - 40), i + 60)}` })
ok('had back: everybody is answered as before she closed it', told_(other_))
ok('she is signed in, follows whom she followed, and her picture is there', (await back.ask('social/me')).id === id && (await db(`SELECT COUNT(*) FROM ties WHERE by_id = '${id}' AND kind = 'follow'`))[0][0] === 2 && (await pic(fan)) === 200 && (await counts()) === had && (await db(`SELECT COUNT(*) FROM set_aside WHERE user_id = '${id}'`))[0][0] === 0)

// ---- at one moment
const [x, y] = [await as(), await as()]; await code(x); await code(y)
const both = await Promise.all([x, y].map((p) => p.raw(`${A}close`, h('kim'))))
ok('closed in two places at once: once, and nothing of what she did is lost', both.filter((r) => !r.error).length === 1 && (await db(`SELECT COUNT(*) FROM set_aside WHERE user_id = '${id}' AND what = 'tie'`))[0][0] === 2)
ok('whom she follows and who follow her take nothing of her along', told_(where(new Map([['fan takeOut', JSON.stringify(await fan.ask(`${A}takeOut`))]]), [h('kim'), WORD])))
const late = await as(); await code(late); await db(`UPDATE users SET leaves_at = ${Date.now() - 1} WHERE id = '${id}'`)
ok('a moment after its days there is no way back', await late.fails('invalid', `${A}comeBack`))
await db(`UPDATE users SET leaves_at = ${until} WHERE id = '${id}'`); await late.ask(`${A}comeBack`)
ok('within them there is, and all is there', (await db(`SELECT COUNT(*) FROM ties WHERE by_id = '${id}' AND kind = 'follow'`))[0][0] === 2 && (await counts()) === had)

// ---- closed again, and the days go by
await late.ask(`${A}close`, h('kim'))
await db(`UPDATE users SET leaves_at = ${Date.now() - 1} WHERE id = '${id}'`)
// Two clean-ups at once, as may be where one takes longer than there is between them.
await Promise.all([cron(), cron()]); const said = JSON.parse((await db("SELECT v FROM upkeep WHERE k = 'cron'"))[0][0]).failed; now = await look()
ok(`and neither of two clean-ups at once has failed at it${said.length ? `: ${said}` : ''}`, !said.includes('gone'))
ok('deleted when they are over: in no table is her row', (await db(`SELECT COUNT(*) FROM users WHERE id = '${id}'`))[0][0] === 0 && (await db(`SELECT COUNT(*) FROM laps WHERE id = '${kept.id}'`))[0][0] === 0)
ok('and nobody is answered otherwise than since she closed it', told_([...closed].filter(([k, v]) => moved(k, v)).map(([k, v]) => { const w = now.get(k); let i = 0; while (v[i] === w[i]) i++; return `${k}: ${v.slice(Math.max(0, i - 40), i + 60)} / ${w.slice(Math.max(0, i - 40), i + 60)}` })))
const anew = await as()
ok('her address begins anew, with nothing', (await code(anew)).fresh && !(await anew.ask(`${A}takeOut`)).laps.length)

// ---- at once; and staff's word while it is closed
await mate.ask(`${A}close`, h('mate'), true)
ok('at once, if one says so', (await db(`SELECT COUNT(*) FROM users WHERE handle = '${h('mate')}'`))[0][0] === 0)
const staff = await as(h('staff')); await db(`UPDATE users SET staff = 1 WHERE handle = '${h('staff')}'`); await staff.ask(`${A}local`, h('staff'))
await other.ask(`${A}close`, h('other')); await staff.ask('more/staff/ban', h('other')); const ob = await as(h('other')), os = await ob.ask(`${A}state`)
ok('shut by staff while it is closed: no way back by oneself', os.shut && !os.leaves && await ob.fails('invalid', `${A}comeBack`))
await staff.ask('more/staff/ban', h('other'), false); await ob.ask(`${A}local`, h('other')); await ob.ask(`${A}comeBack`)
ok('let in by staff, and had back by herself', (await ob.ask('social/me')).handle === h('other'))
done()
