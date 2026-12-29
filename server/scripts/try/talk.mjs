// Messages, places, stories, duels (SRV-9).
import { as, done, ok, sampleLap, samplePair } from '../client.mjs'
const run = Date.now().toString(36), nobody = await as(), C = 'community/', F = 'more/requests/fresh'
const names = ['ann', 'bob', 'cat', 'dan', 'eve'], [ann, bob, cat, dan, eve] = await Promise.all(names.map((n) => as(`talk${run}_${n}`.slice(0, 20))))
const h = names.map((n) => `talk${run}_${n}`.slice(0, 20)), feed = await Promise.all([48, 49].map(sampleLap)), lap = feed[0], id = async (x) => (await x.ask('social/me')).id
// SRV-6 may not have follow and block yet: then the checks that need them say so.
const can = async (x, m, ...a) => { const r = await x.raw(`social/${m}`, ...a); if (r.error) console.log(`skip ${m}: ${r.error.message}`); return !r.error }
const follow = (await can(bob, 'follow', h[0], true)) && (await can(ann, 'follow', h[1], true))

// ---- messages
ok('signed out: refused', await nobody.fails('signed-out', `${C}messages/startThread`, [h[0]]) && (await nobody.ask(`${C}messages/unreadThreads`)) === 0)
const [t, t2, t3] = await Promise.all([ann.ask(`${C}messages/startThread`, [h[1]]), bob.ask(`${C}messages/startThread`, [h[0]]), ann.ask(`${C}messages/startThread`, [h[1]])])
ok('one thread of two, whoever begins it, at once', t.id === t2.id && t.id === t3.id && t.people.length === 1 && t.people[0].handle === h[1])
const key = `key-${run}-0001`, first = await Promise.all([1, 2, 3].map(() => ann.ask(`${C}messages/send`, t.id, { key, text: ' hi <b>bob</b>\u202e ', attach: { kind: 'lap', postId: lap.id, at: { atM: 20 } } })))
ok('a key sends once, under the id the page shows', first.every((m) => m.id === `ms-${key}`) && (await ann.ask(`${C}messages/messages`, t.id)).items.length === 1 && first[0].text === 'hi <b>bob</b>' && first[0].attach.laps[0].id === lap.id)
ok("another's key is refused", !!(await bob.raw(`${C}messages/send`, t.id, { key, text: 'mine' })).error)
const asked = (await bob.ask(`${C}messages/thread`, t.id)).request
ok(follow ? 'whom they follow writes at once' : 'a stranger asks first', follow ? !asked : asked)
if (asked) await bob.ask(`${C}messages/answerRequest`, t.id, true)
ok('unread, then read', (await bob.ask(`${C}messages/unreadThreads`)) === 1 && (await bob.ask(`${C}messages/readThread`, t.id, Date.now() + 1e6), (await bob.ask(`${C}messages/unreadThreads`)) === 0))
for (let i = 0; i < 2; i++) await Promise.all(Array.from({ length: 17 }, (_, k) => (k % 2 ? ann : bob).ask(`${C}messages/send`, t.id, { text: `n${i}.${k}` })))
const p1 = await ann.ask(`${C}messages/messages`, t.id), p2 = await ann.ask(`${C}messages/messages`, t.id, p1.next)
ok('pages: all of them once, newest first', p1.items.length === 30 && p2.items.length === 5 && !p2.next && new Set([...p1.items, ...p2.items].map((m) => m.id)).size === 35 && [...p1.items, ...p2.items].every((m, i, a) => !i || m.at < a[i - 1].at))
ok('not in it: not there', await eve.fails('not-found', `${C}messages/messages`, t.id) && await eve.fails('not-found', `${C}messages/send`, t.id, { text: 'x' }) && await eve.fails('not-found', `${C}messages/reactToMessage`, first[0].id, 'fire') && await eve.fails('not-found', `${C}messages/muteThread`, t.id))
ok('reactions', (await bob.ask(`${C}messages/reactToMessage`, first[0].id, 'how')).mine === 'how' && (await ann.ask(`${C}messages/reactToMessage`, first[0].id, 'how')).counts.how === 2 && !(await ann.ask(`${C}messages/reactToMessage`, first[0].id, null)).mine)
for (const [what, d] of [['nothing', { text: ' \u200b' }], ['no text', { text: 5 }], ['another field', { text: 'x', by: 'u' }], ['a kind that is none', { text: 'x', attach: { kind: 'file', id: 'x' } }], ['a file that is none', { text: 'x', sound: 'x' }], ['a short key', { text: 'x', key: '1' }], ['a talk over nothing', { text: 'x', talk: { v: 1 } }]]) ok(`refused: ${what}`, await ann.fails('invalid', `${C}messages/send`, t.id, d))
ok('what is not there is not attached', await ann.fails('not-found', `${C}messages/send`, t.id, { text: 'x', attach: { kind: 'lap', postId: 'nope' } }))
await ann.ask('more/undo/unsend', first[0].id)
const gone = async () => (await bob.ask(`${C}messages/messages`, t.id, p1.next)).items.at(-1)
ok('taken back: that it was stays, the words go', (await gone()).deleted && (await gone()).text === '' && !(await gone()).attach)
await bob.ask('more/undo/resend', first[0].id).catch(() => {}); await bob.ask('more/undo/unsend', p1.items[0].mine ? p1.items[0].id : p1.items[1].id)
ok('only by its writer', (await gone()).deleted && !(await bob.ask(`${C}messages/messages`, t.id)).items.slice(0, 2).every((m) => m.deleted))
await ann.ask('more/undo/resend', first[0].id)
ok('and back', (await gone()).text === 'hi <b>bob</b>')
const r = await cat.ask(`${C}messages/startThread`, [h[3]])
ok('nobody hears of an empty thread', !(await dan.ask(`${C}messages/threads`)).items.length)
const rm = await cat.ask(`${C}messages/send`, r.id, { text: 'hello?' })
ok('a request: marked, not counted, no answer to it by a reaction', (await dan.ask(`${C}messages/threads`)).items[0]?.request && (await dan.ask(`${C}messages/unreadThreads`)) === 0 && (await dan.ask(F)) === true && (await cat.ask(F)) === false && await dan.fails('invalid', `${C}messages/reactToMessage`, rm.id, 'fire') && !(await cat.ask(`${C}messages/thread`, r.id)).request)
await dan.ask('more/requests/looked')
const quiet = !(await dan.ask(F))
const rm2 = await cat.ask(`${C}messages/send`, r.id, { text: 'hello??' })
ok('the dot goes with a look at the list, and more words do not bring it back', quiet && !(await dan.ask(F)) && (await dan.ask(`${C}messages/threads`)).items[0]?.request && await nobody.fails('signed-out', 'more/requests/looked') && (await nobody.ask(F)) === false)
const te = await eve.ask(`${C}messages/startThread`, [h[3]]), none = !(await dan.ask(F))
await eve.ask(`${C}messages/send`, te.id, { text: 'me too' })
const lit = await dan.ask(F), hush = async (m) => { await dan.ask(`social/${m}`, h[4], true); const was = await dan.ask(F); await dan.ask(`social/${m}`, h[4], false); return !was && (await dan.ask(F)) }
ok('another who asks lights it, one who is muted or blocked does not', none && lit === true && await hush('mute') && await hush('block'))
await dan.ask(`${C}messages/answerRequest`, te.id, false)
ok('and none of those refused', !(await dan.ask(F)))
await dan.ask(`${C}messages/answerRequest`, r.id, false)
ok('refused: gone from the list, and nothing is told', !(await dan.ask(`${C}messages/threads`)).items.length && (await cat.ask(`${C}messages/thread`, r.id)).last.id === rm2.id)
await cat.ask(`${C}messages/send`, r.id, { text: 'again' })
await dan.ask(`${C}messages/send`, r.id, { text: 'yes' })
ok('to answer is to accept', !(await dan.ask(`${C}messages/thread`, r.id)).request)
const g = await ann.ask(`${C}messages/startThread`, [h[1], h[2], h[3]])
await ann.ask(`${C}messages/send`, g.id, { text: 'all' })
ok('a group; too many are not', g.people.length === 3 && (await cat.ask(`${C}messages/startThread`, [h[0], h[1], h[3]])).id === g.id && await ann.fails('invalid', `${C}messages/startThread`, Array.from({ length: 9 }, (_, i) => `x${i}`)) && await ann.fails('not-found', `${C}messages/startThread`, ['no_such_one']))
if (await can(cat, 'setPrivacy', { messages: 'nobody' })) ok('who takes none gets none', await eve.fails('forbidden', `${C}messages/startThread`, [h[2]]))
const heard = []
{ const ws = new WebSocket(`${(process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').replace('http', 'ws')}/api/live`, { headers: { Cookie: bob.cookie(), Origin: process.env.PACER_SERVER ?? 'http://127.0.0.1:8787' } })
  ws.onmessage = (e) => heard.push(e.data)
  const up = await new Promise((y) => { ws.onopen = () => y(true); ws.onerror = () => y(false) })
  if (up) {
    await Promise.all([ann.ask(`${C}messages/typing`, t.id), ann.ask(`${C}messages/typing`, t.id)]); await ann.ask(`${C}messages/send`, t.id, { text: 'psst secret' }); await new Promise((y) => setTimeout(y, 700))
    ok('the other page hears of it, once of the writing, never the words', heard.filter((x) => x.includes('writing')).length === 1 && heard.some((x) => x.includes('messages')) && !heard.some((x) => x.includes('secret')))
    // Who was only written to, and has begun nothing themselves.
    const w = await ann.ask(`${C}messages/startThread`, [h[1], h[4]])
    await ann.ask(`${C}messages/send`, w.id, { text: 'three' }); await bob.ask(`${C}messages/answerRequest`, w.id, true); await ann.ask(`${C}messages/typing`, w.id); await new Promise((y) => setTimeout(y, 700))
    ok('also whoever was only written to', heard.some((x) => x.includes('writing') && x.includes(w.id)))
    ws.close()
  } else console.log('skip live: no socket') }

// ---- places
const re = await ann.ask(`${C}places/reactAt`, lap.id, 60, 'fire')
ok('one a stretch', re.filter((x) => x.mine).length === 1 && (await ann.ask(`${C}places/reactAt`, lap.id, 70, 'late')).filter((x) => x.mine).map((x) => x.what).join() === 'late' && (await ann.ask(`${C}places/reactAt`, lap.id, 80, 'fire')).filter((x) => x.mine).length === 2)
await ann.ask(`${C}places/reactAt`, lap.id, 80, null)
ok('taken back, and hostile places', (await ann.ask(`${C}places/reactAt`, lap.id, 60, null)).every((x) => !x.mine) && await ann.fails('invalid', `${C}places/reactAt`, lap.id, 1e9, 'fire') && await ann.fails('invalid', `${C}places/reactAt`, lap.id, 5, 'love') && await ann.fails('not-found', `${C}places/placeReactions`, 'x') && await nobody.fails('signed-out', `${C}places/reactAt`, lap.id, 5, 'fire'))
const cm = await ann.ask(`${C}places/commentAt`, lap.id, `why ${run}?`, { atM: 40, toM: 90, vs: feed[1].id }, `cm-${run}-01`)
ok('a comment with its stretch, and what was felt', cm.toM === 90 && (await bob.ask(`${C}places/reactToComment`, cm.id, 'how')).counts.how === 1 && (await ann.ask(`${C}places/commentsAt`, lap.id)).find((x) => x.id === cm.id).reacted.counts.how === 1)
const author = await as(lap.author.handle)
ok("ticked off by the lap's driver alone", await ann.fails('forbidden', `${C}places/markAnswered`, lap.id, cm.id) && (await author.ask(`${C}places/markAnswered`, lap.id, cm.id), (await bob.ask(`${C}places/commentsAt`, lap.id)).find((x) => x.id === cm.id).answered))
await ann.ask('social/deleteComment', cm.id)

// ---- stories
const sk = `st-${run}-0001`, [s, again] = await Promise.all([1, 2].map(() => ann.ask(`${C}stories/addStory`, { key: sk, attach: { kind: 'compare', a: feed[0].id, b: feed[1].id }, words: 'look' })))
const poll = await ann.ask(`${C}stories/addStory`, { poll: { ask: 'Who?', a: { kind: 'lap', postId: feed[0].id }, b: { kind: 'lap', postId: feed[1].id } } })
ok('a key posts once', s.id === again.id && s.mine && s.views === 0)
const ring = async (x) => (await x.ask(`${C}stories/stories`)).find((q) => q.author.handle === h[0])
ok('my own ring is first, in order', (await ann.ask(`${C}stories/stories`))[0].author.handle === h[0] && (await ring(ann)).stories.map((x) => x.id).join() === [s.id, poll.id].join())
await Promise.all([1, 2, 3].map(() => bob.ask(`${C}stories/seenStory`, s.id)))
if (follow) ok('unseen counts down', (await ring(bob)).unseen === 1)
ok('views, once each, for its author', (await ann.ask(`${C}stories/story`, s.id)).views === 1 && (await bob.ask(`${C}stories/story`, s.id)).views === undefined && (await bob.ask(`${C}stories/story`, s.id)).seen)
ok('no votes before one has voted', !(await bob.ask(`${C}stories/story`, poll.id)).body.votes)
await Promise.all([bob.ask(`${C}stories/vote`, poll.id, 1), bob.ask(`${C}stories/vote`, poll.id, 1)])
ok('once', (await bob.ask(`${C}stories/vote`, poll.id, 0)).body.votes.join() === '0,1' && await bob.fails('invalid', `${C}stories/vote`, poll.id, 2) && await nobody.fails('signed-out', `${C}stories/vote`, poll.id, 1))
ok('hostile stories', await ann.fails('invalid', `${C}stories/addStory`, {}) && await ann.fails('invalid', `${C}stories/addStory`, { attach: { kind: 'story', id: s.id } }) && await ann.fails('not-found', `${C}stories/addStory`, { attach: { kind: 'lap', postId: 'x' } }))
const hl = await ann.ask(`${C}stories/putHighlight`, { title: 'Best', storyIds: [s.id, 'x'] })
ok('a highlight, changed by its owner alone', hl.stories.length === 1 && (await bob.ask(`${C}stories/highlights`, h[0])).length === 1 && await bob.fails('not-found', `${C}stories/putHighlight`, { id: hl.id, title: 'x', storyIds: [] }) && (await bob.ask(`${C}stories/removeHighlight`, hl.id), (await ann.ask(`${C}stories/highlights`, h[0])).length === 1))
ok("another's is not deleted", await bob.fails('forbidden', `${C}stories/removeStory`, s.id))
await ann.ask(`${C}messages/send`, t.id, { text: '', attach: { kind: 'story', id: s.id } })
ok('a story in a message', (await bob.ask(`${C}messages/messages`, t.id)).items[0].attach.laps?.length === 2)

// ---- duels
const draft = { handle: h[1], trackId: lap.track.id, vehicleClass: lap.vehicleClass, format: 'best', days: 7 }
const both = await Promise.all([ann.raw(`${C}duels/askDuel`, draft), ann.raw(`${C}duels/askDuel`, draft)]), d = both.find((x) => x.value).value
ok('the same duel at once: one', both.filter((x) => x.error?.code === 'taken').length === 1 && d.state === 'asked' && d.me === 'from')
ok('between two alone until it is accepted', await eve.fails('not-found', `${C}duels/duel`, d.id) && await ann.fails('forbidden', `${C}duels/answerDuel`, d.id, true))
const onNow = await bob.ask(`${C}duels/answerDuel`, d.id, true)
ok('accepted, for seven days', onNow.state === 'running' && onNow.endsAt - onNow.startsAt === 7 * 864e5 && (await eve.ask(`${C}duels/duel`, d.id)).me === undefined && await ann.fails('invalid', `${C}duels/dropDuel`, d.id))
await ann.ask(`${C}duels/sayInDuel`, d.id, 'come on')
ok('talk, by the two', (await eve.ask(`${C}duels/duelTalk`, d.id))[0].text === 'come on' && await eve.fails('forbidden', `${C}duels/sayInDuel`, d.id, 'me too'))
await bob.ask(`${C}duels/sayInDuel`, d.id, 'not so'); const his = (await bob.ask(`${C}duels/duelTalk`, d.id)).find((w) => w.mine).id
ok('taken back by who said it, and by nobody else', await ann.fails('not-found', `${C}duels/unsayInDuel`, his) && await bob.ask(`${C}duels/unsayInDuel`, his).then(() => true) && await bob.fails('not-found', `${C}duels/unsayInDuel`, his) && (await ann.ask(`${C}duels/duelTalk`, d.id)).map((w) => w.text).join() === 'come on')
for (const [what, x] of [['oneself', { handle: h[0] }], ['a format', { format: 'x' }], ['days', { days: 8 }], ['nothing to improve on', { format: 'improved' }]]) ok(`refused: ${what}`, await ann.fails('invalid', `${C}duels/askDuel`, { ...draft, ...x }))
const many = await Promise.all([2, 3, 4].flatMap((i) => ['best', 'corners'].map((format) => ann.raw(`${C}duels/askDuel`, { ...draft, handle: h[i], format }))))
ok('five open at most, also at once', many.filter((x) => x.value).length === 4 && many.filter((x) => x.error?.code === 'invalid').length === 2)
const mine = many.find((x) => x.value).value
await ann.ask(`${C}duels/dropDuel`, mine.id)
ok('taken back', await ann.fails('not-found', `${C}duels/duel`, mine.id))
const pair = await samplePair(1)      // study.mjs has the first two
const [x, y] = await Promise.all(pair.map((p) => as(p.author.handle))), lbs = await x.ask(`${C}duels/grounds`, pair[1].author.handle)
ok('grounds: the shared first', lbs[0].mineS !== null && lbs[0].theirsS !== null)
const asked2 = await x.raw(`${C}duels/askDuel`, { handle: pair[1].author.handle, trackId: pair[0].track.id, vehicleClass: pair[0].vehicleClass, format: 'corners', days: 3 })
const held = asked2.value ? await y.ask(`${C}duels/answerDuel`, asked2.value.id, true) : (await x.ask(`${C}duels/duels`)).find((q) => q.format === 'corners' && q.state === 'running')
ok('corners are counted', held.corners.from + held.corners.to + held.corners.level > 2 && held.from.score === held.corners.from)

// ---- a block closes it all
if (await can(bob, 'block', h[0], true)) {
  ok('blocked: not there for either', await ann.fails('not-found', `${C}messages/thread`, t.id) && await bob.fails('not-found', `${C}messages/thread`, t.id) && await ann.fails('not-found', `${C}messages/send`, t.id, { text: 'x' }) && await ann.fails('not-found', `${C}duels/duel`, d.id) && !(await ring(bob)) && await bob.fails('not-found', `${C}stories/story`, s.id) && await ann.fails('not-found', `${C}duels/askDuel`, { ...draft, format: 'corners' }))
  ok('in a group they are not heard by each other', !(await bob.ask(`${C}messages/threads`)).items.some((x) => x.id === g.id && x.last) && (await cat.ask(`${C}messages/thread`, g.id)).last.text === 'all')
}
done()
